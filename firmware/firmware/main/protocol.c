#include "protocol.h"

#include <stdio.h>

void caliper_decode_frame(uint32_t frame, caliper_sample_t *out)
{
    uint32_t raw = frame & 0xFFFFFu;
    bool negative = (frame >> 20) & 1u;
    bool inch = (frame >> 23) & 1u;

    int32_t cmm = (int32_t)raw;
    if (inch) {
        /* 1 единица = 0.0005 дюйма = 0.0127 мм = 1.27 сотых мм */
        cmm = (int32_t)(((int64_t)raw * 127 + 50) / 100);
    }
    if (negative) {
        cmm = -cmm;
    }

    out->centi_mm = cmm;
    out->inch_flag = inch;
    out->raw = raw;
}

int format_length(char *buf, size_t size, int32_t centi_mm, bool inch)
{
    const char *sign = centi_mm < 0 ? "-" : "";
    int64_t a = centi_mm < 0 ? -(int64_t)centi_mm : (int64_t)centi_mm;

    if (!inch) {
        return snprintf(buf, size, "%s%ld.%02ld mm\n", sign,
                        (long)(a / 100), (long)(a % 100));
    }

    /* дюймы *10000 = сотые мм * 10000 / 2540 = сотые мм * 500 / 127 */
    int64_t in_e4 = (a * 500 + 63) / 127;
    return snprintf(buf, size, "%s%ld.%04ld in\n", sign,
                    (long)(in_e4 / 10000), (long)(in_e4 % 10000));
}
