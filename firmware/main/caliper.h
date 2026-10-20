#pragma once

#include <stdint.h>

#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

/* Подписывается на CLK (прерывание), собирает 24 бита и кладёт готовый пакет
 * в очередь событий как EV_FRAME. */
esp_err_t caliper_init(QueueHandle_t events);

/* Статистика для диагностики: целые и оборванные пакеты. */
void caliper_stats(uint32_t *good, uint32_t *bad);
