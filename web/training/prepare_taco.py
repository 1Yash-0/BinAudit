"""Convert TACO COCO polygons to BinAudit segmentation labels."""

# TACO categories in original ID order (including upstream spelling):
# Aluminium foil, Battery, Aluminium blister pack, Carded blister pack
# Other plastic bottle, Clear plastic bottle, Glass bottle, Plastic bottle cap
# Metal bottle cap, Broken glass, Food Can, Aerosol
# Drink can, Toilet tube, Other carton, Egg carton
# Drink carton, Corrugated carton, Meal carton, Pizza box
# Paper cup, Disposable plastic cup, Foam cup, Glass cup
# Other plastic cup, Food waste, Glass jar, Plastic lid
# Metal lid, Other plastic, Magazine paper, Tissues
# Wrapping paper, Normal paper, Paper bag, Plastified paper bag
# Plastic film, Six pack rings, Garbage bag, Other plastic wrapper
# Single-use carrier bag, Polypropylene bag, Crisp packet, Spread tub
# Tupperware, Disposable food container, Foam food container, Other plastic container
# Plastic glooves, Plastic utensils, Pop tab, Rope & strings
# Scrap metal, Shoe, Squeezable tube, Plastic straw
# Paper straw, Styrofoam piece, Unlabeled litter, Cigarette

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import random
import shutil

import numpy as np
import yaml


def settings():
    """Load the repo settings locally. The Kaggle script embeds both values."""
    import sys

    if __package__ in (None, ''):
        sys.path.insert(0, str(Path(__file__).parent.parent))
    from binaudit.classes import CLASS_NAMES

    mapping = Path("training/taco_mapping.json")
    return CLASS_NAMES, json.loads(mapping.read_text(encoding="utf-8"))


def polygon(parts, width, height):
    """Join disconnected parts with a retraced bridge for one YOLO instance."""
    outline = []
    for part in parts:
        if len(part) < 6 or len(part) % 2:
            continue
        points = np.asarray(part, dtype=float).reshape(-1, 2)
        points = np.clip(points / [width, height], 0, 1).tolist()
        if len(set(map(tuple, points))) < 3:
            continue
        if not outline:
            outline = points
            continue
        # Travel from the closest existing vertex to the new ring and back.
        distances = np.subtract.outer(np.array(outline)[:, 0], np.array(points)[:, 0]) ** 2
        distances += np.subtract.outer(np.array(outline)[:, 1], np.array(points)[:, 1]) ** 2
        i, j = np.unravel_index(distances.argmin(), distances.shape)
        ring = points[j:] + points[:j + 1]
        outline = outline[:i + 1] + ring + outline[i:]
    return " ".join(f"{v:.8f}" for point in outline for v in point)


def prepare(annotations, output, image_root=None):
    """Split by image and keep each source batch in its own subdirectory."""
    names, mapping = settings()
    data = json.loads(annotations.read_text(encoding="utf-8"))
    categories = {c["id"]: mapping[c["name"]] for c in data["categories"]}
    by_image = defaultdict(list)
    for annotation in data["annotations"]:
        by_image[annotation["image_id"]].append(annotation)

    images = sorted(data["images"], key=lambda item: item["id"])
    random.Random(42).shuffle(images)
    cut = int(len(images) * 0.8)
    root = image_root or annotations.parent
    if not image_root and not (root / images[0]["file_name"]).is_file():
        root = root / "images"
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise FileExistsError(f"Use an empty output directory to avoid stale splits: {output}")

    for split, subset in [("train", images[:cut]), ("val", images[cut:])]:
        counts = Counter()
        for image in subset:
            relative = Path(image["file_name"])
            if relative.anchor or ".." in relative.parts:
                raise ValueError(f"Invalid image path: {relative}")
            target = output / "images" / split / relative
            label = (output / "labels" / split / relative).with_suffix(".txt")
            target.parent.mkdir(parents=True, exist_ok=True)
            label.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(root / relative, target)
            rows = []
            for annotation in by_image[image["id"]]:
                class_id = categories[annotation["category_id"]]
                if class_id is None:
                    continue
                coords = polygon(annotation["segmentation"], image["width"], image["height"])
                if coords:
                    rows.append(f"{class_id} {coords}\n")
                    counts[class_id] += 1
            label.write_text("".join(rows), encoding="utf-8")
        print(f"{split}: {len(subset)} images")
        for index, name in enumerate(names):
            print(f"  {name}: {counts[index]}")

    config = {"train": "images/train", "val": "images/val", "names": names}
    (output / "data_taco.yaml").write_text(yaml.safe_dump(config), encoding="utf-8")
    archive = shutil.make_archive(str(output), "zip", output)
    print(f"Saved {output} and {Path(archive).name}")


def main():
    """Use the Kaggle working directory or explicit local paths."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--annotations", type=Path)
    parser.add_argument("--images", type=Path, help="Root containing the COCO image paths")
    parser.add_argument("--output", type=Path, default=Path("taco_yolo"))
    args = parser.parse_args()
    if args.annotations is None:
        matches = list(Path("../input").rglob("annotations.json"))
        if len(matches) != 1:
            parser.error("Expected one annotations.json in Kaggle input. Specify --annotations.")
        args.annotations = matches[0]
    prepare(args.annotations, args.output, args.images)


if __name__ == "__main__":
    main()
