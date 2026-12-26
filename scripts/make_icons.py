#!/usr/bin/env python3
"""Generate pixel-art PWA icons (PNG) with no external dependencies."""

import math
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "icons")
os.makedirs(OUT, exist_ok=True)

BG = (13, 18, 48, 255)
BG2 = (23, 30, 72, 255)
NEON = (57, 255, 20, 255)
ORANGE = (255, 107, 26, 255)
CYAN = (0, 229, 255, 255)
WHITE = (255, 255, 255, 255)
DARK = (8, 12, 32, 255)


def px(x, y):
    """Return RGBA for a 32x32 pixel-art compass icon."""
    if x <= 0 or y <= 0 or x >= 31 or y >= 31:
        return NEON if (1 <= x <= 30 and 1 <= y <= 30) else DARK
    dx, dy = x - 15.5, y - 15.5
    dist = math.hypot(dx, dy)
    # outer ring
    if 10.2 <= dist <= 12.2:
        return NEON
    # cardinal ticks
    if dist <= 9.5 and (abs(dx) < 0.8 or abs(dy) < 0.8) and dist >= 6.2:
        return CYAN
    # needle: NE half orange, SW half white
    if dist <= 9.5:
        if abs(dx - dy * -1) <= 0.9 and dx < 0 and dy > 0:
            return WHITE
        if abs(dx - (-dy)) <= 0.9 or abs(dx + dy) <= 0.9:
            if dx * dy < 0:
                return ORANGE
            if dx * dy > 0:
                return CYAN if dist < 3 else (120, 160, 200, 255)
    if dist <= 1.6:
        return WHITE
    return BG if (x + y) % 2 == 0 else BG2


def make_png(size, path, pad=0):
    """Render the 32x32 art scaled to size, with optional transparent padding."""
    inner = size - 2 * pad
    scale = inner / 32.0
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
