/* ui.h - анимированный интерфейс экрана 320x172.
 *
 * Чистый C без зависимостей от ESP-IDF и без float (у ESP32-C3 нет FPU).
 * Рисует весь кадр в буфер RGB565 (порядок байт процессора). Для отправки на
 * панель display.c меняет байты местами. Код компилируется и на ПК
 * (test/ui_preview.c), поэтому анимации можно смотреть без железа.
 */
#pragma once
#include <stdint.h>
#include <stdbool.h>

#define UI_W 320
#define UI_H 172

typedef struct {
    bool    have_value;   /* есть ли актуальное значение от считывателя */
    int32_t centi_mm;     /* значение в сотых долях мм (с учётом обнуления) */
    bool    inch;         /* показывать в дюймах */
    bool    ble;          /* ПК подключён по BLE */
    bool    autostream;   /* автоотправка включена */
    int     battery_pct;  /* 0..100 */
} ui_model_t;

typedef enum { UI_TOAST_INFO, UI_TOAST_OK, UI_TOAST_WARN } ui_toast_kind_t;

/* fb: буфер UI_W*UI_H*2 байт. play_boot: проиграть заставку (около 2.4 с). */
void ui_init(uint16_t *fb, uint32_t now_ms, bool play_boot);

/* Новое состояние. Анимации (цифры, единицы, тосты BLE/AUTO) запускаются сами. */
void ui_set_model(const ui_model_t *m, uint32_t now_ms);

/* Обнуление: волна от центра и тост. cleared = сброс обнуления. */
void ui_event_tare(uint32_t now_ms, bool cleared);

void ui_toast(const char *text, ui_toast_kind_t kind, uint32_t now_ms);

/* Рисует кадр. Возвращает, через сколько мс нужен следующий кадр
 * (33 = идёт анимация, 66 = медленная фоновая, 0 = картинка статична). */
int ui_render(uint32_t now_ms);
