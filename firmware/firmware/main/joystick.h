#pragma once

#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

/* Запускает задачу опроса джойстика. Действия:
 *   нажатие кнопки          EV_TARE (обнулить)
 *   долгое нажатие          EV_CLEAR_TARE (сбросить обнуление)
 *   ось X в любую сторону   EV_TOGGLE_UNIT (мм <-> дюймы)
 *   ось Y вверх             EV_SEND_NOW (отправить значение сейчас)
 *   ось Y вниз              EV_TOGGLE_STREAM (автоотправка вкл/выкл)
 */
esp_err_t joystick_init(QueueHandle_t events);
