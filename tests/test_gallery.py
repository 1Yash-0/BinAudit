"""Check separation and recalculate field metrics from the released rows."""

import hashlib
import json
from pathlib import Path

import pytest


def read(name):
    return json.loads(Path("results", name + ".json").read_text())


def test_unseen():
    data = read("gallery")
    prior = read("refined")["manifest"]
    names = {r["name"] for r in prior}
    locked = read("reserved")
    assert len(set(locked)) == 32
    assert set(locked).isdisjoint(names)
    assert (
        hashlib.sha256(Path("results/reserved.json").read_bytes()).hexdigest()
        == data["choice"]["reserve_hash"]
    )
    assert len(data["included"]) == 24
    assert all(r["distance"] > 7 for r in data["included"])
    assert all(r["distance"] <= 7 for r in data["excluded"])
    assert set(locked) == {r["name"] for r in data["included"] + data["excluded"]}
    assert {r["date"] for r in data["included"]}.isdisjoint(
        {r["date"] for r in prior if r["role"] != "test"}
    )
    assert {r["key"] for r in data["included"]} == {
        r["key"] for r in data["fresh"]["rows"]
    }


def test_gallery():
    data = read("gallery")
    images = set()
    for part, n in [("fresh", 24), ("replay", 53)]:
        rows = data[part]["rows"]
        assert len(rows) == n
        images.update(r["image"] for r in rows)
        for model, stats in data[part]["stats"].items():
            errors = [
                abs(r["truth"] - r[model]["score"]) for r in rows if r["truth"] >= 0
            ]
            assert sum(errors) / len(errors) == pytest.approx(stats["mae"])
            assert sum(r[model]["inter"] for r in rows) / sum(
                r[model]["union"] for r in rows
            ) == pytest.approx(stats["iou"])
    assert len(images) == 77


def test_truck():
    data = read("truck")
    rows = [r for r in data["rows"] if r["box_share"] > 0]
    assert len(rows) == data["eligible"] == 557
    for name, value in data["stats"].items():
        assert sum(r[name] for r in rows) / len(rows) == pytest.approx(value)
