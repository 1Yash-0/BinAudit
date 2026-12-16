"""Guard the evidence shown in the public gallery."""

import json
import math
import pytest
from pathlib import Path


def read(name):
    return json.loads(Path(name).read_text(encoding="utf8"))


def test_gallery_occupancy():
    gallery = read("results/gallery.json")
    checks = read("results/occupancy.json")["rows"]
    keys = {
        row["key"] for group in ("fresh", "replay") for row in gallery[group]["rows"]
    }
    assert len(keys) == 77
    assert len({row["key"] for row in checks}) == len(checks) == 78
    paused = {row["key"] for row in checks if row["logit"] < math.log(9)}
    empty = {row["key"] for row in checks if row["empty"]}
    assert empty <= paused and len(empty) == 7
    assert len(paused - empty) == 9
    assert len(paused & keys) == 15


@pytest.mark.skipif(
    not Path("data/dwsd_assets.json").exists(), reason="Requires local DWSD manifest"
)
def test_dwsd_training_sources():
    assets = read("data/dwsd_assets.json")["assets"]
    selected = read("results/joint.json")["india_ids"]
    train = {
        r["sample_id"]: r["image"]["sha256"]
        for r in assets
        if r["publisher_split"] == "Train"
    }
    test = {r["image"]["sha256"] for r in assets if r["publisher_split"] == "Test"}
    assert len(set(selected)) == len(selected) == 341
    assert test and test.isdisjoint(train[key] for key in selected)
