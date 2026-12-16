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


def test_independent_bin_review():
    report = read("results/kirsch.json")
    assert report["model"] == read("results/occupancy.json")["sha256"]
    rows = report["rows"]
    assert len({r["sha256"] for r in rows}) == 74
    for category, count, paused in [
        ("empty", 22, 22),
        ("full", 19, 6),
        ("halffull", 33, 20),
    ]:
        subset = [r for r in rows if r["image"].startswith(category + "/")]
        assert len(subset) == count
        assert sum(not r["present"] for r in subset) == paused


def test_wet_replay_preserved():
    gallery = read("results/gallery.json")
    for group in ("fresh", "replay"):
        stats = gallery[group]["stats"]
        for metric in ("wet_iou", "iou"):
            assert stats["mirror"][metric] >= stats["candidate"][metric]
        assert stats["mirror"]["mae"] < stats["candidate"]["mae"]
        assert stats["mirror"]["scored"] == stats["candidate"]["scored"]
    transfer = read("results/mirror_transfer.json")["ReciclAI"]
    assert transfer["n"] == 2470
    assert (
        transfer["pyramid"]["1"]["recall"]
        >= read("results/transfer.json")["ReciclAI"]["pyramid"]["1"]["recall"]
    )


def test_packwise_metrics():
    report = read("results/packwise.json")
    assert report["model"] == read("results/pyramid.json")["sha256"]
    assert report["total"] == 88
    rows = report["rows"]
    assert len({r["id"] for r in rows}) == len(rows) == 84
    for name, recall in report["recall"].items():
        assert all(0 <= r[name] <= r["pixels"] for r in rows)
        assert sum(r[name] for r in rows) / sum(r["pixels"] for r in rows) == recall


def test_quantized_release():
    stats = read("results/quantization.json")
    share = read("results/shared.json")
    assert stats["occupancy"]["half"]["changed"] == 0
    assert stats["occupancy"]["half"]["sha"] == share["occupancy"]
    assert (
        read("results/kirsch-half.json")["rows"] == read("results/kirsch.json")["rows"]
    )
    assert all(
        v["half"] >= v["original"] for v in read("results/material-half.json").values()
    )
    assert share["download"] < 6000000 and share["extra"] < 4096
    assert stats["pyramid"]["original"]["sha"] == read("results/pyramid.json")["sha256"]
    for cohort in ("fresh", "replay"):
        assert stats["pyramid"]["original"][cohort]["changed"] == 0
