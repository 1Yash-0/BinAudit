"""Acquire the licensed Open Images subset for the prototype."""

import csv
import json
import re
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

root = Path("runs/oi")
base = "https://storage.googleapis.com/openimages/"
labels = {
    "Coffee cup": 4,
    "Bottle": 0,
    "Bread": 8,
    "Apple": 8,
    "Orange (fruit)": 8,
    "Tomato": 8,
    "Banana": 8,
}


def fetch(path):
    target = root / Path(path).name
    if not target.exists():
        response = requests.get(base + path, timeout=40)
        response.raise_for_status()
        target.write_bytes(response.content)
    return target


def rows(path):
    with fetch(path).open(encoding="utf8") as handle:
        yield from csv.DictReader(handle)


def download(record):
    try:
        page = requests.get(record["url"], timeout=12)
        licenses = set(
            re.findall(r"creativecommons.org/licenses/[a-z-]+/[0-9.]+/", page.text)
        )
        if not page.ok or licenses != {"creativecommons.org/licenses/by/2.0/"}:
            return
        photo = requests.get(record["photo"], timeout=20)
        photo.raise_for_status()
        (root / (record["id"] + ".jpg")).write_bytes(photo.content)
        return record
    except requests.RequestException:
        return


if __name__ == "__main__":
    root.mkdir(parents=True, exist_ok=True)
    names = {
        r["LabelName"]: r["DisplayName"]
        for r in rows("v7/oidv7-class-descriptions-boxable.csv")
    }
    metadata = {
        r["ImageID"]: r
        for r in rows("2018_04/validation/validation-images-with-rotation.csv")
    }
    records = {}
    authors = set()
    for row in rows("v5/validation-annotations-object-segmentation.csv"):
        key = row["ImageID"]
        label = names[row["LabelName"]]
        if key[0] not in "1234" or label not in labels:
            continue
        meta = metadata[key]
        if meta["License"] != "https://creativecommons.org/licenses/by/2.0/" or float(
            meta["Rotation"] or 0
        ):
            continue
        if key not in records:
            if meta["AuthorProfileURL"] in authors:
                continue
            authors.add(meta["AuthorProfileURL"])
            records[key] = dict(
                id=key,
                author=meta["Author"],
                url=meta["OriginalLandingURL"],
                photo=f"https://open-images-dataset.s3.amazonaws.com/validation/{key}.jpg",
                license=meta["License"],
                masks={},
            )
        records[key]["masks"][row["MaskPath"]] = label
    with ThreadPoolExecutor(5) as pool:
        for shard in "1234":
            fetch(f"v5/validation-masks/validation-masks-{shard}.zip")
        accepted = [row for row in pool.map(download, records.values()) if row]
    print(len(accepted), "verified")
    (root / "verified.json").write_text(json.dumps(accepted, indent=2))
