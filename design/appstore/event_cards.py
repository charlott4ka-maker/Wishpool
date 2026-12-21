"""Builds the In-App Event cards from the app's own stickers.

Nothing here is generated: the stickers are the ones the app ships, so the
card looks like the product. Apple draws the event name and description over
the card itself, so the picture carries no text.

    python3 design/appstore/event_cards.py
"""
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
STK = ROOT / "web/public/stickers"
OUT = Path(__file__).resolve().parent

W, H = 1920, 1080
MARGIN = 56  # nothing is allowed to touch the edge, let alone be cut by it


def gradient(top: str, bottom: str, glow: str, gx: float, gy: float) -> Image.Image:
    """A vertical gradient with a soft round light over it. Carries a little
    noise, or the flat areas band once the card is saved as a JPG."""
    rgb = lambda c: np.array([int(c[i: i + 2], 16) for i in (1, 3, 5)], float)
    t, b, g = rgb(top), rgb(bottom), rgb(glow)

    ramp = np.linspace(0, 1, H)[:, None, None] ** 1.15
    img = t + (b - t) * ramp
    img = np.repeat(img, W, axis=1)

    ys, xs = np.mgrid[0:H, 0:W]
    d = np.hypot((xs - gx) / (W * 0.62), (ys - gy) / (H * 0.78))
    light = np.clip(1 - d, 0, 1) ** 1.8
    img += (g - img) * light[..., None] * 0.62

    img += np.random.normal(0, 1.4, img.shape)
    return Image.fromarray(np.clip(img, 0, 255).astype("uint8"), "RGB")


def speckle(img: Image.Image, n: int, colour: tuple, lo: int, hi: int, seed: int):
    """Snow for the New Year card, soft light for the other one. Every dot is
    drawn on one mask and the mask is blurred once, so they come out round and
    soft instead of square."""
    rnd = random.Random(seed)
    mask = Image.new("L", (W, H), 0)
    pen = ImageDraw.Draw(mask)
    for _ in range(n):
        x, y = rnd.randrange(W), rnd.randrange(H)
        r = rnd.uniform(lo, hi)
        pen.ellipse((x - r, y - r, x + r, y + r), fill=rnd.randint(70, 215))
    mask = mask.filter(ImageFilter.GaussianBlur(2.6))
    out = img.convert("RGB").copy()
    out.paste(Image.new("RGB", (W, H), colour), (0, 0), mask)
    return out


def place(card: Image.Image, name: str, height: int, cx: int, cy: int, deg: float):
    s = Image.open(STK / f"{name}.webp").convert("RGBA")
    s = s.resize((round(s.width * height / s.height), height), Image.LANCZOS)
    s = s.rotate(deg, Image.BICUBIC, expand=True)
    x, y = cx - s.width // 2, cy - s.height // 2
    if x < MARGIN or y < MARGIN or x + s.width > W - MARGIN or y + s.height > H - MARGIN:
        raise SystemExit(f"{name} crosses the margin: {x},{y} {s.size}")
    card.alpha_composite(s, (x, y))


def build(path: str, bg: Image.Image, items):
    card = bg.convert("RGBA")
    for it in items:
        place(card, *it)
    card.convert("RGB").save(OUT / path, quality=92, subsampling=0)
    print(path, Image.open(OUT / path).size)


# ---------------------------------------------------------------- New Year
# The burgundy of the Secret Santa banner, the colours she picked herself.
ny = gradient("#6E2233", "#3E1120", "#C4546A", W * 0.5, H * 0.34)
ny = speckle(ny, 220, (255, 255, 255), 2, 7, 11)
build("event_newyear_1920x1080.jpg", ny, [
    ("gift",        420,  474, 388, -14),
    ("tree",        396, 1316, 356,    8),
    ("bow",         286, 1690, 566,   14),
    ("santa",       548,  904, 470,   -6),
    ("bauble",      330,  306, 742,   10),
    ("gingerbread", 352,  686, 804,   14),
    ("snowman",     376, 1114, 800,   -8),
    ("reindeer",    392, 1518, 786,  -10),
])

# -------------------------------------------------------------- Valentine's
# The pink of the couple rooms, deepened so the white sticker rims read.
va = gradient("#7E2450", "#45122C", "#D1588C", W * 0.5, H * 0.36)
va = speckle(va, 90, (255, 214, 232), 5, 14, 23)
build("event_valentines_1920x1080.jpg", va, [
    ("ring",       404,  492, 392, -12),
    ("kiss",       370, 1320, 362,   10),
    ("flower",     300, 1684, 574,    8),
    ("glassheart", 516,  912, 476,   -5),
    ("leoheart",   350,  312, 760,   12),
    ("cherries",   338,  700, 818,  -14),
    ("hibiscus",   346, 1130, 812,   -8),
])
