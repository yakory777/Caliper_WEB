/* Прогон UI на ПК: пишет кадры RGB565 в файл, tools/make_gifs.py собирает GIF.
 * gcc -O2 -Imain test/ui_preview.c main/ui.c -o ui_preview && ./ui_preview 1 frames1.raw */
#include <stdio.h>
#include <stdlib.h>
#include "ui.h"

static uint16_t fb[UI_W * UI_H];

static int ease(int t, int d) { if (t < 0) t = 0; if (t > d) t = d; long u = d - t; return (int)(1000 - u * u * u / ((long)d * d) * 1000 / d); }
/* позиция губок, сотые мм: сегменты с плавным ходом */
static int seg(int t, int t0, int t1, int a, int b) { return a + (b - a) * ease(t - t0, t1 - t0) / 1000; }

int main(int argc, char **argv)
{
    int sc = argc > 1 ? atoi(argv[1]) : 1;
    FILE *f = fopen(argc > 2 ? argv[2] : "frames.raw", "wb");
    int T = sc == 1 ? 10400 : 9800, step = 40;
    ui_model_t m = { .have_value = false, .battery_pct = 82 };
    if (sc == 2) { m.have_value = true; m.centi_mm = 8742; m.ble = true; }
    ui_init(fb, 0, sc == 1);
    ui_set_model(&m, 0);
    int last_upd = -1000; bool inch = false;
    for (int t = 0; t < T; t += step) {
        if (sc == 1) {
            int pos = 0;
            if (t >= 3000 && t < 5000) pos = seg(t, 3000, 4800, 0, 4237);
            else if (t >= 5000 && t < 5900) pos = 4237;
            else if (t >= 5900 && t < 7800) pos = seg(t, 5900, 6700, 4237, 11805);
            else if (t >= 7800 && t < 9000) pos = seg(t, 7800, 8800, 11805, 2340);
            else if (t >= 9000) pos = 2340;
            if (t >= 5900 && t < 7800 && pos == 0) pos = 4237;
            if (t >= 6700 && t < 7800) pos = 11805;
            if (t >= 2500 && t - last_upd >= 100) { m.have_value = true; m.centi_mm = pos; last_upd = t; ui_set_model(&m, t); }
            if (t == 4200) { m.ble = true; ui_set_model(&m, t); }
        } else {
            int pos = 8742;
            if (t >= 1000) pos = 0;
            if (t >= 1600 && t < 3000) pos = seg(t, 1600, 2800, 0, 1234);
            if (t >= 3000) pos = 1234;
            if (t == 1000) { m.centi_mm = 0; ui_event_tare(t, false); ui_set_model(&m, t); }
            if (t >= 1600 && t - last_upd >= 100 && t < 3000) { m.centi_mm = pos; last_upd = t; ui_set_model(&m, t); }
            if (t == 3400) { m.inch = true;  ui_set_model(&m, t); }
            if (t == 4800) { m.inch = false; ui_set_model(&m, t); }
            if (t == 5600) { m.autostream = true; ui_set_model(&m, t); }
            if (t == 6800) { m.ble = false; ui_set_model(&m, t); }
            if (t == 7800) { m.battery_pct = 12; ui_set_model(&m, t); }
            (void)inch;
        }
        ui_render(t);
        fwrite(fb, 2, UI_W * UI_H, f);
    }
    fclose(f);
    return 0;
}
