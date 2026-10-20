#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"
#include "ui.h"

/* Состояние для экрана (поля описаны в ui.h). battery_pct: 0..100, -1 если неизвестно. */
typedef ui_model_t display_state_t;

/* Инициализирует SPI, панель ST7789 и подсветку, запускает задачу отрисовки. */
esp_err_t display_init(void);

/* Потокобезопасно: сохраняет состояние. Отрисовка и анимации идут в отдельной задаче,
 * кадры рисуются только пока что-то движется (иначе экран статичен и процессор свободен). */
void display_update(const display_state_t *s);

/* Включает подсветку и сбрасывает таймер её гашения. */
void display_wake(void);

/* Обнуление: волна на экране и тост. cleared = сброс обнуления. Потокобезопасно. */
void display_event_tare(bool cleared);
