"""Reserve a reproducible hostel test set for final evaluation."""

import argparse
import csv
import random
import shutil
from collections import defaultdict
from pathlib import Path

ROOT = Path("data/hostel")
TEST_SIZE = 40


def select_test(rows):
    """Give each type a place if possible, then fill proportional quotas."""
    groups = defaultdict(list)
    for row in rows:
        groups[row["bin_type"]].append(row["filename"])

    rng = random.Random(42)
    types = sorted(groups)
    rng.shuffle(types)
    quotas = {kind: 0 for kind in types}
    for kind in types[:TEST_SIZE]:
        quotas[kind] = 1

    def deficit(kind):
        expected = TEST_SIZE * len(groups[kind]) / len(rows)
        return expected - quotas[kind]

    while sum(quotas.values()) < TEST_SIZE:
        kind = max(types, key=deficit)
        quotas[kind] += 1

    test = set()
    for kind in types:
        test.update(rng.sample(sorted(groups[kind]), quotas[kind]))
    return test


def main():
    parser = argparse.ArgumentParser(
        description="Copy 40 stratified test photos and the remaining training photos "
                    "from data/hostel/manifest.csv (seed 42).",
        epilog="Reruns preserve the test set recorded in data/hostel/split.csv.",
    )
    parser.parse_args()
    manifest = ROOT / "manifest.csv"
    if not manifest.is_file():
        parser.error("run ingest_photos.py first")
    with manifest.open(newline="", encoding="utf-8") as source:
        reader = csv.DictReader(source)
        if not {"filename", "bin_type"}.issubset(reader.fieldnames or []):
            parser.error("manifest.csv needs filename and bin_type columns")
        rows = list(reader)

    if len(rows) < TEST_SIZE:
        parser.error(f"need at least {TEST_SIZE} photos, found {len(rows)}")
    names = set()
    for row in rows:
        name = row["filename"]
        if not name or Path(name).name != name or not row["bin_type"]:
            parser.error("invalid filename or bin_type in manifest.csv")
        if name in names:
            parser.error(f"duplicate filename: {name}")
        if not (ROOT / "all" / name).is_file():
            parser.error(f"missing photo: {name}")
        names.add(name)

    split = ROOT / "split.csv"
    if split.exists():
        with split.open(newline="", encoding="utf-8") as source:
            test = {row["filename"] for row in csv.DictReader(source) if row["split"] == "test"}
        if len(test) != TEST_SIZE or not test.issubset(names):
            parser.error("existing test set does not match the manifest")
    else:
        test = select_test(rows)

    partitions = {"test": test, "train": names - test}
    for label, assigned in partitions.items():
        folder = ROOT / label / "images"
        for path in folder.glob("*.jpg"):
            if path.name not in assigned:
                parser.error(f"unexpected image {path}, check existing split before continuing")

    for label, assigned in partitions.items():
        folder = ROOT / label / "images"
        folder.mkdir(parents=True, exist_ok=True)
        for name in sorted(assigned):
            shutil.copy2(ROOT / "all" / name, folder / name)

    temporary = split.with_suffix(".csv.tmp")
    with temporary.open("w", newline="", encoding="utf-8") as target:
        writer = csv.writer(target)
        writer.writerow(["filename", "split"])
        for row in rows:
            name = row["filename"]
            writer.writerow([name, "test" if name in test else "train"])
    temporary.replace(split)
    print(f"Test: {len(test)}, train: {len(names) - len(test)}")


if __name__ == "__main__":
    main()
