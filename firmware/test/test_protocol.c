/* Проверка разбора и форматирования на ПК:
 *   gcc -Wall -Wextra -I../main test_protocol.c ../main/protocol.c -o test_protocol && ./test_protocol
 */
#include <stdio.h>
#include <string.h>

#include "protocol.h"

static int failures;

#define CHECK(cond, msg) do { if (!(cond)) { printf("FAIL: %s\n", msg); failures++; } } while (0)

static void check_text(int32_t cmm, bool inch, const char *expected)
{
    char buf[32];
    format_length(buf, sizeof buf, cmm, inch);
    if (strcmp(buf, expected) != 0) {
        printf("FAIL: format(%d, inch=%d) = \"%s\", ожидалось \"%s\"\n",
               (int)cmm, (int)inch, buf, expected);
        failures++;
    }
}

int main(void)
{
    caliper_sample_t s;

    caliper_decode_frame(1234, &s);
    CHECK(s.centi_mm == 1234 && !s.inch_flag, "+12.34 мм");

    caliper_decode_frame((1u << 20) | 1234, &s);
    CHECK(s.centi_mm == -1234, "-12.34 мм (бит знака)");

    caliper_decode_frame(0xFFFFFu, &s);
    CHECK(s.centi_mm == 1048575, "максимум 20 бит");

    caliper_decode_frame((1u << 23) | 2000, &s);
    CHECK(s.inch_flag && s.centi_mm == 2540, "2000 ед. = 1 дюйм = 25.40 мм");

    caliper_decode_frame(0, &s);
    CHECK(s.centi_mm == 0, "ноль");

    check_text(1234, false, "12.34 mm\n");
    check_text(-5, false, "-0.05 mm\n");
    check_text(0, false, "0.00 mm\n");
    check_text(2540, true, "1.0000 in\n");
    check_text(-1270, true, "-0.5000 in\n");

    if (failures == 0) {
        printf("OK: все проверки пройдены\n");
        return 0;
    }
    printf("Провалено проверок: %d\n", failures);
    return 1;
}
