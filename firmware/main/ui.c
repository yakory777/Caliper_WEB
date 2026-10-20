/* ui.c - см. ui.h. Все вычисления целочисленные. */
#include "ui.h"
#include <stdio.h>
#include <string.h>
#include "ui_font.h"
#include "ui_logo.h"

/* ---------- палитра (0xRRGGBB) ---------- */
#define C_ACC     0x17A89B   /* бирюзовый из логотипа */
#define C_VIO     0x0E7C8A   /* глубокий бирюзовый (конец градиента) */
#define C_INK     0x2B3946   /* графитовый из логотипа */
#define C_DIM     0x7A8996
#define C_TICK    0xB7C3CA
#define C_PILL    0xDEE6EA
#define C_CARD    0xFFFFFF
#define C_GREEN   0x2FBF71
#define C_AMBER   0xF2A31B
#define C_RED     0xE5484D

/* ---------- геометрия ---------- */
#define BASE_Y     112          /* базовая линия больших цифр */
#define X_RIGHT    262          /* правый край числа */
#define X_UNIT     272
#define RULER_X0   24
#define RULER_X1   296
#define RULER_W    (RULER_X1 - RULER_X0)
#define RULER_Y    146          /* линия шкалы */
#define NSLOT      8
#define ROLL_MS    240
#define ROLL_DIST  40
#define BOOT_MS    2800
#define TOAST_IN   260
#define TOAST_HOLD 1500
#define TOAST_OUT  220

typedef struct { char ch, prev; int8_t dir; uint32_t t0; } slot_t;

static struct {
    uint16_t *fb;
    bool boot, primed;
    uint32_t t_boot, last_ms;
    ui_model_t m;
    slot_t slot[NSLOT];
    uint32_t t_unit, t_tare, t_toast, t_ble;
    char toast[40];
    ui_toast_kind_t toast_kind;
    int32_t marker16, target16;
    int ble_a, auto_a;           /* плавные 0..255 */
} U;

/* ---------- мелкая математика ---------- */
static inline int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }
static inline int absi(int v) { return v < 0 ? -v : v; }
static inline int32_t age_of(uint32_t now, uint32_t t) { return (int32_t)(now - t); }

static uint32_t isqrt_u(uint32_t n)
{
    uint32_t r = 0, b = 1u << 30;
    while (b > n) b >>= 2;
    while (b) {
        if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else { r >>= 1; }
        b >>= 2;
    }
    return r;
}

/* прогресс 0..1024 */
static int prog(int32_t age, int delay, int dur)
{
    return clampi((int)((age - delay) * 1024 / dur), 0, 1024);
}
static int ease_out(int t)   /* кубическое замедление, 0..1024 */
{
    int u = 1024 - clampi(t, 0, 1024);
    return 1024 - (((u * u) >> 10) * u >> 10);
}
static int approach(int v, int target, int step)
{
    if (v < target) { v += step; if (v > target) v = target; }
    else if (v > target) { v -= step; if (v < target) v = target; }
    return v;
}
static int tri(uint32_t now, int period)   /* треугольная волна 0..255 */
{
    int p = (int)(now % (uint32_t)period) * 512 / period;
    return p < 256 ? p : 511 - p;
}

/* ---------- цвет ---------- */
static inline uint16_t pack565(uint32_t c)
{
    return (uint16_t)(((c >> 8) & 0xF800) | ((c >> 5) & 0x07E0) | ((c >> 3) & 0x001F));
}
static uint32_t mix(uint32_t a, uint32_t b, int t)  /* t: 0..256 */
{
    t = clampi(t, 0, 256);
    int r = (int)(a >> 16 & 255), g = (int)(a >> 8 & 255), bl = (int)(a & 255);
    r  += (((int)(b >> 16 & 255) - r)  * t) >> 8;
    g  += (((int)(b >> 8 & 255)  - g)  * t) >> 8;
    bl += (((int)(b & 255)       - bl) * t) >> 8;
    return (uint32_t)(r << 16 | g << 8 | bl);
}

static inline void blend_px(int x, int y, uint32_t c, int a)
{
    if ((unsigned)x >= UI_W || (unsigned)y >= UI_H || a <= 0) return;
    uint16_t *p = &U.fb[y * UI_W + x];
    if (a >= 255) { *p = pack565(c); return; }
    uint16_t d = *p;
    int dr = (d >> 11) & 31, dg = (d >> 5) & 63, db = d & 31;
    dr = (dr << 3) | (dr >> 2); dg = (dg << 2) | (dg >> 4); db = (db << 3) | (db >> 2);
    int a2 = a + (a >> 7);
    int r = dr + ((((int)(c >> 16 & 255)) - dr) * a2 >> 8);
    int g = dg + ((((int)(c >> 8 & 255))  - dg) * a2 >> 8);
    int b = db + ((((int)(c & 255))       - db) * a2 >> 8);
    *p = (uint16_t)(((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3));
}

/* ---------- примитивы ---------- */
static void rect(int x, int y, int w, int h, uint32_t c, int a)
{
    for (int j = 0; j < h; j++)
        for (int i = 0; i < w; i++) blend_px(x + i, y + j, c, a);
}

/* скруглённый прямоугольник с антиалиасингом углов */
static void rrect(int x, int y, int w, int h, int r, uint32_t c, int a)
{
    if (r > h / 2) r = h / 2;
    if (r > w / 2) r = w / 2;
    for (int j = 0; j < h; j++) {
        for (int i = 0; i < w; i++) {
            int cx = -1, cy = -1, cov = 255;
            if (i < r) cx = r; else if (i >= w - r) cx = w - r;
            if (j < r) cy = r; else if (j >= h - r) cy = h - r;
            if (cx >= 0 && cy >= 0 && r > 0) {
                int dx = 2 * i + 1 - 2 * cx, dy = 2 * j + 1 - 2 * cy;
                cov = clampi(128 + ((4 * r * r - (dx * dx + dy * dy)) * 16) / r, 0, 255);
            }
            blend_px(x + i, y + j, c, cov * a / 255);
        }
    }
}

/* залитый круг. Центр (cx,cy) - граница пикселей, r в пикселях */
static void disc(int cx, int cy, int r, uint32_t c, int a)
{
    for (int j = -r - 1; j <= r; j++)
        for (int i = -r - 1; i <= r; i++) {
            int dx = 2 * i + 1, dy = 2 * j + 1;
            int cov = clampi(128 + ((4 * r * r - (dx * dx + dy * dy)) * 16) / (r ? r : 1), 0, 255);
            blend_px(cx + i, cy + j, c, cov * a / 255);
        }
}

/* кольцо толщиной w (px), радиус r. Для крупных радиусов считает только полосу */
/* угол по часовой от верха, 0..4095 (монотонное «алмазное» приближение, без тригонометрии) */
static int cw_angle(int dx, int dy)
{
    int x = dx, y = -dy, d;                      /* y вверх */
    int s = absi(x) + absi(y);
    if (s == 0) return 0;
    int k;                                       /* 0..4096 против часовой от +x */
    if (y >= 0) k = x >= 0 ? y * 1024 / s : 1024 + (-x) * 1024 / s;
    else        k = x < 0 ? 2048 + (-y) * 1024 / s : 3072 + x * 1024 / s;
    d = (1024 - k) & 4095;                       /* по часовой от верха */
    return d;
}

/* кольцо толщиной w (px), радиус r; sweep 0..4096 - сколько дуги показать по часовой от верха */
static void ring_arc(int cx, int cy, int r, int w, uint32_t c, int a, int sweep)
{
    if (r < 1 || a <= 0) return;
    int hw = w / 2 + 1;
    int ro = r + hw, ri = r - hw;
    for (int y = cy - ro; y <= cy + ro; y++) {
        if ((unsigned)y >= UI_H) continue;
        int dy = 2 * y + 1 - 2 * cy;
        int o2 = 4 * ro * ro - dy * dy;
        if (o2 <= 0) continue;
        int xo = (int)isqrt_u((uint32_t)o2) / 2 + 1;
        int xi = -1;
        if (ri > 0) {
            int i2 = 4 * ri * ri - dy * dy;
            if (i2 > 0) xi = (int)isqrt_u((uint32_t)i2) / 2 - 1;
        }
        int x0 = clampi(cx - xo, 0, UI_W - 1), x1 = clampi(cx + xo, 0, UI_W - 1);
        for (int x = x0; x <= x1; x++) {
            int dx = 2 * x + 1 - 2 * cx;
            if (xi >= 0 && absi(dx) < 2 * xi) { x = cx + xi - 1; continue; }
            int d4 = dx * dx + dy * dy;
            int diff = absi(d4 - 4 * r * r);
            int cov = clampi(128 * (w + 1) - diff * 32 / r, 0, 255);
            if (sweep < 4096 && cw_angle(dx, dy) > sweep) continue;
            blend_px(x, y, c, cov * a / 255);
        }
    }
}
static void ring(int cx, int cy, int r, int w, uint32_t c, int a) { ring_arc(cx, cy, r, w, c, a, 4096); }

/* ---------- текст ---------- */
static const ui_glyph_t *glyph_of(const ui_font_t *f, int cp)
{
    int lo = 0, hi = (int)f->n - 1;
    while (lo <= hi) {
        int mid = (lo + hi) / 2;
        if (f->cp[mid] == cp) return &f->g[mid];
        if (f->cp[mid] < cp) lo = mid + 1; else hi = mid - 1;
    }
    return 0;
}

/* следующий символ строки UTF-8 (2 байта максимум и 3 для стрелки) */
static int next_cp(const char **ps)
{
    const unsigned char *p = (const unsigned char *)*ps;
    int cp = *p++;
    if (cp >= 0xE0)      { cp = ((cp & 0x0F) << 12) | ((p[0] & 0x3F) << 6) | (p[1] & 0x3F); p += 2; }
    else if (cp >= 0xC0) { cp = ((cp & 0x1F) << 6) | (p[0] & 0x3F); p += 1; }
    *ps = (const char *)p;
    return cp;
}

static void glyph_blit(const ui_font_t *f, int ch, int x, int base, uint32_t col, int alpha,
                       int cy0, int cy1)
{
    const ui_glyph_t *g = glyph_of(f, ch);
    if (!g || !g->w || alpha <= 0) return;
    const uint8_t *d = f->data + g->off;
    int a2 = alpha + (alpha >> 7);
    for (int r = 0; r < g->h; r++) {
        int y = base + g->yo + r;
        if (y < cy0 || y >= cy1) continue;
        for (int cidx = 0; cidx < g->w; cidx++) {
            int m = d[r * g->w + cidx];
            if (m) blend_px(x + cidx, y, col, (m * a2) >> 8);
        }
    }
}

static int text_w(const ui_font_t *f, const char *s, int ls)
{
    int w = 0;
    while (*s) { const ui_glyph_t *g = glyph_of(f, next_cp(&s)); if (g) w += g->adv + ls; }
    return w > 0 ? w - ls : 0;
}

static int text_draw(const ui_font_t *f, int x, int base, const char *s, uint32_t col, int alpha, int ls)
{
    while (*s) {
        int cp = next_cp(&s);
        const ui_glyph_t *g = glyph_of(f, cp);
        if (!g) continue;
        glyph_blit(f, cp, x + g->xo, base, col, alpha, 0, UI_H);
        x += g->adv + ls;
    }
    return x;
}

/* ---------- ячейки большого числа ---------- */
static int digit_cell_w(void)
{
    static int w;
    if (!w) for (int c = '0'; c <= '9'; c++) { const ui_glyph_t *g = glyph_of(&FONT_BIG, c); if (g && g->adv > w) w = g->adv; }
    return w;
}
static int cell_w(char ch)
{
    if (ch >= '0' && ch <= '9') return digit_cell_w();
    if (ch == '.' || ch == '-') { const ui_glyph_t *g = glyph_of(&FONT_BIG, ch); return g ? g->adv + (ch == '.' ? 2 : 6) : 0; }
    return 0;
}
static void big_glyph_in_cell(char ch, int cell_x, int cw, int ybase, uint32_t col, int alpha, int cy0, int cy1)
{
    const ui_glyph_t *g = glyph_of(&FONT_BIG, ch);
    if (!g || !g->w) return;
    glyph_blit(&FONT_BIG, ch, cell_x + (cw - g->w) / 2, ybase, col, alpha, cy0, cy1);
}

/* ---------- строка значения ---------- */
static void build_string(char *s, size_t n, const ui_model_t *m)
{
    if (!m->have_value) { snprintf(s, n, "--.--"); return; }
    int32_t v = m->centi_mm;
    bool neg = v < 0;
    int32_t a = neg ? -v : v;
    if (!m->inch) {
        snprintf(s, n, "%s%d.%02d", (neg && a) ? "-" : "", (int)(a / 100), (int)(a % 100));
    } else {
        int64_t i4 = ((int64_t)a * 1000 + 127) / 254;          /* 1e-4 дюйма */
        snprintf(s, n, "%s%d.%04d", (neg && i4) ? "-" : "", (int)(i4 / 10000), (int)(i4 % 10000));
    }
}

static void apply_string(const char *s, uint32_t now, bool instant, bool from_zero)
{
    int len = (int)strlen(s);
    for (int k = 0; k < NSLOT; k++) {
        char ch = (len - 1 - k >= 0) ? s[len - 1 - k] : ' ';
        slot_t *sl = &U.slot[k];
        if (instant) { sl->ch = sl->prev = ch; sl->t0 = now - 100000; continue; }
        if (from_zero) {
            bool dig = ch >= '0' && ch <= '9';
            if (!dig) { sl->ch = sl->prev = ch; sl->t0 = now - 100000; continue; }
            sl->ch = sl->prev = '0';
        }
        if (ch != sl->ch) {
            sl->prev = sl->ch;
            sl->ch = ch;
            sl->dir = (char)(ch > sl->prev ? 1 : -1);
            sl->t0 = now + (from_zero ? (uint32_t)((NSLOT - 1 - k) * 45) : 0);
        }
    }
}

/* ---------- публичное API ---------- */
void ui_init(uint16_t *fb, uint32_t now_ms, bool play_boot)
{
    memset(&U, 0, sizeof U);
    U.fb = fb;
    U.boot = play_boot;
    U.t_boot = now_ms;
    U.last_ms = now_ms;
    U.t_unit = U.t_tare = U.t_toast = U.t_ble = now_ms - 100000;
    for (int k = 0; k < NSLOT; k++) { U.slot[k].ch = U.slot[k].prev = ' '; U.slot[k].t0 = now_ms - 100000; }
    U.marker16 = U.target16 = RULER_X0 * 16;
    U.m.battery_pct = 100;
    char s[16];
    build_string(s, sizeof s, &U.m);
    apply_string(s, now_ms, true, false);
}

void ui_toast(const char *text, ui_toast_kind_t kind, uint32_t now_ms)
{
    snprintf(U.toast, sizeof U.toast, "%s", text);
    U.toast_kind = kind;
    U.t_toast = now_ms;
}

void ui_event_tare(uint32_t now_ms, bool cleared)
{
    U.t_tare = now_ms;
    ui_toast(cleared ? "ОБНУЛЕНИЕ СБРОШЕНО" : "ОБНУЛЕНО", UI_TOAST_OK, now_ms);
}

void ui_set_model(const ui_model_t *m, uint32_t now_ms)
{
    char s[16];
    bool unit_changed = U.primed && (m->inch != U.m.inch);
    bool first_val = U.primed && !U.m.have_value && m->have_value;

    build_string(s, sizeof s, m);
    apply_string(s, now_ms, unit_changed, first_val);
    if (unit_changed) U.t_unit = now_ms;

    if (U.primed) {
        if (m->ble && !U.m.ble) { ui_toast("ПОДКЛЮЧЕНО", UI_TOAST_OK, now_ms); U.t_ble = now_ms; }
        else if (!m->ble && U.m.ble) ui_toast("ОТКЛЮЧЕНО", UI_TOAST_WARN, now_ms);
        if (m->autostream != U.m.autostream) ui_toast(m->autostream ? "АВТО ВКЛ" : "АВТО ВЫКЛ", UI_TOAST_INFO, now_ms);
    } else if (m->ble) {
        U.ble_a = 255;
    }
    if (!U.primed) U.auto_a = m->autostream ? 255 : 0;

    int32_t a = m->centi_mm < 0 ? -m->centi_mm : m->centi_mm;
    if (a > 15000) a = 15000;
    U.target16 = m->have_value ? RULER_X0 * 16 + (int32_t)((int64_t)a * RULER_W * 16 / 15000) : RULER_X0 * 16;

    U.m = *m;
    U.primed = true;
}

/* ---------- отрисовка частей ---------- */
static uint32_t grad_at(int x) { return mix(C_ACC, C_VIO, (x - RULER_X0) * 256 / RULER_W); }

static void draw_ruler(int R, int mx, int ma)
{
    int rr = R * 1250 / 1024;                     /* радиус раскрытия от центра */
    int half = clampi(rr * 140 / 1024, 0, 148);
    for (int x = 160 - half; x <= 160 + half; x++) blend_px(x, RULER_Y, C_TICK, 200);

    for (int mm = 0; mm <= 150; mm += 5) {
        int x = RULER_X0 + mm * RULER_W / 150;
        int kind = (mm % 50 == 0) ? 2 : ((mm % 10 == 0) ? 1 : 0);
        int h = kind == 2 ? 13 : (kind == 1 ? 9 : 5);
        int dc = absi(x - 160) * 1024 / 140;
        int pop = clampi((rr - dc) * 4, 0, 1024);
        if (pop <= 0) continue;
        int adx = absi(x - mx), extra = 0;
        if (ma > 0 && adx < 26) { int q = 26 - adx; extra = q * q * 8 / (26 * 26); }
        h = ((h + extra) * pop) >> 10;
        int lit = ma > 0 ? clampi((mx - x + 4) * 256 / 8, 0, 256) : 0;
        uint32_t col = mix(C_TICK, grad_at(x), lit * ma / 255);
        for (int w = 0; w < (kind == 2 ? 2 : 1); w++)
            for (int y = RULER_Y - 3; y > RULER_Y - 3 - h; y--) blend_px(x + w, y, col, 255);
        if (kind == 2) {
            char b[8]; snprintf(b, sizeof b, "%d", mm);
            int tw = text_w(&FONT_SMALL, b, 0);
            text_draw(&FONT_SMALL, x - tw / 2, 164, b, C_DIM, pop * 200 >> 10, 0);
        }
    }
    if (ma > 0) {                                 /* заполненная часть шкалы */
        for (int x = RULER_X0; x <= mx; x++) {
            uint32_t c = grad_at(x);
            for (int y = RULER_Y - 1; y <= RULER_Y + 1; y++) blend_px(x, y, c, ma);
            blend_px(x, RULER_Y - 2, c, ma / 5);
            blend_px(x, RULER_Y + 2, c, ma / 5);
        }
    }
}

static void draw_marker(int mx, int ma)
{
    if (ma <= 0) return;
    for (int dx = -8; dx <= 8; dx++) {
        int q = 9 - absi(dx);
        int a = q * q * 60 / 81 * ma / 255;       /* мягкое свечение */
        for (int y = 124; y <= RULER_Y + 2; y++) {
            int fade = y < 134 ? (y - 124) * 255 / 10 : 255;
            blend_px(mx + dx, y, C_ACC, a * fade / 255);
        }
    }
    for (int y = 126; y <= RULER_Y + 2; y++) { blend_px(mx - 1, y, C_INK, ma); blend_px(mx, y, C_INK, ma); }
    disc(mx, 124, 6, C_ACC, ma / 3);
    disc(mx, 124, 4, C_CARD, ma);
    disc(mx, 124, 2, C_INK, ma);
}

static void draw_number(uint32_t now, int ua)
{
    int32_t uage = age_of(now, U.t_unit);
    int ue = ease_out(prog(uage, 0, 320));
    int ga = uage < 320 ? 70 + (185 * ue >> 10) : 255;
    int ygrp = uage < 320 ? ((1024 - ue) * 12 >> 10) : 0;
    ga = ga * ua / 255;
    if (ga <= 0) return;

    int dot_k = -1;
    for (int k = 0; k < NSLOT; k++) if (U.slot[k].ch == '.') dot_k = k;

    const int band0 = BASE_Y - 62, band1 = BASE_Y + 8;
    int x = X_RIGHT;
    for (int k = 0; k < NSLOT; k++) {
        slot_t *sl = &U.slot[k];
        int cw = cell_w(sl->ch);
        if (cw == 0) { if (sl->ch == ' ' && sl->prev == ' ') continue; cw = cell_w(sl->prev); }
        x -= cw;
        bool dec = dot_k > k;
        uint32_t col = U.m.have_value ? (dec ? C_ACC : C_INK) : C_DIM;
        int base_a = ga;
        if (!U.m.have_value) base_a = ga * (110 + tri(now, 1600) * 80 / 255) / 255;

        int age = age_of(now, sl->t0);
        int p = age < 0 ? 0 : ease_out(age * 1024 / ROLL_MS);
        if (sl->ch == sl->prev || age >= ROLL_MS) {
            big_glyph_in_cell(sl->ch, x, cw, BASE_Y + ygrp, col, base_a, band0, band1);
        } else {
            int dir = sl->dir ? sl->dir : 1;
            int yo = -dir * (ROLL_DIST * p >> 10);
            int yn = dir * (ROLL_DIST * (1024 - p) >> 10);
            big_glyph_in_cell(sl->prev, x, cw, BASE_Y + yo + ygrp, col, base_a * (1024 - p) >> 10, band0, band1);
            big_glyph_in_cell(sl->ch, x, cw, BASE_Y + yn + ygrp, col, base_a * p >> 10, band0, band1);
        }
    }
    text_draw(&FONT_MED, X_UNIT, BASE_Y + ygrp, U.m.inch ? "in" : "мм", C_DIM, ga, 0);
}

static void draw_topbar(uint32_t now, int ua, int dt)
{
    int yo = -((255 - ua) * 14 >> 8);
    int step = dt * 255 / 200; if (step < 1) step = 1;
    U.ble_a  = approach(U.ble_a,  U.m.ble ? 255 : 0, step);
    U.auto_a = approach(U.auto_a, U.m.autostream ? 255 : 0, step);

    /* BLE */
    int tw = text_w(&FONT_SMALL, "BLE", 1);
    int w = 22 + tw + 10;
    rrect(8, 6 + yo, w, 20, 10, C_PILL, ua);
    uint32_t dotc = mix(0x5A6384, C_ACC, U.ble_a * 256 / 255);
    int pa = ua;
    if (!U.m.ble && U.m.have_value == false) pa = ua * (120 + tri(now, 1400) * 135 / 255) / 255;  /* поиск: мигает */
    int32_t bage = age_of(now, U.t_ble);
    if (U.m.ble && bage < 3200) {
        int ph = bage % 1000;
        ring(8 + 13, 6 + yo + 10, 3 + ph * 7 / 1000, 1, C_ACC, (1000 - ph) * 150 / 1000 * ua / 255);
    }
    disc(8 + 13, 6 + yo + 10, 3, dotc, pa);
    text_draw(&FONT_SMALL, 8 + 22, 20 + yo, "BLE", mix(C_DIM, C_INK, U.ble_a * 256 / 255), ua, 1);

    /* AUTO */
    if (U.auto_a > 0) {
        int aw = 10 + text_w(&FONT_SMALL, "АВТО", 1) + 10;
        int ax = 8 + w + 6, aa = U.auto_a * ua / 255;
        rrect(ax, 6 + yo, aw, 20, 10, C_ACC, aa * 70 / 255);
        rrect(ax + 1, 7 + yo, aw - 2, 18, 9, C_PILL, aa);
        text_draw(&FONT_SMALL, ax + 10, 20 + yo, "АВТО", C_ACC, aa, 1);
    }

    /* батарея (отрицательное значение: неизвестно, не рисуем) */
    if (U.m.battery_pct < 0) return;
    int pct = clampi(U.m.battery_pct, 0, 100);
    char b[8]; snprintf(b, sizeof b, "%d%%", pct);
    int bw = text_w(&FONT_SMALL, b, 0);
    int tx = 312 - bw;
    text_draw(&FONT_SMALL, tx, 20 + yo, b, pct <= 15 ? C_RED : C_INK, ua, 0);
    int ix = tx - 8 - 24, iy = 10 + yo;
    uint32_t bc = pct > 30 ? C_GREEN : (pct > 15 ? C_AMBER : C_RED);
    int la = ua;
    if (pct <= 15) la = ua * (110 + tri(now, 1200) * 145 / 255) / 255;
    rrect(ix, iy, 24, 12, 4, C_DIM, ua);
    rrect(ix + 1, iy + 1, 22, 10, 3, C_CARD, ua);
    int fw = (18 * pct + 50) / 100;
    if (fw > 0) rrect(ix + 3, iy + 3, fw < 3 ? 3 : fw, 6, 2, bc, la);
    rect(ix + 24, iy + 4, 2, 4, C_DIM, ua);
}

static void draw_toast(uint32_t now)
{
    int32_t age = age_of(now, U.t_toast);
    int total = TOAST_IN + TOAST_HOLD + TOAST_OUT;
    if (age < 0 || age >= total || !U.toast[0]) return;
    int y, al;
    if (age < TOAST_IN) { int e = ease_out(age * 1024 / TOAST_IN); y = 30 - (14 * (1024 - e) >> 10); al = 255 * e >> 10; }
    else if (age < TOAST_IN + TOAST_HOLD) { y = 30; al = 255; }
    else { int e = ease_out((age - TOAST_IN - TOAST_HOLD) * 1024 / TOAST_OUT); y = 30 + (8 * e >> 10); al = 255 - (255 * e >> 10); }
    uint32_t c = U.toast_kind == UI_TOAST_OK ? C_GREEN : (U.toast_kind == UI_TOAST_WARN ? C_AMBER : C_ACC);
    int tw = text_w(&FONT_SMALL, U.toast, 1);
    int w = 26 + tw + 12, x = 160 - w / 2;
    rrect(x - 1, y - 1, w + 2, 22, 11, c, 150 * al / 255);
    rrect(x, y, w, 20, 10, C_CARD, al);
    disc(x + 13, y + 10, 3, c, al);
    text_draw(&FONT_SMALL, x + 22, y + 14, U.toast, C_INK, al, 1);
}

static void draw_ripple(uint32_t now)
{
    int32_t age = age_of(now, U.t_tare);
    if (age < 0 || age >= 900) return;
    for (int n = 0; n < 2; n++) {
        int a2 = age - n * 110;
        if (a2 <= 0) continue;
        int p = ease_out(prog(a2, 0, 760));
        int lin = prog(a2, 0, 760);
        int r = 6 + (200 * p >> 10);
        int fade = ((1024 - lin) * (1024 - lin)) >> 10;
        ring(160, 84, r, 7 - 4 * lin / 1024, n ? C_VIO : C_ACC, (n ? 70 : 120) * fade >> 10);
    }
}

/* заставка: логотип из assets/logo.png один в один. Поверх интерфейса кладётся белый слой,
 * логотип проявляется слева направо (штангенциркуль, стрелка, таблица) и затем гаснет. */
static void draw_boot_logo(int32_t age, int wa)
{
    for (int y = 0; y < UI_H; y++)
        for (int x = 0; x < UI_W; x++) blend_px(x, y, 0xFFFFFF, wa);

    const int x0 = (UI_W - UI_LOGO_W) / 2, y0 = (UI_H - UI_LOGO_H) / 2, edge = 28;
    int front = (ease_out(prog(age, 150, 1200)) * (UI_LOGO_W + edge)) >> 10;
    for (int j = 0; j < UI_LOGO_H; j++) {
        for (int i = 0; i < UI_LOGO_W; i++) {
            int a = clampi((front - i) * 255 / edge, 0, 255) * wa / 255;
            uint16_t v = UI_LOGO[j * UI_LOGO_W + i];
            if (a <= 0 || v == 0xFFFF) continue;
            int r = (v >> 11) & 31, g = (v >> 5) & 63, b = v & 31;
            blend_px(x0 + i, y0 + j, (uint32_t)((((r << 3) | (r >> 2)) << 16) | (((g << 2) | (g >> 4)) << 8) | ((b << 3) | (b >> 2))), a);
        }
    }
}

int ui_render(uint32_t now)
{
    int dt = clampi(age_of(now, U.last_ms), 0, 200);
    U.last_ms = now;

    /* фон: 255 -> 231 нейтрального серого. Уровни подобраны так, что R5, G6, B5 дают равные
     * 8-битные значения (без зеленоватых полос), промежуточное достигается дизерингом Байера. */
    static const uint8_t bayer[16] = { 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 };
    for (int y = 0; y < UI_H; y++) {
        int u = y * 48 / UI_H, l = u >> 4, f = u & 15;
        uint16_t c0 = (uint16_t)(((31 - l) << 11) | ((63 - 2 * l) << 5) | (31 - l));
        uint16_t c1 = (uint16_t)(((30 - l) << 11) | ((61 - 2 * l) << 5) | (30 - l));
        uint16_t *row = &U.fb[y * UI_W];
        for (int x = 0; x < UI_W; x++) row[x] = bayer[(y & 3) * 4 + (x & 3)] < f ? c1 : c0;
    }

    /* плавное движение маркера */
    int32_t delta = U.target16 - U.marker16;
    if (absi(delta) <= 3) U.marker16 = U.target16;
    else {
        int inc = delta * dt * 9 / 1000;
        if (inc == 0) inc = delta > 0 ? 1 : -1;
        if (absi(inc) > absi(delta)) inc = delta;
        U.marker16 += inc;
    }
    int mx = (U.marker16 + 8) >> 4;

    int R = 1024, ua = 255, wa = 0;
    int32_t bage = age_of(now, U.t_boot);
    bool booting = U.boot && bage < BOOT_MS;
    if (booting) {
        R = ease_out(prog(bage, 0, 1000));
        ua = prog(bage, 2250, 500) * 255 >> 10;
        wa = 255 - (prog(bage, 2150, 350) * 255 >> 10);
    } else U.boot = false;

    draw_ripple(now);
    draw_ruler(R, mx, ua);
    draw_marker(mx, ua);
    draw_number(now, ua);
    draw_topbar(now, ua, dt);
    if (booting && wa > 0) draw_boot_logo(bage, wa);
    draw_toast(now);

    /* нужен ли следующий кадр */
    bool fast = booting || U.marker16 != U.target16 ||
                age_of(now, U.t_unit) < 340 || age_of(now, U.t_tare) < 920 ||
                age_of(now, U.t_toast) < TOAST_IN + TOAST_HOLD + TOAST_OUT + 20 ||
                (U.m.ble && age_of(now, U.t_ble) < 3300) ||
                U.ble_a != (U.m.ble ? 255 : 0) || U.auto_a != (U.m.autostream ? 255 : 0);
    for (int k = 0; k < NSLOT && !fast; k++) if (age_of(now, U.slot[k].t0) < ROLL_MS + 20) fast = true;
    if (fast) return 33;
    if (!U.m.have_value || (U.m.battery_pct >= 0 && U.m.battery_pct <= 15)) return 66;
    return 0;
}
