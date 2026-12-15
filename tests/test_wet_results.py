"""Check published measurements independently of the model runtime."""

import json
import statistics
from pathlib import Path

import pytest


def test_separate_dates():
    pilot = json.loads(Path("results/wet.json").read_text())
    study = json.loads(Path("results/specialist.json").read_text())
    dates = [Path(n).name[:10] for n in pilot["files"]]
    dates.extend(Path(r["file"]).name[:10] for r in study["manifest"])
    assert len(dates) == len(set(dates)) == 62
    assert {r["key"][-10:] for r in study["rows"]} == {
        Path(r["file"]).name[:10] for r in study["manifest"] if r["split"] == "test"
    }
    for a in study["manifest"]:
        for b in study["manifest"]:
            if a["split"] != b["split"]:
                assert (int(a["phash"], 16) ^ int(b["phash"], 16)).bit_count() > 7


@pytest.mark.parametrize("file", ["wet", "specialist"])
def test_area_and_abstentions(file):
    data = json.loads(Path(f"results/{file}.json").read_text())
    full = [r for r in data["rows"] if r["truth"] is not None]
    empty = [r for r in data["rows"] if r["truth"] is None]
    for model, m in data["summary"].items():
        errors = [100 if r[model] is None else abs(r[model] - r["truth"]) for r in full]
        assert statistics.mean(errors) == pytest.approx(m["mae"])
        assert len(full) == m["n"]
        assert m["scored"] == sum(r[model] is not None for r in full)
        assert m["false_scores"] == sum(r[model] is not None for r in empty)
        assert m["flagged"] == sum(r["truth"] > 0 and (r[model] or 0) > 0 for r in full)


def test_extra_dates():
    challenge = json.loads(Path("results/challenge.json").read_text())
    pilot = json.loads(Path("results/wet.json").read_text())
    study = json.loads(Path("results/specialist.json").read_text())
    used = {Path(n).name[:10] for n in pilot["files"]}
    used.update(Path(r["file"]).name[:10] for r in study["manifest"])
    rows = challenge["rows"]
    dates = {r["key"][-10:] for r in rows}
    assert len(rows) == len(dates) == 19 and not dates & used
    assert all(r["truth"] > 0 and r["distance"] > 7 for r in rows)
    for name, summary in challenge["summary"].items():
        errors = [
            abs(r["truth"] - r[name]) if r[name] is not None else 100 for r in rows
        ]
        assert statistics.mean(errors) == pytest.approx(summary["mae"])
        assert summary["flagged"] == sum((r[name] or 0) > 0 for r in rows)
        assert summary["iou"] == pytest.approx(
            sum(r[name + "_intersection"] for r in rows)
            / sum(r[name + "_union"] for r in rows)
        )


def test_material_summary():
    result = json.loads(Path("results/material.json").read_text())
    external = result["external"]
    assert {k: r["n"] for k, r in external.items()} == {
        "Cardboard": 461,
        "Glass": 420,
        "Food Organics": 411,
    }
    assert result["accuracy"] == pytest.approx(
        sum(r["correct"] for r in external.values()) / 1292
    )
