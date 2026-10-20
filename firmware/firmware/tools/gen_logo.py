#!/usr/bin/env python3
"""assets/logo.png -> main/ui_logo.h (RGB565, белый фон, вписан в экран по высоте).
Запуск: python3 tools/gen_logo.py assets/logo.png > main/ui_logo.h"""
import sys
import numpy as np
from PIL import Image

H_MAX, W_MAX = 164, 316
im = Image.open(sys.argv[1]).convert("RGB")
a = np.asarray(im)
mask = a.min(axis=2) < 235
ys, xs = np.where(mask)
pad = 6
box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad, im.width - 1), min(ys.max() + pad, im.height - 1))
im = im.crop(box)
k = min(H_MAX / im.height, W_MAX / im.width)
im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
a = np.asarray(im).astype(np.int32)
a[a.min(axis=2) >= 244] = 255            # убрать «почти белый» фон jpeg
r, g, b = a[..., 0], a[..., 1], a[..., 2]
v = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
h, w = v.shape
print("/* Сгенерировано tools/gen_logo.py из assets/logo.png. Не править вручную. */")
print("#pragma once\n#include <stdint.h>")
print(f"#define UI_LOGO_W {w}\n#define UI_LOGO_H {h}")
print("static const uint16_t UI_LOGO[UI_LOGO_W * UI_LOGO_H] = {")
flat = v.flatten()
for i in range(0, len(flat), 16):
    print(",".join(f"0x{x:04X}" for x in flat[i:i + 16]) + ",")
print("};")
sys.stderr.write(f"logo {w}x{h}, {w*h*2} bytes\n")
