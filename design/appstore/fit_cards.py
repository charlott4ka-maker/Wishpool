"""Fit the generated event art to Apple's card layout.

App Store draws the badge, the event name and the short description over the lower
part of the card, so everything that matters has to sit above that. The renders put
the scene in the middle of the frame, so each one is moved up and the ground under it
is grown back, which keeps the folders and the star whole and untouched.

    python3 design/appstore/fit_cards.py

Reads generated/1_event_*.jpg, writes event_*_card_1920x1080.jpg next to them.
"""
from PIL import Image, ImageDraw, ImageFilter
import pathlib

HERE = pathlib.Path(__file__).parent
GEN = HERE / "generated"

LIFT = 200          # how far up the scene goes, in pixels of the 1080 tall card
SHADE = (24, 30, 58)


def grow_ground(band, n):
    """Grow a band of empty ground to n px tall, mirroring it back and forth so the
    texture stays real and no edge repeats."""
    w, bh = band.size
    out = Image.new("RGB", (w, n))
    y, flip = 0, True
    while y < n:
        out.paste(band.transpose(Image.FLIP_TOP_BOTTOM) if flip else band, (0, y))
        y += bh
        flip = not flip
    return out


def lift(im, n, clean_from):
    """Move the scene up by n px. clean_from is the first row of the moved scene that
    holds nothing but ground; the strip below the scene is grown from there."""
    w, h = im.size
    body = im.crop((0, n, w, h))
    cut = h - n
    pad = grow_ground(body.crop((0, clean_from, w, cut)), n).filter(ImageFilter.GaussianBlur(2.5))

    shade = Image.new("L", (1, n))
    for y in range(n):
        shade.putpixel((0, y), int(45 * (y / n) ** 1.2))      # the ground falls away
    pad = Image.composite(Image.new("RGB", (w, n), SHADE), pad, shade.resize((w, n)))

    out = Image.new("RGB", (w, h))
    out.paste(body, (0, 0))
    out.paste(pad, (0, cut))
    joint = (0, cut - 34, w, cut + 34)
    mask = Image.new("L", (w, 68))
    ImageDraw.Draw(mask).rectangle([0, 0, w, 68], fill=190)
    out.paste(Image.composite(out.crop(joint).filter(ImageFilter.GaussianBlur(2.4)),
                              out.crop(joint), mask), (0, cut - 34))
    return out


def drop_kiss(im):
    """Take the kiss sticker off the Valentine's floor: it lies half outside the bottom
    left corner, and lifting the scene would drag that cut edge into the middle."""
    box = (0, 896, 500, 1080)
    floor = im.crop((700, 896, 1200, 1080)).transpose(Image.FLIP_LEFT_RIGHT)
    mask = Image.new("L", (500, 184), 255)
    d = ImageDraw.Draw(mask)
    d.ellipse([347, -106, 680, 81], fill=0)      # keep the hibiscus lying beside it
    d.rectangle([0, 0, 500, 6], fill=0)
    im.paste(Image.composite(floor, im.crop(box), mask.filter(ImageFilter.GaussianBlur(10))), box)
    seam = (470, 960, 560, 1080)
    im.paste(im.crop(seam).filter(ImageFilter.GaussianBlur(12)), seam)
    return im


def save(im, name):
    path = HERE / name
    im.save(path, quality=95, subsampling=0)
    print(path.name, im.size)


ny = Image.open(GEN / "1_event_newyear_1920x1080.jpg").convert("RGB")
save(lift(ny, LIFT, 800), "event_newyear_card_1920x1080.jpg")

val = drop_kiss(Image.open(GEN / "1_event_valentines_1920x1080.jpg").convert("RGB"))
save(lift(val, LIFT, 830), "event_valentines_card_1920x1080.jpg")
