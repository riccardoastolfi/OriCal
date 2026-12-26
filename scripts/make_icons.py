#!/usr/bin/env python3
"""Generate pixel-art PWA icons (PNG) with no external dependencies."""

import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "icons")
os.makedirs(OUT, exist_ok=True)

SKY = (92, 148, 252, 255)
SKY2 = (124, 172, 255, 255)
WHITE = (255, 255, 255, 255)
GREEN = (60, 179, 60, 255)
GREEN_LT = (110, 212, 110, 255)
GREEN_DK = (31, 122, 42, 255)
BROWN = (27, 14, 5, 255)
RED = (229, 37, 33, 255)
RED_DK = (163, 19, 15, 255)
GOLD = (248, 184, 0, 255)
GOLD_LT = (255, 224, 102, 255)
GOLD_DK = (200, 120, 0, 255)

# Tiny pixel art: a Mario-style "? block" floating over green hills.
# 16x16 grid of palette keys.
ART = [
    "SSSSSSSSSSSSSSSS",
    "SSWWWSSSSSSSSSSS",
    "SWWWWWWWSSSSSSSS",
    "SSWWWSSkYYkYYkSS",
    "SSSSSSkYLLYYLLkS",
    "SSSSSSkYYYYgyYkS",
    "SSSSSSkYYgYYgYkS",
    "SSSSSSkYYYgYYYkS",
    "SSSSSSkYYYgYYYkS",
    "SSSSSSkYYgYYYYkS",
    "SSSSGGkYgYYYYYkS",
    "SSSGGGGkYYYYYkSS",
    "SSGGGGkYYgYYkGGS",
    "SGGGGGGkYkkkGGGS",
    "GGGGGGGGGGGGGGGG",
    "GgGGGGgGGGGgGGgG",
]

PAL = {
    "S": SKY,
    "W": WHITE,
    "G": GREEN,
    "g": GREEN_DK,
    "k": BROWN,
    "Y": GOLD,
    "L": GOLD_LT,
    "y": GOLD_DK,
}


def px(x, y):
    """Return RGBA for the 16x16 pixel-art icon."""
    if 0 <= x < 16 and 0 <= y < 16:
        return PAL[ART[y][x]]
    return SKY if (x + y) % 2 == 0 else SKY2


def make_png(size, path, pad=0):
    """Render the 16x16 art scaled to size, with optional transparent padding."""
    inner = size - 2 * pad
    scale = inner / 16.0
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            if pad and (x < pad or y < pad or x >= size - pad or y >= size - pad):
                row.extend((0, 0, 0, 0))
                continue
            gx = int((x - pad) / scale)
            gy = int((y - pad) / scale)
            row.extend(px(gx, gy))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)
    print("wrote", path, size)


if __name__ == "__main__":
    make_png(192, os.path.join(OUT, "icon-192.png"))
    make_png(512, os.path.join(OUT, "icon-512.png"))
    make_png(512, os.path.join(OUT, "icon-maskable-512.png"), pad=64)
    make_png(180, os.path.join(OUT, "apple-touch-icon.png"))
