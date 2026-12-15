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
