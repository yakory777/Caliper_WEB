#!/usr/bin/env python3
"""frames.raw (RGB565, 320x172) -> GIF. Использование: make_gifs.py in.raw out.gif [scale] [ms]"""
import sys
import numpy as np
from PIL import Image

W, H = 320, 172
src, dst = sys.argv[1], sys.argv[2]
scale = int(sys.argv[3]) if len(sys.argv) > 3 else 2
ms = int(sys.argv[4]) if len(sys.argv) > 4 else 40
a = np.fromfile(src, dtype="<u2").reshape(-1, H, W)


def rgb(f):
    r = (f >> 11) & 31; g = (f >> 5) & 63; b = f & 31
    return np.stack([(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)], -1).astype(np.uint8)


frames = [Image.fromarray(rgb(f)).resize((W * scale, H * scale), Image.NEAREST) for f in a]
# одна палитра на все кадры, без дизеринга: меньше мерцания и размер
mont = Image.new("RGB", (W * scale, H * scale * 8))
for i, k in enumerate(np.linspace(0, len(frames) - 1, 8).astype(int)):
    mont.paste(frames[k], (0, i * H * scale))
pal = mont.quantize(256, method=Image.MEDIANCUT, dither=Image.NONE)
q = [f.quantize(palette=pal, dither=Image.NONE) for f in frames]
q[0].save(dst, save_all=True, append_images=q[1:], duration=ms, loop=0, optimize=False, disposal=1)
print(dst, len(q), "frames")
