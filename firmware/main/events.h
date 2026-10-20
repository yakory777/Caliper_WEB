#pragma once

#include <stdint.h>

/* Все модули отправляют события в одну очередь, обрабатывает их app_main. */
typedef enum {
    EV_FRAME,          /* value = сырые 24 бита пакета штангенциркуля */
    EV_TARE,           /* обнулить: текущее положение становится нулём */
    EV_CLEAR_TARE,     /* сбросить обнуление (абсолютные показания) */
    EV_TOGGLE_UNIT,    /* мм <-> дюймы */
    EV_TOGGLE_STREAM,  /* автоматическая отправка при изменении: вкл/выкл */
    EV_SEND_NOW,       /* отправить текущее значение один раз */
    EV_STATUS,         /* отправить статус */
    EV_BATTERY,        /* отправить напряжение батареи */
    EV_BLE_SUBSCRIBED, /* ПК подписался на уведомления */
} app_ev_type_t;

typedef struct {
    app_ev_type_t type;
    uint32_t value;
} app_event_t;
