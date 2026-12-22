# The Premium "Glow" app icon in every app colour (her ask, 2026-12-22): the icon
# follows the accent picked on the Premium page. Each one is glow.png with the
# hue turned from our blue to the accent's (saturation and brightness kept, so
# the light at the bottom and the glass keep their look); the red bow stays red.
#   python3 design/icons/accent_icons.py     (from the repo root)
# writes mobile/assets/icons/glow-<accent>.png and glow-<accent>-fg.png (Android).
import colorsys
import numpy as np
from PIL import Image

ACCENTS = {"violet": "#8B5CF6", "pink": "#FF4D8D", "coral": "#FF7A45", "green": "#2FBF5B", "teal": "#14B8A6"}
BLUE = "#0A82F9"


def hue(h):
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return colorsys.rgb_to_hsv(r, g, b)[0]


def recolour(img, shift):
    a = np.asarray(img.convert("RGB")).astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1)
    d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    s = np.where(mx > 0, d / (mx + 1e-6), 0)
    v = mx
    # the bow: red, saturated; everything else turns
    red = ((h < 0.08) | (h > 0.9)) & (s > 0.18)
    h2 = np.where(red, h, (h + shift) % 1)
    i = np.floor(h2 * 6).astype(int) % 6
    f = h2 * 6 - np.floor(h2 * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    out = np.stack([
        np.choose(i, [v, q, p, p, t, v]),
        np.choose(i, [t, v, v, q, p, p]),
        np.choose(i, [p, p, t, v, v, q]),
    ], -1)
    return Image.fromarray((np.clip(out, 0, 1) * 255).round().astype(np.uint8))


def main():
    base = Image.open("mobile/assets/icons/glow.png")
    fg = Image.open("mobile/assets/icons/glow-fg.png")
    for k, c in ACCENTS.items():
        sh = hue(c) - hue(BLUE)
        recolour(base, sh).save(f"mobile/assets/icons/glow-{k}.png")
        f = recolour(fg, sh).convert("RGBA")
        if fg.mode == "RGBA":
            f.putalpha(fg.getchannel("A"))
        f.save(f"mobile/assets/icons/glow-{k}-fg.png")
        print(k)


if __name__ == "__main__":
    main()
