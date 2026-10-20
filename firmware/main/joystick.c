#include "joystick.h"

#include <stdbool.h>
#include <stdlib.h>

#include "analog.h"
#include "config.h"
#include "esp_check.h"
#include "esp_log.h"
#include "events.h"
#include "freertos/task.h"

static const char *TAG = "joystick";

static QueueHandle_t s_events;

static void post(app_ev_type_t type)
{
    app_event_t ev = { .type = type, .value = 0 };
    xQueueSend(s_events, &ev, 0);
}

/* Среднее по серии отсчётов — калибровка центра при старте (джойстики Switch дрейфуют). */
static int calibrate_center(gpio_num_t pin)
{
    long sum = 0;
    int n = 0;
    for (int i = 0; i < 64; i++) {
        int v = analog_read_raw(pin);
        if (v >= 0) {
            sum += v;
            n++;
        }
        vTaskDelay(pdMS_TO_TICKS(5));
    }
    return n ? (int)(sum / n) : 2048;
}

/* Триггер оси с гистерезисом: срабатывает один раз на отклонение.
 * Возвращает +1 / -1 в момент срабатывания, иначе 0. */
static int axis_trigger(int delta, int *state)
{
    if (*state == 0) {
        if (delta > JOY_TRIGGER) {
            *state = 1;
            return 1;
        }
        if (delta < -JOY_TRIGGER) {
            *state = -1;
            return -1;
        }
    } else if (abs(delta) < JOY_RELEASE) {
        *state = 0;
    }
    return 0;
}

static void joystick_task(void *arg)
{
    (void)arg;
    int cx = calibrate_center(PIN_JOY_X);
    int cy = calibrate_center(PIN_JOY_Y);
    ESP_LOGI(TAG, "center x=%d y=%d", cx, cy);

    int x_state = 0, y_state = 0;
    int idle_ms = 0;

    bool pressed = false;
    bool long_fired = false;
    int held_ms = 0;
    int stable_cnt = 0;
    bool raw_prev = false;

    for (;;) {
        vTaskDelay(pdMS_TO_TICKS(JOY_POLL_MS));

        int x = analog_read_raw(PIN_JOY_X);
        int y = analog_read_raw(PIN_JOY_Y);
        if (x >= 0 && y >= 0) {
            int dx = x - cx;
            int dy = y - cy;

            /* Медленное подстраивание центра, пока стик отпущен (борьба с дрейфом) */
            if (abs(dx) < JOY_DEAD && abs(dy) < JOY_DEAD) {
                idle_ms += JOY_POLL_MS;
                if (idle_ms > 2000) {
                    cx += (x - cx) / 16;
                    cy += (y - cy) / 16;
                }
            } else {
                idle_ms = 0;
            }

            if (axis_trigger(dx, &x_state) != 0) {
                post(EV_TOGGLE_UNIT);
            }
            int ty = axis_trigger(dy, &y_state);
            if (JOY_Y_SWAP) {
                ty = -ty;
            }
            if (ty > 0) {
                post(EV_SEND_NOW);
            } else if (ty < 0) {
                post(EV_TOGGLE_STREAM);
            }
        }

        /* Кнопка: антидребезг (3 одинаковых отсчёта подряд = 30 мс) */
        bool raw_now = (gpio_get_level(PIN_JOY_SW) == 0);
        if (raw_now == raw_prev) {
            if (stable_cnt < 3) {
                stable_cnt++;
            }
        } else {
            stable_cnt = 0;
            raw_prev = raw_now;
        }
        if (stable_cnt >= 3 && raw_now != pressed) {
            pressed = raw_now;
            if (pressed) {
                held_ms = 0;
                long_fired = false;
            } else if (!long_fired) {
                post(EV_TARE); /* короткое нажатие определяется по отпусканию */
            }
        }
        if (pressed && !long_fired) {
            held_ms += JOY_POLL_MS;
            if (held_ms >= JOY_LONG_PRESS_MS) {
                long_fired = true;
                post(EV_CLEAR_TARE);
            }
        }
    }
}

esp_err_t joystick_init(QueueHandle_t events)
{
    s_events = events;

    gpio_config_t sw = {
        .pin_bit_mask = 1ULL << PIN_JOY_SW,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE, /* плюс внешний 10 кОм на плате */
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    ESP_RETURN_ON_ERROR(gpio_config(&sw), TAG, "sw config");

    BaseType_t ok = xTaskCreate(joystick_task, "joystick", 3072, NULL, 4, NULL);
    return ok == pdPASS ? ESP_OK : ESP_ERR_NO_MEM;
}
