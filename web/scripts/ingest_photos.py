"""Prepare phone photos for the hostel dataset."""

import argparse
import csv
import re
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path("data/hostel")
FIELDS = ["filename", "block", "floor", "bin_type", "taken_at"]


def location(value):
    """Keep location labels safe to use in filenames on Windows and Linux."""
    if not re.fullmatch(r"[A-Za-z0-9_-]+", value):
        raise argparse.ArgumentTypeError("use letters, digits, hyphens or underscores")
    return value


def prepare(path):
    """Read the capture time before rotating and resizing the image."""
    with Image.open(path) as photo:
        exif = photo.getexif()
        # Phones usually store DateTimeOriginal in the nested Exif IFD.
        details = exif.get_ifd(0x8769)
        taken_at = details.get(36867) or exif.get(36867) or exif.get(306, "")
        image = ImageOps.exif_transpose(photo).convert("RGB")
        scale = 1280 / max(image.size)
        size = tuple(max(1, round(side * scale)) for side in image.size)
        return image.resize(size, Image.Resampling.LANCZOS), taken_at


def main():
    parser = argparse.ArgumentParser(description="Prepare phone photos in data/hostel/all.")
    parser.add_argument("folder", type=Path, help="folder of JPG, JPEG, PNG or HEIC photos")
    parser.add_argument("--block", required=True, type=location, help="hostel block, e.g. A")
    parser.add_argument("--floor", required=True, type=location, help="floor label, e.g. 2")
    parser.add_argument("--bin", required=True, choices=["wet", "dry", "sanitary", "special"],
                        help="intended waste stream")
    args = parser.parse_args()
    if not args.folder.is_dir():
        parser.error("folder must be an existing directory")

    output = ROOT / "all"
    if args.folder.resolve() in {output.resolve(), (ROOT / "test/images").resolve(),
                                 (ROOT / "train/images").resolve()}:
        parser.error("use original photos, not generated dataset images")

    extensions = {".jpg", ".jpeg", ".png"}
    paths = sorted(args.folder.iterdir())
    if any(path.suffix.lower() == ".heic" for path in paths):
        try:
            from pillow_heif import register_heif_opener
        except ImportError:
            print("Warning: skipping HEIC photos. Install pillow-heif to read them.", file=sys.stderr)
        else:
            register_heif_opener()
            extensions.add(".heic")

    output.mkdir(parents=True, exist_ok=True)
    prefix = f"{args.block}_{args.floor}_{args.bin}_"
    index = 1
    count = 0
    with (ROOT / "manifest.csv").open("a+", newline="", encoding="utf-8") as manifest:
        manifest.seek(0)
        reader = csv.DictReader(manifest)
        if reader.fieldnames and reader.fieldnames != FIELDS:
            parser.error("unexpected manifest.csv header")
        used = {row["filename"] for row in reader}
        writer = csv.writer(manifest)
        if not reader.fieldnames:
            writer.writerow(FIELDS)

        for path in paths:
            if not path.is_file() or path.suffix.lower() not in extensions:
                continue
            try:
                image, taken_at = prepare(path)
            except (OSError, ValueError) as error:
                print(f"Warning: skipping {path}: {error}", file=sys.stderr)
                continue

            name = f"{prefix}{index}.jpg"
            while name in used or (output / name).exists():
                index += 1
                name = f"{prefix}{index}.jpg"
            with (output / name).open("xb") as target:
                image.save(target, format="JPEG", quality=90)
            writer.writerow([name, args.block, args.floor, args.bin, taken_at])
            manifest.flush()
            index += 1
            count += 1
    print(f"Added {count} photos to {output}.")


if __name__ == "__main__":
    main()
