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
    "Fill the whole frame, edge to edge and corner to corner: no empty half, "
    "no dead corner. Build real depth, with things close to the camera, in the "
    "middle and far behind, the far ones smaller and softer. Arrange them on a "
    "lively diagonal rather than in a row, each at its own angle. "
    "The star and the folders must be whole, none of them cut by an edge; only "
    "scenery, ground and distant background may run off the sides. "
    "The background is never a flat wall of colour: give it graded colour, "
    "real distance and a soft pool of light behind the group, so the picture "
    "has air in it."
)

# Where things may sit in the frame. The wide card and the tall page carry the
# same scene but App Store lays its text over different parts of each.
FRAME_WIDE = (
    " The picture is wide. The star stands away from every edge, with a clear "
    "band of ground between it and the right edge and between it and the "
    "bottom edge, and it is about two fifths of the frame tall, no more. The "
    "picture is cropped to a wide strip afterwards, so keep the star and the "
    "folders clear of the top fifth and the bottom fifth of the frame."
)
FRAME_TALL = (
    " The picture is tall and upright, and the scene fills it from top to "
    "bottom: sky or far background in the upper part, the group through the "
    "middle, open ground running towards the camera at the bottom. Because "
    "the folders stand side by side they take only part of the height, so "
    "give the picture real depth instead: things near the camera low in the "
    "frame and large, things far away high in the frame and small. "
    "Text is laid over the lowest third of the picture afterwards, so every "
    "object sits in the upper two thirds and the lowest third is nothing but "
    "ground. Keep the folders and the star clear of the top eighth too. "
    "A strip is cut off the left and the right afterwards as well, so leave a "
    "wide empty margin down both sides: nothing but ground or background in "
    "the leftmost sixth and the rightmost sixth of the picture. Every folder "
    "and the star stand whole and well inside that margin, the star near the "
    "middle of the width rather than against a side, about one quarter of the "
    "frame tall. Nothing touches the left or the right edge."
)

# The banner is a different animal: one object on a flat graphic background,
# so the depth and light of the scene cards would fight it.
FLAT_LOOK = (
    "A clean, glossy 3D render of a single object, centred, against a flat "
    "graphic background. The object is lit crisply with soft studio light and "
    "bright specular highlights so it reads at a glance. "
    "Strictly no particles floating in the air, no sparkles, no glitter, no "
    "lens flare, no bloom, no haze. "
    "No text, no letters, no numbers, no logos, no brand names. "
    "The object itself is whole inside the picture with clear space around it; "
    "the background runs to every edge."
)

# What each reference picture is, so the model knows which is which.
STAR_GUIDE = (
    "Use the attached reference pictures exactly, do not redesign them. "
    "The first is the star character: keep its shape, its eyes and its ribbon."
)
PROPS_GUIDE = (
    " The next pictures are folders: keep their shape and their material "
    "exactly, they are rounded rectangular folders with a tab on the top left. "
    "The last picture is a sheet of stickers, each with a white die cut rim: "
    "use these stickers and no others."
)

JOBS = {
    "newyear": dict(
        star="mobile/assets/newyear-star.png",
        folders=["xmas", "giftwrap", "knit"],
        stickers="santa tree bauble gingerbread reindeer snowman bow gift".split(),
        prompt=(
            "Scene: a winter evening. Behind everything the sky runs from a "
            "deep midnight blue at the top down to a pale cold glow at the "
            "horizon, and low snowy hills recede into that glow, softly out "
            "of focus, with a few small fir trees on them. Far away, warm "
            "golden lights shine faintly out of focus, like a garland strung "
            "somewhere beyond the hills. Snow covers the ground across the "
            "whole width of the picture, in soft mounds of different heights, "
            "with the light raking across it so the drifts have shape. "
            "The three folders stand upright in the snow, spread across the "
            "frame at three different distances: one far on the left and "
            "smaller, one in the middle, one nearer on the right and larger. "
            "They lean at different angles, sunk into the drift. Several "
            "stickers are stuck flat on their fronts, overlapping the folder "
            "edges, and two or three more stand propped in the snow at "
            "different depths. A small decorated fir tree stands in the snow "
            "behind on the left, softly out of focus. "
            "The star sits in the snow in the right half, closest to the "
            "camera and the largest single object, turned a little towards us. "
            "Snow lies on the ground only, nothing falls through the air."),
        crop=(16, 9), out="event_newyear_1920x1080.jpg", final=(1920, 1080),
    ),
    "valentines": dict(
        star="mobile/assets/premium-star.png",
        folders=["pinkleo", "gummy", "croc"],
        stickers="glassheart leoheart kiss ring cherries hibiscus flower".split(),
        prompt=(
            "Scene: a warm pink set with air in it. The background runs from a "
            "deep raspberry at the top through rose to a soft blush where it "
            "meets the ground, with a gentle pool of warm light behind the "
            "group. Far back and heavily out of focus, a few big soft heart "
            "shapes float as blurred silhouettes, barely there. The ground is "
            "a soft pink surface that runs the whole width of the picture and "
            "catches a faint reflection of what stands on it. "
            "The three folders stand upright on it, spread across the frame at "
            "three different distances: one far on the left and smaller, one "
            "in the middle, one nearer on the right and larger. They lean at "
            "different angles. Several stickers are stuck flat on their "
            "fronts, overlapping the folder edges, and three more lie or stand "
            "on the surface at different depths, one of them close to the "
            "camera and softly out of focus. "
            "The clear glass star sits in the right half, closest to the "
            "camera and the largest single object, catching a soft highlight "
            "through its glass."),
        crop=(16, 9), out="event_valentines_1920x1080.jpg", final=(1920, 1080),
    ),
    # The tall picture behind the event's own page in App Store. Same scene and
    # the same things, stood up: App Store wants 1080x1920 beside the wide card.
    "newyear_page": dict(
        star="mobile/assets/newyear-star.png",
        folders=["xmas", "giftwrap", "knit"],
        stickers="santa tree bauble gingerbread reindeer snowman bow gift".split(),
        frame=FRAME_TALL, size="1024x1536",
        prompt=(
            "Scene: a winter evening, seen as a tall upright picture. High in "
            "the frame the sky runs from a deep midnight blue at the top down "
            "to a pale cold glow at the horizon, and low snowy hills recede "
            "into that glow, softly out of focus, with a few small fir trees "
            "on them and warm golden lights shining faintly far away. Snow "
            "covers the ground from the horizon all the way down to the "
            "bottom edge, in soft mounds of different heights, the light "
            "raking across it so the drifts have shape. "
            "The three folders stand upright in the snow across the middle of "
            "the picture, at three different distances: one further back and "
            "smaller, one in the middle, one nearer and larger. They lean at "
            "different angles, sunk into the drift. Several stickers are stuck "
            "flat on their fronts, overlapping the folder edges, and two or "
            "three more stand propped in the snow nearer the camera. A small "
            "decorated fir tree stands in the snow behind on one side, softly "
            "out of focus. "
            "The star sits in the snow beside the folders, nearer the camera "
            "and the largest single object, turned a little towards us. Below "
            "them the snow runs on, empty and softly lit, down to the bottom "
            "of the picture. Snow lies on the ground only, nothing falls "
            "through the air."),
        crop=(9, 16), out="page_newyear_1080x1920.jpg", final=(1080, 1920),
    ),
    "valentines_page": dict(
        star="mobile/assets/premium-star.png",
        folders=["pinkleo", "gummy", "croc"],
        stickers="glassheart leoheart kiss ring cherries hibiscus flower".split(),
        frame=FRAME_TALL, size="1024x1536",
        prompt=(
            "Scene: a warm pink set with air in it, seen as a tall upright "
            "picture. High in the frame the background runs from a deep "
            "raspberry at the top through rose to a soft blush where it meets "
            "the ground, with a gentle pool of warm light behind the group, "
            "and a few big soft heart shapes float far back as blurred "
            "silhouettes, barely there. The ground is a soft pink surface "
            "that runs from behind the group all the way down to the bottom "
            "edge and catches a faint reflection of what stands on it. "
            "The three folders stand upright on it across the middle of the "
            "picture, at three different distances: one further back and "
            "smaller, one in the middle, one nearer and larger. They lean at "
            "different angles. Several stickers are stuck flat on their "
            "fronts, overlapping the folder edges, and three more lie or "
            "stand on the surface nearer the camera, one of them softly out "
            "of focus. "
            "The clear glass star sits beside the folders, nearer the camera "
            "and the largest single object, catching a soft highlight through "
            "its glass. Below them the pink surface runs on, empty and softly "
            "lit, down to the bottom of the picture."),
        crop=(9, 16), out="page_valentines_1080x1920.jpg", final=(1080, 1920),
    ),
    "banner": dict(
        star="mobile/assets/premium-star.png",
        folders=[], stickers=[], look="FLAT",
        prompt=(
            "A large clear glass Christmas bauble hangs in the middle of the "
            "picture, seen straight on, round and perfectly clean, with soft "
            "curved reflections in the glass and one bright highlight on its "
            "upper left. Its cap is a polished silver mirrored disco ball. "
            "From the cap a thin silver chain runs straight up and leaves the "
            "picture through the top edge: no ring, no clasp and no end of the "
            "chain is visible anywhere, it simply continues out of frame. "
            "The bauble keeps clear space to its left, to its right and below "
            "it, and only the chain reaches an edge. "
            "Inside the bauble floats the star from the reference picture: the "
            "pale blue glass star with its blue eyes and its red satin ribbon "
            "and bow. Light it brightly, with crisp white highlights and a "
            "soft pale glow behind it inside the ball, so it stands out "
            "clearly against the background seen through the glass. "
            "The background is a flat graphic sunburst in pink: about thirty "
            "narrow straight rays, evenly spaced, radiating from directly "
            "behind the bauble out to every edge of the picture. A deep rose "
            "base with lighter soft pink rays. The rays are gentle, a little "
            "translucent, their edges soft rather than hard, so the pattern "
            "reads quietly and does not shout. "
            "Over the whole background lies a soft radial shading: lightest "
            "and warmest right around the bauble, deepening evenly to a "
            "richer rose towards the corners, like a wide gentle vignette. "
            "No texture, no noise, no pattern other than the rays."),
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
    paths = [ROOT / job["star"]]
    guide = STAR_GUIDE
    if job["folders"] or job["stickers"]:
        paths += [FLD / f"{f}_front.webp" for f in job["folders"]]
        paths.append(sticker_sheet(job["stickers"], REFS / f"{name}_stickers.png"))
        guide += PROPS_GUIDE

    look = FLAT_LOOK if job.get("look") == "FLAT" else LOOK + job.get("frame", FRAME_WIDE)
    prompt = f"{look} {guide} {job['prompt']}"
    data = {"model": MODEL, "prompt": prompt,
            "size": job.get("size", "1536x1024"), "quality": "high",
            "n": str(VARIANTS)}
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
        # keep what the model actually drew: the crop below throws away the sides
        # of a tall picture, and a good render is worth re-cropping by hand
        raw = OUT / f"raw_{i}_{Path(job['out']).stem}.png"
        OUT.mkdir(exist_ok=True)
        im.save(raw)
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
