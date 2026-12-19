"""Cache square crops and palette-checked labels without mixing capture dates."""

import json
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import imagehash
import numpy as np
from PIL import Image

from scripts.challenge import challenge
from scripts.more_wet import extra, key, names, source, split

work = Path("runs/refine")
work.mkdir(exist_ok=True)


def records():
    z = zipfile.ZipFile(source.tail)
    for group, items in [
        ("pilot", source.selection(z)),
        ("challenge", challenge(z)),
        ("original", names(z)),
        ("added", extra(z)),
    ]:
        for name in items:
            if "/images/" not in name:
                continue
            date = Path(name).name[:10]
            stem = (
                key(name) if group == "added" else Path(name).parent.name + "-" + date
            )
            role = (
                "train"
                if group == "added"
                else split(date)
                if group == "original"
                else "test"
            )
            yield {
                "name": name,
                "key": stem,
                "role": role,
                "date": date,
                "group": group,
            }


def crop(stem, kind):
    path = source.folder / (stem + "-" + kind + ".png")
    img = cv2.imread(str(path))
    h, w = img.shape[:2]
    assert w >= h
    return img[:, (w - h) // 2 : (w - h) // 2 + h]


def prepare(row):
    stem = row["key"]
    target = work / (stem + ".npz")
    if target.exists() or not (source.folder / (stem + "-images.png")).exists():
        return
    photo = cv2.resize(crop(stem, "images"), (640, 640), interpolation=cv2.INTER_AREA)[
        :, :, ::-1
    ].copy()
    mask = crop(stem, "masks")
    label = np.zeros(mask.shape[:2], np.uint8)
    for i, color in enumerate([(112, 224, 131), (94, 53, 255)], 1):
        label[cv2.inRange(mask, color, color) > 0] = i
    assert (
        np.count_nonzero(cv2.inRange(mask, (0, 0, 0), (0, 0, 0)))
        + np.count_nonzero(label)
        == label.size
    )
    total = np.count_nonzero(label)
    truth = 100 * np.count_nonzero(label == 2) / total if total else -1
    phash = str(imagehash.phash(Image.fromarray(photo)))
    small = cv2.resize(label, (80, 80), interpolation=cv2.INTER_NEAREST)
    np.savez(target, photo=photo, mask=small, truth=truth, phash=phash)


def manifest():
    rows = list(records())
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(prepare, rows))
    keep = []
    for row in sorted(rows, key=lambda r: r["role"] == "train"):
        path = work / (row["key"] + ".npz")
        if not path.exists():
            continue
        with np.load(path) as f:
            row["phash"] = str(f["phash"])
        conflicts = [
            r
            for r in keep
            if row["role"] != r["role"]
            and (
                row["date"] == r["date"]
                or (int(row["phash"], 16) ^ int(r["phash"], 16)).bit_count() <= 7
            )
        ]
        if conflicts:
            assert row["role"] == "train"
            print("Excluded", row["key"])
            continue
        keep.append(row)
    print("Ready", len(keep), len(rows))
    (work / "manifest.json").write_text(json.dumps(keep, indent=2))
    return keep


if __name__ == "__main__":
    manifest()
