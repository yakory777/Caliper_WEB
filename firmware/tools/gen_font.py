#!/usr/bin/env python3
"""Генератор масок шрифтов для экрана (main/ui_font.h).

Рендерит символы шрифта Inter (лицензия SIL OFL 1.1) в 8-битные маски прозрачности.
Запуск:  python3 tools/gen_font.py > main/ui_font.h
Нужны: Pillow и шрифты Inter (пути ниже можно поправить).
"""
import sys
from PIL import Image, ImageDraw, ImageFont

D = "/usr/share/fonts/opentype/inter/"
GAMMA = 1.0   # тёмный текст на светлом фоне, без доп. утолщения

ASCII = list(range(32, 127))
CYR = list(range(0x410, 0x450)) + [0x401, 0x451]
ARROW = [0x2192]
# имя, файл, размер, растяжение по ширине, кодовые точки (юникод)
FONTS = [
    ("BIG",   "InterDisplay-Regular.otf", 76, 0.88, [ord(c) for c in "-.0123456789"]),
    ("MED",   "Inter-Medium.otf",         20, 1.00, ASCII + CYR + ARROW),
    ("SMALL", "Inter-SemiBold.otf",       12, 1.00, ASCII + CYR + ARROW),
]


def build(name, fname, size, sx, codes):
    font = ImageFont.truetype(D + fname, size)
    glyphs, data = [], bytearray()
    ascent = descent = 0
    for code in codes:
        ch = chr(code)
        adv = font.getlength(ch)
        bbox = font.getbbox(ch, anchor="ls")
        w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
        if w <= 0 or h <= 0:
            glyphs.append((len(data), 0, 0, 0, 0, round(adv * sx)))
            continue
        img = Image.new("L", (w, h), 0)
        ImageDraw.Draw(img).text((-bbox[0], -bbox[1]), ch, font=font, fill=255, anchor="ls")
        xo = bbox[0]
        if sx != 1.0:
            nw = max(1, round(w * sx))
            img = img.resize((nw, h), Image.LANCZOS)
            xo = round(xo * sx)
            w = nw
        px = img.tobytes()
        glyphs.append((len(data), w, h, xo, bbox[1], round(adv * sx)))
        data += bytes(min(255, round(255 * (p / 255) ** GAMMA)) for p in px)
        ascent = max(ascent, -bbox[1])
        descent = max(descent, bbox[3])
    return glyphs, data, ascent, descent


out = []
out.append("/* Сгенерировано tools/gen_font.py из шрифта Inter (SIL OFL 1.1). Не править вручную. */")
out.append("#pragma once\n#include <stdint.h>\n")
out.append("typedef struct { uint32_t off; uint8_t w, h; int8_t xo; int8_t yo; uint8_t adv; } ui_glyph_t;")
out.append("typedef struct { const uint16_t *cp; uint16_t n; uint8_t ascent, descent; const ui_glyph_t *g; const uint8_t *data; } ui_font_t; /* cp отсортирован */\n")
total = 0
for name, fname, size, sx, codes in FONTS:
    codes = sorted(set(codes))
    glyphs, data, asc, desc = build(name, fname, size, sx, codes)
    total += len(data)
    out.append(f"static const uint8_t FONT_{name}_DATA[] = {{")
    line = []
    for i, b in enumerate(data):
        line.append(str(b))
        if len(line) == 32:
            out.append(",".join(line) + ","); line = []
    if line: out.append(",".join(line) + ",")
    out.append("};")
    out.append(f"static const ui_glyph_t FONT_{name}_GLYPHS[] = {{")
    for off, w, h, xo, yo, adv in glyphs:
        out.append(f"  {{{off},{w},{h},{xo},{yo},{adv}}},")
    out.append("};")
    out.append(f"static const uint16_t FONT_{name}_CP[] = {{ " + ",".join(map(str, codes)) + " };")
    out.append(f"static const ui_font_t FONT_{name} = {{ FONT_{name}_CP, {len(codes)}, {asc}, {desc}, FONT_{name}_GLYPHS, FONT_{name}_DATA }};\n")
sys.stdout.write("\n".join(out) + "\n")
sys.stderr.write(f"masks total: {total} bytes\n")
