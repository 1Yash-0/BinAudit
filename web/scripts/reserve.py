"""Preselect unseen photos from test dates. Exclude existing and near-identical crops."""

import json
from pathlib import Path

from scripts import more_wet


def select(archive):
    rows = json.loads(Path("results/refined.json").read_text())["manifest"]
    used = {r["name"] for r in rows}
    days = {r["date"] for r in rows if r["role"] == "test"}
    chosen = []
    for kind, limit in [("organic", 10), ("non-organic", 22)]:
        for n in sorted(archive.namelist(), reverse=True):
            day = Path(n).name[:10]
            if (
                "/images/" + kind + "/" in n
                and day in days
                and n not in used
                and n.endswith(".png")
            ):
                chosen.append(n)
                days.remove(day)
                limit -= 1
                if not limit:
                    break
    Path("results/reserved.json").write_text(json.dumps(chosen, indent=2))
    return chosen


if __name__ == "__main__":
    more_wet.extra = select
    more_wet.main()
