#include "caliper.h"

#include "config.h"
#include "esp_attr.h"
#include "esp_check.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "events.h"

static const char *TAG = "caliper";

static QueueHandle_t s_events;
static uint32_t s_shift;
static uint8_t s_bit;
static int64_t s_last_us;
static volatile uint32_t s_good, s_bad;

/* Каждый такт CLK: берём бит DATA. Пакет определяется по паузе между пакетами. */
static void IRAM_ATTR clk_isr(void *arg)
{
    (void)arg;
    int64_t now = esp_timer_get_time();

    if (now - s_last_us > CAL_FRAME_GAP_US) {
        if (s_bit != 0) {
            s_bad++; /* предыдущий пакет оборвался */
        }
        s_bit = 0;
        s_shift = 0;
    }
    s_last_us = now;

    uint32_t level = (uint32_t)gpio_get_level(PIN_CAL_DATA);
#if CAL_DATA_INVERT
    level ^= 1u;
#endif

    if (s_bit < CAL_FRAME_BITS) {
        s_shift |= level << s_bit; /* LSB первым */
        s_bit++;
    }

    if (s_bit == CAL_FRAME_BITS) {
        app_event_t ev = { .type = EV_FRAME, .value = s_shift };
        BaseType_t woken = pdFALSE;
        xQueueSendFromISR(s_events, &ev, &woken);
        s_good++;
        s_bit = 0;
        s_shift = 0;
        if (woken == pdTRUE) {
            portYIELD_FROM_ISR(woken);
        }
    }
}

esp_err_t caliper_init(QueueHandle_t events)
{
    s_events = events;

    gpio_config_t clk = {
        .pin_bit_mask = 1ULL << PIN_CAL_CLK,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = CAL_CLK_EDGE,
    };
    ESP_RETURN_ON_ERROR(gpio_config(&clk), TAG, "clk config");

    gpio_config_t data = {
        .pin_bit_mask = 1ULL << PIN_CAL_DATA,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    ESP_RETURN_ON_ERROR(gpio_config(&data), TAG, "data config");

    esp_err_t err = gpio_install_isr_service(0);
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) { /* уже установлена — не ошибка */
        return err;
    }
    ESP_RETURN_ON_ERROR(gpio_isr_handler_add(PIN_CAL_CLK, clk_isr, NULL), TAG, "isr add");

    ESP_LOGI(TAG, "reading CLK=GPIO%d DATA=GPIO%d", PIN_CAL_CLK, PIN_CAL_DATA);
    return ESP_OK;
}

void caliper_stats(uint32_t *good, uint32_t *bad)
{
    *good = s_good;
    *bad = s_bad;
}
