/* BLE-штангенциркуль: чтение пакетов считывателя, экран, джойстик, передача по BLE (Nordic UART).
 *
 * Все модули шлют события в одну очередь, здесь они обрабатываются по очереди.
 * Показания выводятся на экран независимо от того, подключён ли ПК.
 * Команды с ПК (символ в RX-характеристику):
 *   Z обнулить   C сбросить обнуление   U мм/дюймы   A автоотправка вкл/выкл
 *   G отправить сейчас   B батарея   ? статус
 */
#include <ctype.h>
#include <stdio.h>
#include <string.h>

#include "analog.h"
#include "ble_nus.h"
#include "caliper.h"
#include "config.h"
#include "display.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "events.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "joystick.h"
#include "protocol.h"
#include "settings.h"

static const char *TAG = "main";

#define BATTERY_PERIOD_US (30LL * 1000000)

static QueueHandle_t s_events;
static settings_t s_set;
static int32_t s_cur_cmm;     /* последнее значение со штангенциркуля */
static bool s_have_value;
static int32_t s_last_sent = INT32_MIN;   /* что последним ушло по BLE */
static int32_t s_last_shown = INT32_MIN;  /* что последним показано на экране */
static uint32_t s_unit_warned;
static int s_battery_pct = -1;
static int64_t s_battery_us;
static bool s_ble_prev;

static void send_text(const char *s)
{
    ble_nus_send((const uint8_t *)s, strlen(s));
}

static void send_value(void)
{
    if (!s_have_value) {
        send_text("NO DATA\n");
        return;
    }
    char buf[32];
    int32_t shown = s_cur_cmm - s_set.offset_cmm;
    format_length(buf, sizeof buf, shown, s_set.use_inch);
    send_text(buf);
    s_last_sent = shown;
}

static void send_battery(void)
{
    int mv = analog_battery_mv();
    if (mv < 0) {
        send_text("BAT ERR\n");
        return;
    }
    char buf[40];
    snprintf(buf, sizeof buf, "BAT %d.%03d V %d%%\n", mv / 1000, mv % 1000,
             analog_battery_percent(mv));
    send_text(buf);
}

static void send_status(void)
{
    uint32_t good, bad;
    caliper_stats(&good, &bad);
    char buf[96];
    snprintf(buf, sizeof buf, "OK frames=%lu bad=%lu offset=%ld unit=%s auto=%s\n",
             (unsigned long)good, (unsigned long)bad, (long)s_set.offset_cmm,
             s_set.use_inch ? "in" : "mm", s_set.autostream ? "on" : "off");
    send_text(buf);
}

static void save(void)
{
    if (settings_save(&s_set) != ESP_OK) {
        ESP_LOGW(TAG, "failed to save settings");
    }
}

/* Собирает состояние для экрана. */
static void ui_refresh(void)
{
    bool ble = ble_nus_ready();
    s_ble_prev = ble;

    display_state_t st = {
        .have_value = s_have_value,
        .centi_mm = s_cur_cmm - s_set.offset_cmm,
        .inch = s_set.use_inch,
        .ble = ble,
        .autostream = s_set.autostream,
        .battery_pct = s_battery_pct,
    };
    display_update(&st);
}

static void read_battery(void)
{
    int mv = analog_battery_mv();
    s_battery_pct = mv < 0 ? -1 : analog_battery_percent(mv);
    s_battery_us = esp_timer_get_time();
}

/* Раз в 30 с обновляем заряд, и сразу замечаем подключение/отключение ПК. */
static void housekeeping(void)
{
    bool changed = false;
    if (esp_timer_get_time() - s_battery_us > BATTERY_PERIOD_US) {
        read_battery();
        changed = true;
    }
    if (ble_nus_ready() != s_ble_prev) {
        changed = true;
        display_wake();
    }
    if (changed) {
        ui_refresh();
    }
}

/* Команды с ПК: превращаем в события (выполняется в задаче NimBLE, поэтому быстро). */
static void on_ble_rx(const uint8_t *data, size_t len)
{
    for (size_t i = 0; i < len; i++) {
        app_event_t ev = { .value = 0 };
        switch (toupper(data[i])) {
        case 'Z': ev.type = EV_TARE; break;
        case 'C': ev.type = EV_CLEAR_TARE; break;
        case 'U': ev.type = EV_TOGGLE_UNIT; break;
        case 'A': ev.type = EV_TOGGLE_STREAM; break;
        case 'G': ev.type = EV_SEND_NOW; break;
        case 'B': ev.type = EV_BATTERY; break;
        case '?': ev.type = EV_STATUS; break;
        default: continue;
        }
        xQueueSend(s_events, &ev, 0);
    }
}

static void handle_frame(uint32_t frame)
{
    caliper_sample_t s;
    caliper_decode_frame(frame, &s);

    if (s.inch_flag && s_unit_warned++ == 0) {
        ESP_LOGW(TAG, "caliper reports inches; recommended to keep the donor in mm");
    }

    s_cur_cmm = s.centi_mm;
    s_have_value = true;

    int32_t shown = s_cur_cmm - s_set.offset_cmm;

    if (shown != s_last_shown) { /* значение изменилось: обновить экран и разбудить подсветку */
        s_last_shown = shown;
        display_wake();
        ui_refresh();
    }

    if (shown != s_last_sent) {
        ESP_LOGD(TAG, "value %ld (0.01 mm)", (long)shown);
        if (s_set.autostream && ble_nus_ready()) {
            send_value();
        } else {
            s_last_sent = shown; /* не копим «старые» отличия, пока автоотправка выключена */
        }
    }
}

void app_main(void)
{
    ESP_ERROR_CHECK(settings_init(&s_set));

    s_events = xQueueCreate(16, sizeof(app_event_t));
    configASSERT(s_events);

    ESP_ERROR_CHECK(analog_init());
    read_battery();
    ESP_ERROR_CHECK(display_init());
    ui_refresh();
    ESP_ERROR_CHECK(ble_nus_init(s_events, on_ble_rx));
    ESP_ERROR_CHECK(caliper_init(s_events));
    ESP_ERROR_CHECK(joystick_init(s_events));

    ESP_LOGI(TAG, "ready");

    for (;;) {
        app_event_t ev;
        if (xQueueReceive(s_events, &ev, pdMS_TO_TICKS(1000)) == pdTRUE) {
            switch (ev.type) {
            case EV_FRAME:
                handle_frame(ev.value);
                break;

            case EV_TARE:
                display_event_tare(false);
                if (s_have_value) {
                    s_set.offset_cmm = s_cur_cmm;
                    save();
                }
                send_text("TARE\n");
                send_value();
                break;

            case EV_CLEAR_TARE:
                display_event_tare(true);
                s_set.offset_cmm = 0;
                save();
                send_text("TARE CLEARED\n");
                send_value();
                break;

            case EV_TOGGLE_UNIT:
                s_set.use_inch = !s_set.use_inch;
                save();
                send_value();
                break;

            case EV_TOGGLE_STREAM:
                s_set.autostream = !s_set.autostream;
                save();
                send_text(s_set.autostream ? "AUTO ON\n" : "AUTO OFF\n");
                break;

            case EV_SEND_NOW:
                send_value();
                break;

            case EV_STATUS:
                send_status();
                break;

            case EV_BATTERY:
                send_battery();
                break;

            case EV_BLE_SUBSCRIBED:
                send_text("BLE-Caliper ready\n");
                send_value();
                break;
            }

            if (ev.type != EV_FRAME) { /* любое действие пользователя: показать и разбудить экран */
                display_wake();
                s_last_shown = s_cur_cmm - s_set.offset_cmm;
                ui_refresh();
            }
        }
        housekeeping();
    }
}
