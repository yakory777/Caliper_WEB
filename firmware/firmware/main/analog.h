#pragma once

#include "driver/gpio.h"
#include "esp_err.h"

/* Только ADC1: ADC2 конфликтует с радиоблоком при работе BLE. */
esp_err_t analog_init(void);

/* Сырое значение 0..4095 или -1 при ошибке. */
int analog_read_raw(gpio_num_t pin);

/* Напряжение аккумулятора в мВ (с учётом делителя). */
int analog_battery_mv(void);

/* Грубая оценка заряда 0..100 % по линейной шкале (кривая LiPo нелинейна). */
int analog_battery_percent(int mv);
