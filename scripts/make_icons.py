#!/usr/bin/env python3
"""Generate OriCal PWA icons (PNG) with no external dependencies.

Strava-like icon: orange rounded square with a minimal white compass needle
(north half solid white, south half softer white, orange centre dot).
"""

import math
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "icons")
os.makedirs(OUT, exist_ok=True)

ORANGE = (252, 76, 2)
WHITE = (255, 255, 255)


def rounded_rect_inside(u, v, radius):
    """u, v in [-0.5, 0.5]. True if the point is inside the rounded square."""
    if radius <= 0:
        return True
    qx = abs(u) - (0.5 - radius)
    qy = abs(v) - (0.5 - radius)
    if qx <= 0 or qy <= 0:
        return True
    return qx * qx + qy * qy <= radius * radius


def blend(dst, src):
    """Premultiplied 'over' blend: dst and src are (r, g, b, a) with 0..1 values, a premultiplied."""
    sr, sg, sb, sa = src
    dr, dg, db, da = dst
    out_a = sa + da * (1 - sa)
    if out_a <= 0:
        return (0.0, 0.0, 0.0, 0.0)
    r = sr + dr * (1 - sa)
    g = sg + dg * (1 - sa)
    b = sb + db * (1 - sa)
    return (r, g, b, out_a)


def sample(x, y, size, radius, scale):
    """Return premultiplied RGBA (0..1) at pixel (x, y)."""
    # normalized coords centred on the icon: u right, v down
    u = (x + 0.5) / size - 0.5
    v = (y + 0.5) / size - 0.5

    if not rounded_rect_inside(u, v, radius):
        return (0.0, 0.0, 0.0, 0.0)

    # orange background
    col = (ORANGE[0] / 255.0, ORANGE[1] / 255.0, ORANGE[2] / 255.0, 1.0)

    # Compass needle in normalized units, scaled around the centre.
    nu = u / scale
    nv = v / scale
    rx = 0.105
    ry = 0.285
    in_needle = (abs(nu) / rx) + (abs(nv) / ry) <= 1.0
    if in_needle:
        # north half solid white, south half softer white
        alpha = 1.0 if nv <= 0 else 0.62
        col = blend(col, (alpha, alpha, alpha, alpha))

    # centre dot in orange
    if nu * nu + nv * nv <= 0.034 * 0.034:
        col = (ORANGE[0] / 255.0, ORANGE[1] / 255.0, ORANGE[2] / 255.0, 1.0)

    return col


def make_png(size, path, radius=0.225, scale=1.0, supersample=3):
    """Render the compass icon at size x size with anti-aliasing."""
    ss = supersample
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            r = g = b = a = 0.0
            for sy in range(ss):
                for sx in range(ss):
                    px = x + (sx + 0.5) / ss
                    py = y + (sy + 0.5) / ss
                    cr, cg, cb, ca = sample(px, py, size, radius, scale)
                    r += cr
                    g += cg
                    b += cb
                    a += ca
            n = ss * ss
            a /= n
            if a <= 0.0001:
                row.extend((0, 0, 0, 0))
            else:
                # un-premultiply
                row.extend(
                    (
                        max(0, min(255, round(r / n / a * 255))),
                        max(0, min(255, round(g / n / a * 255))),
                        max(0, min(255, round(b / n / a * 255))),
                        max(0, min(255, round(a * 255))),
                    )
                )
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
    # Standard app icons: orange rounded square.
    make_png(192, os.path.join(OUT, "icon-192.png"), radius=0.225, scale=1.0, supersample=4)
    make_png(512, os.path.join(OUT, "icon-512.png"), radius=0.225, scale=1.0, supersample=3)
    # Maskable: full-bleed orange, smaller needle inside the safe zone.
    make_png(512, os.path.join(OUT, "icon-maskable-512.png"), radius=0.0, scale=0.72, supersample=3)
    # Apple touch icon: full-bleed square (iOS applies its own mask).
    make_png(180, os.path.join(OUT, "apple-touch-icon.png"), radius=0.0, scale=0.86, supersample=4)
