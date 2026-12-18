"""Renders the App Store event cards and the notification banner.

Everything in the picture is ours: the room folders with their real materials,
the stickers that go on them and the app's own star. They are sent to the
image API as reference pictures, so the model arranges our things instead of
inventing its own. Only the scene around them is new.

The key is never read from the chat or written to a file. Either the
environment holds OPENAI_API_KEY, or a network secret for api.openai.com adds
the header on the way out and this script sends none.

    python3 design/appstore/generate_cards.py            # all three
    python3 design/appstore/generate_cards.py newyear    # one of them
"""
import base64
import io
import os
import sys
from pathlib import Path

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
STK = ROOT / "web/public/stickers"
FLD = ROOT / "web/public/admin/folders"
OUT = Path(__file__).resolve().parent / "generated"
REFS = Path(__file__).resolve().parent / "refs"
API = "https://api.openai.com/v1/images/edits"
KEY = os.environ.get("OPENAI_API_KEY")
MODEL = os.environ.get("IMG_MODEL", "gpt-image-2.6-sunburst")
VARIANTS = int(os.environ.get("VARIANTS", 2))

# How the picture is made, not what is in it. This is the reference's look:
# a clean toy-like 3D render, soft even light, nothing floating in the air.
# The bans are the things that made earlier tries read as machine made.
LOOK = (
    "A clean, glossy 3D render in the style of a toy product photograph. "
    "Soft even studio light from the upper left, gentle contact shadows, a "
    "shallow depth of field that softens only the far background, smooth "
    "materials with honest surface texture, saturated but natural colour. "
    "Strictly no particles floating in the air, no sparkles, no glitter, no "
    "lens flare, no bloom, no glow, no haze. Calm and uncluttered. "
    "No text, no letters, no numbers, no logos, no brand names, and no "
    "character other than the star. "
    "Every object is whole inside the picture and nothing is cut by an edge. "
    "Framing matters: the picture is cropped to a wide strip afterwards, so "
    "keep the top fifth and the bottom fifth of the frame as empty background "
    "with nothing in them. The tallest object must end well clear of the top "
    "edge, with a visible band of background above it, and the nearest object "
    "must end well clear of the bottom edge. Pull the camera back rather than "
    "let anything touch an edge."
)

# What each reference picture is, so the model knows which is which.
GUIDE = (
    "Use the attached reference pictures exactly, do not redesign them. "
    "The first is the star character: keep its shape, its eyes and its ribbon. "
    "The next two are folders: keep their shape and their material exactly, "
    "they are rounded rectangular folders with a tab on the top left. "
    "The last picture is a sheet of stickers, each with a white die cut rim: "
    "use these stickers and no others."
)

JOBS = {
    "newyear": dict(
        star="mobile/assets/newyear-star.png",
        folders=["xmas", "giftwrap"],
        stickers="santa tree bauble gingerbread reindeer snowman".split(),
        prompt=(
            "Scene: a soft bank of clean fresh snow. The two folders stand "
            "upright in the snow, side by side and slightly overlapping, each "
            "leaning a little, sunk an inch into the drift so the snow banks "
            "against them. Three or four of the stickers are stuck flat on the "
            "folders' fronts, overlapping their edges a little, and one more "
            "rests in the snow. The star sits in the snow in front of them, "
            "lower and closer to the camera, the largest single object. "
            "Behind everything, a smooth deep winter blue background that "
            "falls softly out of focus. Snow lies on the ground only, nothing "
            "falls through the air. "
            "Arrange all of this in the right two thirds of the picture and "
            "leave the lower left as plain empty snow, so a caption can sit "
            "there later."),
        crop=(16, 9), out="event_newyear_1920x1080.jpg", final=(1920, 1080),
    ),
    "valentines": dict(
        star="mobile/assets/premium-star.png",
        folders=["pinkleo", "gummy"],
        stickers="glassheart leoheart kiss ring cherries".split(),
        prompt=(
            "Scene: a smooth soft pink surface, like a seamless photo studio "
            "sweep, the background rising into a warmer rose that falls out of "
            "focus. The two folders stand upright on the surface, side by "
            "side and slightly overlapping, each leaning a little. Three or "
            "four of the stickers are stuck flat on the folders' fronts, "
            "overlapping their edges a little, and one more lies on the "
            "surface. The clear glass star sits on the surface in front of "
            "them, lower and closer to the camera, the largest single object, "
            "catching a soft highlight through its glass. "
            "Arrange all of this in the right two thirds of the picture and "
            "leave the lower left as plain empty surface, so a caption can sit "
            "there later."),
        crop=(16, 9), out="event_valentines_1920x1080.jpg", final=(1920, 1080),
    ),
    "banner": dict(
        star="mobile/assets/splash-icon.png",
        folders=["knit", "puffer"],
        stickers="gift cake bow bauble".split(),
        prompt=(
            "Scene: a smooth soft blue surface, like a seamless photo studio "
            "sweep, the background falling gently out of focus. The two "
            "folders stand upright on it, side by side and slightly "
            "overlapping, each leaning a little. Three of the stickers are "
            "stuck flat on the folders' fronts, overlapping their edges a "
            "little. The star sits on the surface in front of them, lower and "
            "closer to the camera, the largest single object. Centre the whole "
            "group in the picture, with even space on both sides."),
        crop=(1.43, 1), out="news_banner_1430x1000.webp", final=(1430, 1000),
    ),
}


def sticker_sheet(names, path: Path) -> Path:
    """One transparent sheet with the stickers that may be used, so the model
    has them all in a single reference instead of one file each."""
    ims = [Image.open(STK / f"{n}.webp").convert("RGBA") for n in names]
    cell = 420
    for im in ims:
        im.thumbnail((cell - 20, cell - 20), Image.LANCZOS)
    sheet = Image.new("RGBA", (cell * len(ims), cell), (0, 0, 0, 0))
    for i, im in enumerate(ims):
        sheet.paste(im, (i * cell + (cell - im.width) // 2,
                         (cell - im.height) // 2), im)
    path.parent.mkdir(exist_ok=True)
    sheet.save(path)
    return path


def generate(name: str, job: dict):
    REFS.mkdir(exist_ok=True)
    sheet = sticker_sheet(job["stickers"], REFS / f"{name}_stickers.png")
    paths = [ROOT / job["star"]] + \
            [FLD / f"{f}_front.webp" for f in job["folders"]] + [sheet]

    prompt = f"{LOOK} {GUIDE} {job['prompt']}"
    data = {"model": MODEL, "prompt": prompt,
            "size": "1536x1024", "quality": "high", "n": str(VARIANTS)}
    handles = [open(p, "rb") for p in paths]
    try:
        files = [("image[]", (p.name, fh, "image/png"))
                 for p, fh in zip(paths, handles)]
        r = requests.post(API, data=data, files=files, timeout=900,
                          headers={"Authorization": f"Bearer {KEY}"} if KEY else {})
    finally:
        for fh in handles:
            fh.close()
    if r.status_code != 200:
        sys.exit(f"{name}: HTTP {r.status_code} {r.text[:400]}")

    OUT.mkdir(exist_ok=True)
    for i, item in enumerate(r.json()["data"], 1):
        im = Image.open(io.BytesIO(base64.b64decode(item["b64_json"])))
        ratio = job["crop"][0] / job["crop"][1]
        h = min(im.height, round(im.width / ratio))
        w = round(h * ratio)
        im = im.crop(((im.width - w) // 2, (im.height - h) // 2,
                      (im.width - w) // 2 + w, (im.height - h) // 2 + h))
        im = im.resize(job["final"], Image.LANCZOS).convert("RGB")
        path = OUT / f"{i}_{job['out']}"
        extra = {"method": 6} if path.suffix == ".webp" else {"subsampling": 0}
        im.save(path, quality=94, **extra)
        print(path.relative_to(ROOT), im.size)


for n in (sys.argv[1:] or list(JOBS)):
    if n not in JOBS:
        sys.exit(f"unknown: {n}; pick from {', '.join(JOBS)}")
    generate(n, JOBS[n])
