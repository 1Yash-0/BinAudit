"""Verify the pinned DWSD archive and inventory its source image/mask pairs."""

import argparse
from collections import Counter
from hashlib import file_digest, sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

from PIL import Image


SOURCE = Path("training/dwsd_source.json")


def inventory(archive):
    """Read every paired PNG through the ZIP so CRC and decode errors surface."""
    pairs = {}
    with ZipFile(archive) as dataset:
        for member in dataset.infolist():
            if member.is_dir():
                continue
            root, split, kind, filename = PurePosixPath(member.filename).parts
            prefix = {"Image": "img_", "Mask": "mask_"}[kind]
            if root != "DSWD" or split not in {"Train", "Test"}:
                raise ValueError(f"Unexpected DWSD path: {member.filename}")
            sample_id = filename.removeprefix(prefix).removesuffix(".png")
            if filename != f"{prefix}{sample_id}.png" or not sample_id.isdecimal():
                raise ValueError(f"Unexpected DWSD filename: {member.filename}")
            pair = pairs.setdefault((split, sample_id), {})
            if kind in pair:
                raise ValueError(f"Duplicate DWSD member: {member.filename}")
            payload = dataset.read(member)
            with Image.open(BytesIO(payload)) as image:
                if image.format != "PNG":
                    raise ValueError(f"Expected a PNG: {member.filename}")
                image.load()
                asset = {
                    "member": member.filename,
                    "sha256": sha256(payload).hexdigest(),
                    "size": list(image.size),
                }
                if kind == "Mask":
                    if image.mode != "L":
                        raise ValueError(f"Expected an integer grayscale mask: {member.filename}")
                    asset["stored_value_pixels"] = {
                        str(value): pixels
                        for value, pixels in enumerate(image.histogram())
                        if pixels
                    }
            pair[kind] = asset

    rows = []
    for (split, sample_id), pair in sorted(pairs.items()):
        if pair.keys() != {"Image", "Mask"} or pair["Image"]["size"] != pair["Mask"]["size"]:
            raise ValueError(f"Missing or mismatched DWSD pair: {split}/{sample_id}")
        rows.append({
            "sample_id": sample_id,
            "publisher_split": split,
            "image": pair["Image"],
            "mask": pair["Mask"],
        })
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, default=Path("data/raw/DSWD.zip"))
    parser.add_argument("--output", type=Path, default=Path("data/dwsd_assets.json"))
    args = parser.parse_args()

    source = json.loads(SOURCE.read_text(encoding="utf-8"))
    if args.archive.stat().st_size != source["archive"]["bytes"]:
        raise ValueError("DWSD archive size differs from the pinned Mendeley file.")
    with args.archive.open("rb") as handle:
        digest = file_digest(handle, "sha256").hexdigest()
    if digest != source["archive"]["sha256"]:
        raise ValueError("DWSD archive SHA-256 differs from the pinned Mendeley file.")

    rows = inventory(args.archive)
    if len(rows) != source["publisher_reported"]["images"]:
        raise ValueError(f"Unexpected DWSD pair count: {len(rows)}")
    stored_values = Counter()
    for row in rows:
        stored_values.update(row["mask"]["stored_value_pixels"])
    summary = {
        "pairs_by_publisher_split": dict(Counter(row["publisher_split"] for row in rows)),
        "pairs": len(rows),
        "unique_image_files": len({row["image"]["sha256"] for row in rows}),
        "stored_mask_value_pixels": dict(sorted(stored_values.items(), key=lambda entry: int(entry[0]))),
    }
    manifest = {"source": source, "summary": summary, "assets": rows}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
