#pragma once

#include <stddef.h>
#include <stdint.h>

#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

/* Вызывается из контекста задачи NimBLE при записи ПК в RX-характеристику.
 * Должна быть быстрой: только разобрать команду и положить событие в очередь. */
typedef void (*ble_nus_rx_cb_t)(const uint8_t *data, size_t len);

/* Nordic UART Service (NUS) на NimBLE:
 *   RX  (6E400002-...) ПК -> ESP32, запись
 *   TX  (6E400003-...) ESP32 -> ПК, уведомления */
esp_err_t ble_nus_init(QueueHandle_t events, ble_nus_rx_cb_t rx_cb);

/* Отправляет данные уведомлениями (режется на куски по MTU).
 * Если ПК не подключён или не подписан, ничего не делает. */
void ble_nus_send(const uint8_t *data, size_t len);

/* true, если ПК подключён и подписан на уведомления. */
int ble_nus_ready(void);
