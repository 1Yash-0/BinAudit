"""Score the locked candidate and build offline, on-demand gallery assets."""

import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from scripts.compare_wet import load, measure, overlay, summary
from scripts.more_wet import key
from training.refine_data import prepare, work

release = Path("runs/release")
gallery = release / "gallery"
baseline = json.loads(Path("results/refined.json").read_text())
choice = json.loads(Path("results/pyramid.json").read_text())


def fresh():
    reserved = Path("results/reserved.json")
    assert hashlib.sha256(reserved.read_bytes()).hexdigest() == choice["reserve_hash"]
    prior = baseline["manifest"]
    hashes = [int(r["phash"], 16) for r in prior]
    dates = {r["date"] for r in prior if r["role"] == "test"}
    accepted = []
    excluded = []
    for n in json.loads(reserved.read_text()):
        date = Path(n).name[:10]
        assert date in dates and n not in {r["name"] for r in prior}
        row = {"key": key(n), "date": date, "name": n}
        prepare(row)
        with np.load(work / (key(n) + ".npz")) as f:
            h = int(str(f["phash"]), 16)
        row["distance"] = min((h ^ other).bit_count() for other in hashes)
        if row["distance"] <= 7:
            excluded.append(row)
            continue
        hashes.append(h)
        accepted.append(row)
    return accepted, excluded


def networks():
    pyramid = load(work / "pyramid.onnx", choice["sha256"])
    return {
        "original": load(release / "wet.onnx", baseline["baseline"]),
        "current": load(release / "refined.onnx", baseline["choice"]["sha256"]),
        "candidate": pyramid,
        "mirror": pyramid,
    }


def evaluate(items, nets, group):
    rows = []
    for item in sorted(items, key=lambda r: r["date"]):
        stem = item["key"]
        with np.load(work / (stem + ".npz")) as f:
            photo, gt = f["photo"], f["mask"]
            row = {
                "date": item["date"],
                "key": stem,
                "truth": float(f["truth"]),
                "group": group,
            }
        x = (
            cv2.resize(photo, (320, 320), interpolation=cv2.INTER_AREA)
            .transpose(2, 0, 1)[None]
            .astype(np.float32)
            / 255
        )
        views = [Image.fromarray(photo)]
        for name, net in nets.items():
            if name == "mirror":
                out = (
                    single
                    + net.run(None, {"images": x[:, :, :, ::-1].copy()})[0][0][
                        :, :, ::-1
                    ]
                )
            else:
                out = net.run(None, {"images": x})[0][0]
                if name == "candidate":
                    single = out
            mask = out.argmax(0).astype(np.uint8)
            if name == "original":
                a, b, c = out
                mask = np.where(np.logaddexp(a, b) <= c, 2, b > a).astype(np.uint8)
            row[name] = measure(mask, gt)
            views.append(overlay(photo, mask))
        views.append(overlay(photo, gt))
        if group == "replay":
            ref = next(r for r in baseline["rows"] if r["key"] == stem)
            assert row["current"] == ref["after"] and row["original"] == ref["before"]
        sprite = Image.new("RGB", (6 * 416, 416))
        for j, view in enumerate(views):
            sprite.paste(view.resize((416, 416)), (416 * j, 0))
        row["image"] = f"gallery/{group}-{item['date']}.webp"
        sprite.save(release / row["image"], quality=84)
        rows.append(row)
    return rows


def main():
    gallery.mkdir(exist_ok=True)
    items, excluded = fresh()
    nets = networks()
    out = {"included": items, "excluded": excluded, "choice": choice}
    for group, inputs in [
        ("fresh", items),
        ("replay", [r for r in baseline["manifest"] if r["role"] == "test"]),
    ]:
        rows = evaluate(inputs, nets, group)
        stats = {k: summary(rows, k) for k in nets}
        print(group, len(rows), stats, flush=True)
        out[group] = {"rows": rows, "stats": stats}
    for folder in (Path("results"), release):
        (folder / "gallery.json").write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
