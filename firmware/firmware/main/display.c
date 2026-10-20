#include "display.h"

#include <stdio.h>
#include <string.h>

#include "config.h"
#include "driver/ledc.h"
#include "driver/spi_master.h"
#include "esp_heap_caps.h"
#include "esp_lcd_panel_io.h"
#include "esp_lcd_panel_ops.h"
#include "esp_lcd_panel_vendor.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "ui.h"

static const char *TAG = "display";

/* Кадр 320x172 RGB565 лежит целиком в RAM (110 КБ) и уходит на панель четырьмя полосами:
 * пока DMA отправляет одну полосу, процессор переставляет байты в следующей.
 * Буфер выделяется в display_init(), то есть до запуска BLE, пока куча не фрагментирована. */
#define BAND_ROWS 43
#define BANDS     (UI_H / BAND_ROWS)
_Static_assert(BAND_ROWS * BANDS == UI_H, "UI_H must be divisible by BAND_ROWS");

static esp_lcd_panel_handle_t s_panel;
static SemaphoreHandle_t s_done;
static SemaphoreHandle_t s_lock;
static uint16_t *s_fb;
static TaskHandle_t s_task;

static ui_model_t s_model;
static bool s_dirty;
static int s_tare_pending; /* 0 нет, 1 обнуление, 2 сброс обнуления */
static volatile bool s_bl_on;
static volatile int64_t s_wake_us;

static uint32_t now_ms(void) { return (uint32_t)(esp_timer_get_time() / 1000); }

static bool on_color_done(esp_lcd_panel_io_handle_t io, esp_lcd_panel_io_event_data_t *ev, void *ctx)
{
    (void)io;
    (void)ev;
    BaseType_t woken = pdFALSE;
    xSemaphoreGiveFromISR((SemaphoreHandle_t)ctx, &woken);
    return woken == pdTRUE;
}

/* Отправляет кадр на панель. После отправки s_fb содержит байты в порядке панели,
 * это нормально: ui_render() каждый раз перерисовывает весь кадр с нуля. */
static void flush_frame(void)
{
    for (int b = 0; b < BANDS; b++) {
        uint16_t *p = s_fb + b * BAND_ROWS * UI_W;
        for (int i = 0; i < BAND_ROWS * UI_W; i++) p[i] = __builtin_bswap16(p[i]);
        esp_lcd_panel_draw_bitmap(s_panel, 0, b * BAND_ROWS, UI_W, (b + 1) * BAND_ROWS, p);
    }
    for (int b = 0; b < BANDS; b++) xSemaphoreTake(s_done, pdMS_TO_TICKS(200));
}

static void set_backlight(bool on)
{
    int duty = on ? LCD_BL_DUTY : 0;
    if (!LCD_BL_ACTIVE_HIGH) duty = 255 - duty;
    ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0, duty);
    ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0);
    s_bl_on = on;
}

static void display_task(void *arg)
{
    (void)arg;
    uint32_t wait_ms = 0;
    bool asleep = false, need_draw = true;

    for (;;) {
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(wait_ms ? wait_ms : 500));

        ui_model_t cur;
        xSemaphoreTake(s_lock, portMAX_DELAY);
        cur = s_model;
        bool dirty = s_dirty;
        int tare = s_tare_pending;
        s_dirty = false;
        s_tare_pending = 0;
        xSemaphoreGive(s_lock);

        uint32_t t = now_ms();
        if (dirty) { ui_set_model(&cur, t); need_draw = true; }
        if (tare) { ui_event_tare(t, tare == 2); need_draw = true; }

        if (s_bl_on && (esp_timer_get_time() - s_wake_us) > (int64_t)LCD_BL_TIMEOUT_S * 1000000) {
            set_backlight(false);
            asleep = true;
        }
        if (s_bl_on && asleep) { asleep = false; need_draw = true; }

        if (!asleep && (need_draw || wait_ms)) {
            wait_ms = (uint32_t)ui_render(t);
            flush_frame();
            need_draw = false;
        } else if (asleep) {
            wait_ms = 0; /* подсветка выключена: кадры не рисуем */
        }
    }
}

esp_err_t display_init(void)
{
    s_lock = xSemaphoreCreateMutex();
    s_done = xSemaphoreCreateBinary();
    s_fb = heap_caps_malloc(UI_W * UI_H * sizeof(uint16_t), MALLOC_CAP_DMA);
    if (!s_lock || !s_done || !s_fb) return ESP_ERR_NO_MEM;

    /* Подсветка: ШИМ, при старте выключена */
    ledc_timer_config_t tcfg = {
        .speed_mode = LEDC_LOW_SPEED_MODE,
        .duty_resolution = LEDC_TIMER_8_BIT,
        .timer_num = LEDC_TIMER_0,
        .freq_hz = 5000,
        .clk_cfg = LEDC_AUTO_CLK,
    };
    ESP_ERROR_CHECK(ledc_timer_config(&tcfg));
    ledc_channel_config_t ccfg = {
        .gpio_num = PIN_LCD_BL,
        .speed_mode = LEDC_LOW_SPEED_MODE,
        .channel = LEDC_CHANNEL_0,
        .timer_sel = LEDC_TIMER_0,
        .duty = LCD_BL_ACTIVE_HIGH ? 0 : 255,
        .hpoint = 0,
    };
    ESP_ERROR_CHECK(ledc_channel_config(&ccfg));

    spi_bus_config_t bus = {
        .sclk_io_num = PIN_LCD_SCK,
        .mosi_io_num = PIN_LCD_MOSI,
        .miso_io_num = -1,
        .quadwp_io_num = -1,
        .quadhd_io_num = -1,
        .max_transfer_sz = BAND_ROWS * UI_W * sizeof(uint16_t),
    };
    ESP_ERROR_CHECK(spi_bus_initialize(LCD_HOST, &bus, SPI_DMA_CH_AUTO));

    esp_lcd_panel_io_handle_t io = NULL;
    esp_lcd_panel_io_spi_config_t io_cfg = {
        .dc_gpio_num = PIN_LCD_DC,
        .cs_gpio_num = -1, /* CS посажен на GND на плате */
        .pclk_hz = LCD_SPI_HZ,
        .lcd_cmd_bits = 8,
        .lcd_param_bits = 8,
        .spi_mode = 0,
        .trans_queue_depth = 2,
        .on_color_trans_done = on_color_done,
        .user_ctx = s_done,
    };
    ESP_ERROR_CHECK(esp_lcd_new_panel_io_spi((esp_lcd_spi_bus_handle_t)LCD_HOST, &io_cfg, &io));

    esp_lcd_panel_dev_config_t panel_cfg = {
        .reset_gpio_num = -1, /* аппаратный RESET заведён на цепь EN, здесь программный сброс */
        .rgb_ele_order = LCD_RGB_ELEMENT_ORDER_RGB,
        .bits_per_pixel = 16,
    };
    ESP_ERROR_CHECK(esp_lcd_new_panel_st7789(io, &panel_cfg, &s_panel));
    ESP_ERROR_CHECK(esp_lcd_panel_reset(s_panel));
    /* ST7789V3, п. 7.4.5: после сброса ждать 5 мс до команд, команду Sleep Out можно слать не раньше 120 мс. */
    vTaskDelay(pdMS_TO_TICKS(150));
    ESP_ERROR_CHECK(esp_lcd_panel_init(s_panel));
    ESP_ERROR_CHECK(esp_lcd_panel_invert_color(s_panel, LCD_INVERT));
    ESP_ERROR_CHECK(esp_lcd_panel_swap_xy(s_panel, LCD_SWAP_XY));
    ESP_ERROR_CHECK(esp_lcd_panel_mirror(s_panel, LCD_MIRROR_X, LCD_MIRROR_Y));
    ESP_ERROR_CHECK(esp_lcd_panel_set_gap(s_panel, LCD_GAP_X, LCD_GAP_Y));

    /* очистка до включения подсветки, чтобы не мелькал мусор */
    memset(s_fb, 0, UI_W * UI_H * sizeof(uint16_t));
    flush_frame();
    ESP_ERROR_CHECK(esp_lcd_panel_disp_on_off(s_panel, true));

    s_model.battery_pct = -1;
    ui_init(s_fb, now_ms(), true);
    s_dirty = true;
    s_wake_us = esp_timer_get_time();
    set_backlight(true); /* заставка начинается с чёрного кадра */

    if (xTaskCreate(display_task, "display", 6144, NULL, 3, &s_task) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    ESP_LOGI(TAG, "ST7789 ready (SCK=%d MOSI=%d DC=%d BL=%d)", PIN_LCD_SCK, PIN_LCD_MOSI,
             PIN_LCD_DC, PIN_LCD_BL);
    return ESP_OK;
}

void display_update(const display_state_t *s)
{
    if (!s_lock) return;
    xSemaphoreTake(s_lock, portMAX_DELAY);
    s_model = *s;
    s_dirty = true;
    xSemaphoreGive(s_lock);
    if (s_task) xTaskNotifyGive(s_task);
}

void display_event_tare(bool cleared)
{
    if (!s_lock) return;
    xSemaphoreTake(s_lock, portMAX_DELAY);
    s_tare_pending = cleared ? 2 : 1;
    xSemaphoreGive(s_lock);
    if (s_task) xTaskNotifyGive(s_task);
}

void display_wake(void)
{
    s_wake_us = esp_timer_get_time();
    if (!s_bl_on) set_backlight(true);
    if (s_task) xTaskNotifyGive(s_task);
}
