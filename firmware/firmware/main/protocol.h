#pragma once

/* Чистая логика без зависимостей от ESP-IDF: проверяется на ПК, см. test/ */

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct {
    int32_t  centi_mm;   /* значение со знаком в сотых долях миллиметра */
    bool     inch_flag;  /* бит 23 пакета: штангенциркуль выдаёт дюймы */
    uint32_t raw;        /* 20-битное значение без знака */
} caliper_sample_t;

/* Разбор 24-битного пакета (LSB первым):
 *   биты 0..19  значение, бит 20 знак, бит 23 признак дюймов.
 * В режиме дюймов значение в единицах 0.0005 дюйма (по описаниям протокола,
 * нужно проверить на своём доноре). Рекомендуется держать донор в мм. */
void caliper_decode_frame(uint32_t frame, caliper_sample_t *out);

/* Форматирует "12.34 mm\n" или "1.2345 in\n". Возвращает длину строки. */
int format_length(char *buf, size_t size, int32_t centi_mm, bool inch);
