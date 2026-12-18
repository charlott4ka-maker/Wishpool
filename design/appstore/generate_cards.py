"""Renders the App Store event cards and the notification banner with the
OpenAI image API, using the app's own star as the reference, so the character
is ours and not an invented one.

The key is never read from the chat or from the repository. Either the
environment holds OPENAI_API_KEY, or a network secret for api.openai.com adds
the header on the way out and this script sends none.

    python3 design/appstore/generate_cards.py            # everything
    python3 design/appstore/generate_cards.py newyear    # one of them
"""
import base64
import os
import sys
from pathlib import Path

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "generated"
API = "https://api.openai.com/v1/images/edits"
KEY = os.environ.get("OPENAI_API_KEY")
VARIANTS = int(os.environ.get("VARIANTS", 2))

# The look of her reference: a glossy 3D render on sunlit water, every object
# half submerged, hard caustics on the floor below. No licensed character and
# no branded object goes in, that rule holds for anything on the store page.
# The reference look, written down so it does not drift: water fills the whole
# frame, even daylight, a handful of plain objects, nothing in the air. The
# things that made earlier tries look machine made are listed as plain bans.
SCENE = (
    "A clean 3D render, the style of a simple toy product photo. "
    "Water fills the entire frame from edge to edge: a swimming pool seen from "
    "slightly above, square pale blue tiles on the floor visible through clear "
    "water, soft sunlight caustics drifting across them. "
    "No horizon, no sky, no shoreline, no background scenery of any kind. "
    "The hero is the white rounded star character from the attached reference "
    "image: keep its exact shape, its two glossy royal blue almond eyes and its "
    "red satin ribbon sash with a bow, and add nothing to it, no hat, no "
    "garland, no ornament. A few simple objects float on the surface with it, "
    "each sitting in its own calm ring of ripples. "
    "Even bright daylight, matte and semi gloss plastic, clean saturated "
    "colours, gentle shallow depth of field. "
    "Strictly no particles in the air, no snowflakes, no sparkles, no glitter, "
    "no glowing lights, no lens flare, no bloom, no haze, no water droplets "
    "beaded on anything. Keep it calm and uncluttered, with plenty of empty "
    "water. No text, no letters, no numbers, no logos, no brand names, and no "
    "character other than the star. "
    "Every object is whole inside the picture, nothing is cut by an edge, and "
    "since the picture is cropped to a wide strip afterwards, nothing important "
    "sits near the top or the bottom."
)

JOBS = {
    "newyear": dict(
        star="mobile/assets/splash-icon.png",
        prompt=SCENE + (
            " Composition: the star floats low and to the right, about a third "
            "of the frame tall. Three objects trail away from it on a diagonal "
            "towards the upper left, each smaller than the last: a pale blue "
            "gift box tied with red ribbon, a red glass bauble, a small gold "
            "star ornament. The lower left of the frame is open water with "
            "nothing in it. The water is a cool deep blue."),
        crop=(16, 9), out="event_newyear_1920x1080.jpg", final=(1920, 1080),
    ),
    "valentines": dict(
        star="mobile/assets/splash-icon.png",
        prompt=SCENE + (
            " Composition: the star floats high and slightly right of centre, "
            "about a third of the frame tall. Below and to its right, spread "
            "apart and not in a line, float a glossy pink glass heart, a gold "
            "ring with a clear stone, and two dark cherries on a stem. The "
            "lower left of the frame is open water with nothing in it. The "
            "water is a warm rose pink and the tiles under it are pale pink."),
        crop=(16, 9), out="event_valentines_1920x1080.jpg", final=(1920, 1080),
    ),
    "banner": dict(
        star="mobile/assets/splash-icon.png",
        prompt=SCENE + (
            " Composition: the star floats in the middle of the frame, about "
            "two fifths of the frame tall, seen a little more from above. Four "
            "objects float loosely around it at different distances: a pale "
            "blue gift box tied with red ribbon, a small round birthday cake "
            "with three lit candles, and two small glossy golden stars. The "
            "water is the bright azure of a sunlit pool."),
        crop=(1.43, 1), out="news_banner_1430x1000.webp", final=(1430, 1000),
    ),
}


def generate(name: str, job: dict):
    star = ROOT / job["star"]
    data = {"model": os.environ.get("IMG_MODEL", "gpt-image-2.6-sunburst"), "prompt": job["prompt"],
            "size": "1536x1024", "quality": "high", "n": str(VARIANTS)}
    headers = {"Authorization": f"Bearer {KEY}"} if KEY else {}
    with open(star, "rb") as fh:
        r = requests.post(API, headers=headers, data=data,
                          files={"image[]": (star.name, fh, "image/png")},
                          timeout=600)
    if r.status_code != 200:
        sys.exit(f"{name}: HTTP {r.status_code} {r.text[:400]}")

    OUT.mkdir(exist_ok=True)
    for i, item in enumerate(r.json()["data"], 1):
        im = Image.open(__import__("io").BytesIO(base64.b64decode(item["b64_json"])))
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


wanted = sys.argv[1:] or list(JOBS)
for n in wanted:
    if n not in JOBS:
        sys.exit(f"unknown: {n}; pick from {', '.join(JOBS)}")
    generate(n, JOBS[n])
