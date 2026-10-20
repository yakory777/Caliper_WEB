#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

typedef struct {
    int32_t offset_cmm;  /* смещение обнуления, сотые доли мм */
    bool use_inch;       /* единицы вывода: false = мм, true = дюймы */
    bool autostream;     /* отправлять при каждом изменении значения */
} settings_t;

/* Инициализирует NVS и загружает настройки (значения по умолчанию, если пусто). */
esp_err_t settings_init(settings_t *out);

esp_err_t settings_save(const settings_t *s);
