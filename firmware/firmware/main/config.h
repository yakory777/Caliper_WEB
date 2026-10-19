#pragma once

#include "driver/gpio.h"

/* ---------- Распиновка (см. ТЗ, п. 3) ---------- */
#define PIN_CAL_CLK   GPIO_NUM_4   /* CLK считывателя, прерывание по фронту */
#define PIN_CAL_DATA  GPIO_NUM_5   /* DATA считывателя */
#define PIN_JOY_X     GPIO_NUM_0   /* ADC1_CH0 */
#define PIN_JOY_Y     GPIO_NUM_1   /* ADC1_CH1 */
#define PIN_JOY_SW    GPIO_NUM_2   /* кнопка джойстика, активный уровень 0 */
#define PIN_VBAT      GPIO_NUM_3   /* ADC1_CH3, делитель 220к/220к */

/* ---------- Протокол штангенциркуля: ПРОВЕРИТЬ НА СВОЁМ ДОНОРЕ ---------- */
/* Фронт CLK, по которому читается DATA (GPIO_INTR_POSEDGE или GPIO_INTR_NEGEDGE) */
#define CAL_CLK_EDGE        GPIO_INTR_POSEDGE
/* 1, если логика DATA инвертирована (например, после транзисторного левел-шифтера) */
#define CAL_DATA_INVERT     0
/* Пауза между тактами, после которой считается, что начался новый пакет */
#define CAL_FRAME_GAP_US    500
#define CAL_FRAME_BITS      24

/* ---------- Джойстик (сырые отсчёты АЦП 0..4095) ---------- */
#define JOY_DEAD            150    /* мёртвая зона вокруг центра */
#define JOY_TRIGGER         700    /* отклонение, при котором срабатывает действие */
#define JOY_RELEASE         350    /* отклонение, ниже которого стик считается отпущенным */
#define JOY_POLL_MS         10
#define JOY_LONG_PRESS_MS   1500   /* долгое нажатие кнопки = сброс обнуления */
#define JOY_Y_SWAP          0      /* 1, если «вверх» и «вниз» перепутаны из-за установки модуля */

/* ---------- Батарея ---------- */
#define VBAT_DIVIDER        2      /* 220к / 220к */
#define VBAT_EMPTY_MV       3300
#define VBAT_FULL_MV        4200

/* ---------- BLE ---------- */
#define BLE_DEVICE_NAME     "BLE-Caliper"
