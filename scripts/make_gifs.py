#!/usr/bin/env python3
"""Generate the small animated GIFs used in the OriCal profile (pure stdlib).

Outputs in public/gifs/: compass.gif, flame.gif, medal.gif, confetti.gif
Run: python3 scripts/make_gifs.py
"""
import math
import os
import struct

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "gifs")

# Fixed palette (index 0 is transparent).
PALETTE = [
    (255, 0, 255),   # 0 transparent
    (255, 255, 255), # 1 white
    (252, 76, 2),    # 2 orange
    (214, 62, 0),    # 3 dark orange
    (255, 154, 92),  # 4 light orange
    (255, 243, 232), # 5 cream
    (255, 210, 63),  # 6 yellow
    (247, 181, 0),   # 7 deep yellow
    (201, 151, 0),   # 8 gold
    (255, 233, 168), # 9 pale yellow
    (229, 72, 77),   # 10 red
    (59, 130, 246),  # 11 blue
    (34, 197, 94),   # 12 green
    (236, 72, 153),  # 13 pink
    (139, 92, 246),  # 14 purple
    (6, 182, 212),   # 15 cyan
    (125, 211, 252), # 16 sky
    (31, 41, 55),    # 17 dark
    (229, 231, 235), # 18 soft gray
    (156, 163, 175), # 19 gray
    (15, 23, 42),    # 20 navy
]
PALETTE += [(0, 0, 0)] * (256 - len(PALETTE))

ORANGE, DARKORANGE, LIGHTORANGE = 2, 3, 4
WHITE, CREAM, YELLOW, DEEPYELLOW, GOLD, PALEYELLOW = 1, 5, 6, 7, 8, 9
RED, BLUE, GREEN, PINK, PURPLE, CYAN, SKY = 10, 11, 12, 13, 14, 15, 16


def lzw_encode(pixels, min_code_size=8):
    clear = 1 << min_code_size
    eoi = clear + 1
    code_size = min_code_size + 1
    next_code = eoi + 1
    table = {}
    out = bytearray()
    bit_buf = 0
    bit_count = 0

    def emit(code):
        nonlocal bit_buf, bit_count
        bit_buf |= code << bit_count
        bit_count += code_size
        while bit_count >= 8:
            out.append(bit_buf & 0xFF)
            bit_buf >>= 8
            bit_count -= 8

    emit(clear)
    prefix = None
    for k in pixels:
        if prefix is None:
            prefix = k
            continue
        key = (prefix, k)
        found = table.get(key)
        if found is not None:
            prefix = found
            continue
        emit(prefix)
        if next_code < 4096:
            table[key] = next_code
            next_code += 1
            if next_code > (1 << code_size) and code_size < 12:
                code_size += 1
        else:
            emit(clear)
            table.clear()
            next_code = eoi + 1
            code_size = min_code_size + 1
        prefix = k
    if prefix is not None:
        emit(prefix)
    emit(eoi)
    if bit_count > 0:
        out.append(bit_buf & 0xFF)
    return bytes(out)


def write_gif(name, frames, width, height, delay_cs=8):
    out = bytearray(b"GIF89a")
    out += struct.pack("<HHBBB", width, height, 0xF7, 0, 0)
    for r, g, b in PALETTE:
        out += bytes((r, g, b))
    # Loop forever.
    out += b"\x21\xFF\x0BNETSCAPE2.0\x03\x01" + struct.pack("<H", 0) + b"\x00"
    for pixels in frames:
        # Graphic control: disposal = restore to background, transparent index 0.
        out += b"\x21\xF9\x04" + bytes(((2 << 2) | 1,)) + struct.pack("<H", delay_cs) + bytes((0,)) + b"\x00"
        # Image descriptor + LZW data in sub-blocks.
        out += b"\x2C" + struct.pack("<HHHHB", 0, 0, width, height, 0)
        out += bytes((8,))
        data = lzw_encode(pixels, 8)
        i = 0
        while i < len(data):
            chunk = data[i:i + 255]
            out += bytes((len(chunk),)) + chunk
            i += 255
        out += b"\x00"
    out += b"\x3B"
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name)
    with open(path, "wb") as f:
        f.write(out)
    print(f"{name}: {width}x{height}, {len(frames)} frames, {len(out)} bytes")


class Canvas:
    def __init__(self, w, h):
        self.w = w
        self.h = h
        self.px = [0] * (w * h)

    def put(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[y * self.w + x] = c

    def disc(self, cx, cy, r, c):
        rr = r * r
        for y in range(int(cy - r), int(cy + r) + 1):
            for x in range(int(cx - r), int(cx + r) + 1):
                if (x - cx) ** 2 + (y - cy) ** 2 <= rr:
                    self.put(x, y, c)

    def ring(self, cx, cy, r_out, r_in, c):
        ro2 = r_out * r_out
        ri2 = r_in * r_in
        for y in range(int(cy - r_out), int(cy + r_out) + 1):
            for x in range(int(cx - r_out), int(cx + r_out) + 1):
                d = (x - cx) ** 2 + (y - cy) ** 2
                if ri2 <= d <= ro2:
                    self.put(x, y, c)

    def round_rect(self, x0, y0, x1, y1, r, c):
        for y in range(int(y0), int(y1) + 1):
            for x in range(int(x0), int(x1) + 1):
                dx = max(x0 + r - x, 0, x - (x1 - r))
                dy = max(y0 + r - y, 0, y - (y1 - r))
                if dx * dx + dy * dy <= r * r:
                    self.put(x, y, c)

    def polygon(self, pts, c):
        if not pts:
            return
        ys = [p[1] for p in pts]
        xs = [p[0] for p in pts]
        for y in range(int(min(ys)), int(max(ys)) + 1):
            for x in range(int(min(xs)), int(max(xs)) + 1):
                inside = False
                n = len(pts)
                j = n - 1
                px_, py_ = x + 0.5, y + 0.5
                ok = False
                for i in range(n):
                    xi, yi = pts[i]
                    xj, yj = pts[j]
                    if (yi > py_) != (yj > py_):
                        xint = xi + (py_ - yi) * (xj - xi) / (yj - yi)
                        if px_ < xint:
                            inside = not inside
                    j = i
                if inside:
                    self.put(x, y, c)

    def pixels(self):
        return self.px


def make_compass():
    size = 64
    frames = []
    steps = 24
    for f in range(steps):
        c = Canvas(size, size)
        c.round_rect(2, 2, 61, 61, 12, ORANGE)
        # Subtle ring
        c.ring(32, 32, 27, 25.5, DARKORANGE)
        a = 2 * math.pi * f / steps
        # Needle: north half white, south half light orange.
        dx, dy = math.sin(a), -math.cos(a)
        px, py = -dy, dx  # perpendicular
        half_w = 4.2
        tipn = (32 + dx * 21, 32 + dy * 21)
        tips = (32 - dx * 21, 32 - dy * 21)
        left = (32 + px * half_w, 32 + py * half_w)
        right = (32 - px * half_w, 32 - py * half_w)
        c.polygon([tipn, left, right], WHITE)
        c.polygon([tips, left, right], CREAM)
        c.disc(32, 32, 3.4, DARKORANGE)
        c.disc(32, 32, 2.2, WHITE)
        frames.append(c.pixels())
    write_gif("compass.gif", frames, size, size, delay_cs=6)


def make_flame():
    w = h = 48
    frames = []
    steps = 12
    for f in range(steps):
        c = Canvas(w, h)
        phase = 2 * math.pi * f / steps
        sway = math.sin(phase) * 2.6
        stretch = 1 + math.sin(phase * 2) * 0.05
        top = 4.0 - math.sin(phase) * 1.2
        bottom = 44.0
        maxw = 12.5 + math.sin(phase * 2 + 0.6) * 0.9
        layers = [(1.0, ORANGE), (0.68, YELLOW), (0.38, CREAM)]
        for y in range(int(top), int(bottom) + 1):
            u = (y - top) / ((bottom - top) * stretch)
            if u <= 0 or u >= 1:
                continue
            shape = (u ** 0.55) * ((1 - u) ** 0.42)
            # normalise shape peak (numeric max around 0.58)
            shape = shape / 0.58
            cx = 24 + sway * (1 - u) + math.sin(phase + u * 3.2) * 1.2 * (1 - u)
            for scale, col in layers:
                hw = maxw * shape * scale
                cy = 24 + sway * (1 - u)
                x0 = int(round(cx - hw))
                x1 = int(round(cx + hw))
                for x in range(x0, x1 + 1):
                    if abs(x - cx) <= hw:
                        c.put(x, y, col)
        # Small ember above the tip
        ey = int(top - 3 - (f % 3))
        ex = int(24 + sway * 0.6)
        c.disc(ex, ey, 1.4, YELLOW)
        frames.append(c.pixels())
    write_gif("flame.gif", frames, w, h, delay_cs=8)


def star_points(cx, cy, r_out, r_in, n=5, rot=-math.pi / 2):
    pts = []
    for i in range(n * 2):
        r = r_out if i % 2 == 0 else r_in
        a = rot + i * math.pi / n
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def make_medal():
    size = 64
    frames = []
    steps = 16
    for f in range(steps):
        c = Canvas(size, size)
        bounce = math.sin(2 * math.pi * f / steps) * 1.5
        cy = 38 + bounce
        # Ribbon
        c.polygon([(22, 1), (30, 1), (32, 22), (25, 22)], RED)
        c.polygon([(42, 1), (34, 1), (32, 22), (39, 22)], BLUE)
        # Medal body
        c.disc(32, cy, 18, GOLD)
        c.disc(32, cy, 15.5, YELLOW)
        c.ring(32, cy, 17.5, 15.5, DEEPYELLOW)
        # Star
        c.polygon(star_points(32, cy, 8, 3.6), WHITE)
        # Shine sweep across the medal
        sweep = -22 + (f / steps) * 44
        for y in range(int(cy - 17), int(cy + 17) + 1):
            for x in range(14, 51):
                if (x - 32) ** 2 + (y - cy) ** 2 <= 17 * 17:
                    if abs((x - 32) + (y - cy) - sweep) < 2.2:
                        c.put(x, y, PALEYELLOW)
        frames.append(c.pixels())
    write_gif("medal.gif", frames, size, size, delay_cs=8)


def make_confetti():
    w, h = 160, 100
    frames = []
    steps = 18
    colors = [ORANGE, YELLOW, GREEN, BLUE, PINK, PURPLE, CYAN, SKY, RED, DEEPYELLOW]
    # Deterministic pseudo-random pieces
    pieces = []
    seed = 1234567
    for i in range(30):
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        x0 = (seed >> 8) % w
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        y0 = (seed >> 8) % h
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        speed = 0.6 + ((seed >> 8) % 100) / 100.0 * 0.9
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        phase = ((seed >> 8) % 628) / 100.0
        color = colors[i % len(colors)]
        shape = "rect" if i % 4 != 0 else "disc"
        pieces.append({"x0": x0, "y0": y0, "speed": speed, "phase": phase, "color": color, "shape": shape})

    for f in range(steps):
        c = Canvas(w, h)
        t = f / steps
        for p in pieces:
            y = (p["y0"] + t * h * p["speed"]) % (h + 8) - 4
            x = (p["x0"] + math.sin(p["phase"] + t * 2 * math.pi * 1.5) * 5) % w
            ang = p["phase"] + t * 2 * math.pi
            if p["shape"] == "disc":
                c.disc(x, y, 2.4, p["color"])
            else:
                ca, sa = math.cos(ang), math.sin(ang)
                hw = max(0.7, abs(ca) * 3.2)
                hh = 1.9
                pts = [
                    (x - hw * ca + hh * sa, y - hw * ca * 0 - hh * ca + 0),
                    (x + hw, y - hh),
                    (x - hw, y + hh),
                    (x + hw, y + hh),
                ]
                # Proper rotated rectangle corners
                corners = []
                for ox, oy in ((-3.2, -1.8), (3.2, -1.8), (3.2, 1.8), (-3.2, 1.8)):
                    # squeeze horizontally while spinning
                    rx = ox * abs(ca) if abs(ca) > 0.25 else ox * 0.25
                    ry = oy
                    corners.append((x + rx - ry * sa * 0.35, y + ry * abs(sa) + ry * 0.1))
                c.polygon(corners, p["color"])
        frames.append(c.pixels())
    write_gif("confetti.gif", frames, w, h, delay_cs=6)


if __name__ == "__main__":
    make_compass()
    make_flame()
    make_medal()
    make_confetti()
