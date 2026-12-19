"""Make disjoint real and composite datasets. All paths start at the project root."""

import io
import json
import random
import zipfile
from collections import defaultdict
from pathlib import Path

import cv2
import imagehash
import numpy as np
from PIL import Image, ImageDraw

from binaudit.classes import CLASS_NAMES, CLASS_TO_STREAM
from training.sources import labels, root

out = Path("runs/audit")
streams = ["dry", "wet", "sanitary", "special"]
splits = ["train", "val", "test", "demo"]


def save(folder, key, image, objects):
    lines = []
    for category, mask in objects:
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        points = max(contours, key=cv2.contourArea).reshape(-1, 2) / image.size
        lines.append(
            str(category) + " " + " ".join(f"{p:.5f}" for p in points.flatten())
        )
    image.convert("RGB").save(folder / "images" / (key + ".jpg"), quality=92)
    (folder / "labels" / (key + ".txt")).write_text("\n".join(lines))
    if objects:
        np.savez_compressed(
            folder / (key + ".npz"),
            ids=[c for c, m in objects],
            masks=[m for c, m in objects],
        )


def cutouts():
    pools = {s: defaultdict(list) for s in splits}
    hashes = []
    records = []
    counts = defaultdict(int)
    for row in json.loads((root / "verified.json").read_text()):
        key = row["id"]
        photo = Image.open(root / (key + ".jpg")).convert("RGB")
        fingerprint = imagehash.phash(photo)
        if any(fingerprint - other <= 7 for other in hashes):
            continue
        hashes.append(fingerprint)
        photo.thumbnail((640, 640))
        objects = []
        with zipfile.ZipFile(root / f"validation-masks-{key[0]}.zip") as archive:
            for path, label in row["masks"].items():
                mask = (
                    Image.open(io.BytesIO(archive.read(path)))
                    .convert("L")
                    .resize(photo.size, Image.Resampling.NEAREST)
                )
                binary = (np.asarray(mask) > 0).astype("uint8")
                if binary.mean() > 0.008:
                    objects.append((labels[label], binary))
        if not objects:
            continue
        category = objects[0][0]
        split = ["train", "val", "test", "demo", "train", "train", "train", "train"][
            counts[category] % 8
        ]
        counts[category] += 1
        row["split"] = split
        records.append(row)
        save(out / split, key, photo, objects)
        for category, mask in objects:
            obj = photo.copy()
            obj.putalpha(Image.fromarray(mask * 255))
            pools[split][CLASS_TO_STREAM[category]].append(
                (category, obj.crop(obj.getbbox()))
            )
    Path("results").mkdir(exist_ok=True)
    Path("results/sources.json").write_text(json.dumps(records, indent=2))
    print("source counts", counts)
    for split in splits:
        assert pools[split]["dry"] and pools[split]["wet"], split
    return pools


def proxy(stream, family, rng):
    width = [72, 90, 82, 65, 76, 85, 77, 94][family]
    image = Image.new("RGBA", (width, 180))
    draw = ImageDraw.Draw(image)
    if stream == "special":
        draw.rounded_rectangle((1, 8, width - 2, 179), 8, "#31373d", "#acb8bd", 3)
        draw.rectangle((width // 3, 0, width * 2 // 3, 9), "#aaaeb0")
        draw.rectangle(
            (3, 16, width - 4, 65 + family * 4),
            rng.choice(["#db8743", "#d74039", "#56a7ad"]),
        )
        draw.text((width // 2 - 5, 30), "+", fill="white")
        draw.text((width // 2 - 5, 143), "-", fill="white")
        return 10, image
    draw.rounded_rectangle((7, 0, width - 8, 179), width // 3, "#f6f4ee", "#c2dfdf", 3)
    draw.rounded_rectangle((16, 18, width - 17, 162), 15, "#e3f3f3", "#a8cccc", 2)
    for y in range(36, 150, 12 + family):
        draw.line((24, y, width - 25, y), fill="#c1dada", width=2)
    return 9, image


def scene(split, pool, target, band, rng):
    family = 2 * splits.index(split) + rng.randrange(2)
    shade = 48 + family * 8
    image = Image.new("RGB", (384, 384), (shade, shade + 7, shade + 9))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        (6, 6, 377, 377),
        22 + family * 5,
        (shade - 23, shade - 17, shade - 15),
        "#b8bdb9",
        8,
    )
    objects = []
    slots = list(range(4))
    rng.shuffle(slots)
    for i, slot in enumerate(slots):
        wrong = i < band
        stream = rng.choice([s for s in streams if s != target]) if wrong else target
        category, obj = (
            rng.choice(pool[stream])
            if stream in ("wet", "dry")
            else proxy(stream, family, rng)
        )
        obj = obj.rotate(
            rng.randrange(360), expand=True, resample=Image.Resampling.BICUBIC
        )
        obj = obj.crop(obj.getbbox())
        length = rng.randint(126, 170)
        obj = obj.resize(tuple(round(n * length / max(obj.size)) for n in obj.size))
        x = 105 + 174 * (slot % 2) - obj.width // 2 + rng.randint(-10, 10)
        y = 105 + 174 * (slot // 2) - obj.height // 2 + rng.randint(-10, 10)
        image.paste(obj, (x, y), obj)
        mask = np.zeros((384, 384), np.uint8)
        mask[y : y + obj.height, x : x + obj.width] = np.asarray(obj)[:, :, 3] > 127
        for _, previous in objects:
            previous[mask > 0] = 0
        objects.append((category, mask))
    area = sum(int(m.sum()) for c, m in objects)
    score = (
        100
        * sum(int(m.sum()) for c, m in objects if CLASS_TO_STREAM[c] != target)
        / area
    )
    return image, objects, score


if __name__ == "__main__":
    rng = random.Random(42)
    for split in splits:
        for sub in ("images", "labels"):
            (out / split / sub).mkdir(parents=True, exist_ok=True)
    pools = cutouts()
    for split, repeats in zip(splits, [10, 2, 6, 1]):
        folder = out / split
        rows = []
        for target in streams:
            for band in range(5):
                for iteration in range(repeats):
                    for attempt in range(300):
                        photo, objects, score = scene(
                            split,
                            pools[split],
                            target,
                            rng.choice([band, max(1, band - 1)]) if band else 0,
                            rng,
                        )
                        if int(np.ceil(score / 25)) == band:
                            break
                    else:
                        raise ValueError((target, band))
                    key = f"scene_{target}_{band}_{iteration}"
                    save(folder, key, photo, objects)
                    rows.append(dict(key=key, stream=target, truth=score))
        if split == "test":
            for i in range(24):
                empty = Image.new(
                    "RGB", (384, 384), (25 + i * 6, 38 + i * 6, 42 + i * 6)
                )
                ImageDraw.Draw(empty).ellipse(
                    (10, 10, 374, 374), outline="silver", width=6
                )
                save(folder, f"empty{i}", empty, [])
        (folder / "scenes.json").write_text(json.dumps(rows))
        print(split, len(rows))
    for mode in ["real", "mixed"]:
        for split in ["train", "val"]:
            folder = out / split / "images"
            photos = sorted(folder.glob("*.jpg"))
            real = [p for p in photos if not p.stem.startswith("scene")]
            synthetic = [p for p in photos if p.stem.startswith("scene")]
            selected = real
            if split == "train":
                selected = [
                    real[i % len(real)]
                    if mode == "real" or i % 2 == 0
                    else synthetic[(i // 2 * 37) % len(synthetic)]
                    for i in range(160)
                ]
                if mode == "mixed":
                    selected[::2] = [real[i % len(real)] for i in range(80)]
            (out / f"{mode}_{split}.txt").write_text(
                "\n".join("./" + p.relative_to(out).as_posix() for p in selected)
            )
        (out / f"{mode}.yaml").write_text(
            f"train: {mode}_train.txt\nval: {mode}_val.txt\nnames: "
            + json.dumps(CLASS_NAMES)
        )
