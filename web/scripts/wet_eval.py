"""External wet-bin evaluation only. No fitting or selection on these pilot dates."""

import json
import zipfile
from pathlib import Path

import cv2
import numpy as np

from scripts.benchmark import CLASS_TO_STREAM, digest, predict, score, session
from scripts.tuw_subset import folder, selection, tail

out = Path("runs/release")
config = json.loads(Path("results/freeze.json").read_text())
nets = {name: session(name) for name in ("real", "mixed")}
for name in nets:
    assert digest(name) == config["dev"][name]["sha256"]
threshold = config["threshold"]


def crop(path):
    image = cv2.imread(str(path))
    h, w = image.shape[:2]
    side = min(h, w)
    return image[(h - side) // 2 : (h + side) // 2, (w - side) // 2 : (w + side) // 2]


def overlay(image, labels, key):
    colors = np.array([[0, 0, 0], [100, 185, 12], [24, 96, 255]], dtype=np.uint8)
    mask = cv2.resize(labels, (640, 640), interpolation=cv2.INTER_NEAREST)
    result = cv2.addWeighted(image, 0.45, colors[mask], 0.55, 0)
    result[mask == 0] = image[mask == 0]
    assert cv2.imwrite(str(out / (key + ".jpg")), result)


def pair(key):
    image = cv2.resize(
        crop(folder / (key + "-images.png")), (640, 640), interpolation=cv2.INTER_AREA
    )
    mask = crop(folder / (key + "-masks.png"))
    labels = np.zeros(mask.shape[:2], np.uint8)
    labels[(mask == [112, 224, 131]).all(2)] = 1
    labels[(mask == [94, 53, 255]).all(2)] = 2
    assert np.all((labels > 0) | (mask == 0).all(2))
    total = np.count_nonzero(labels)
    truth = 100 * np.count_nonzero(labels == 2) / total if total else None
    return image, labels, truth


def evaluate(key):
    image, labels, truth = pair(key)
    overlay(image, labels, key + "-reference")
    row = {"key": key, "truth": truth}
    for name, net in nets.items():
        preds = predict(
            net, cv2.resize(image, (320, 320), interpolation=cv2.INTER_AREA)
        )
        row[name] = score(preds, "wet", threshold)
        detected = np.zeros((80, 80), np.uint8)
        for conf, category, region in preds:
            if conf >= threshold:
                detected[region & (detected == 0)] = (
                    1 if CLASS_TO_STREAM[category] == "wet" else 2
                )
        overlay(image, detected, key + "-" + name)
    return row


def metrics(rows, name):
    full = [r for r in rows if r["truth"] is not None]
    errors = [abs(r[name] - r["truth"]) if r[name] is not None else 100 for r in full]
    scored = [abs(r[name] - r["truth"]) for r in full if r[name] is not None]
    samples = np.random.default_rng(42).choice(errors, (10000, len(errors)))
    return {
        "contaminated": sum(r["truth"] > 0 for r in full),
        "flagged": sum(r["truth"] > 0 and (r[name] or 0) > 0 for r in full),
        "false_alerts": sum(r["truth"] == 0 and (r[name] or 0) > 0 for r in full),
        "n": len(full),
        "scored": len(scored),
        "mae": float(np.mean(errors)),
        "interval": np.percentile(samples.mean(1), [2.5, 97.5]).tolist(),
        "scored_mae": float(np.mean(scored)) if scored else None,
        "empty": len(rows) - len(full),
        "false_scores": sum(r[name] is not None and r["truth"] is None for r in rows),
    }


def main():
    names = list(selection(zipfile.ZipFile(tail)))[::2]
    rows = [evaluate(Path(n).parent.name + "-" + Path(n).name[:10]) for n in names]
    for row in rows:
        row["zero"] = 0.0 if row["truth"] is not None else None
    summary = {name: metrics(rows, name) for name in [*nets, "zero"]}
    print(summary)
    result = {
        "source": "https://doi.org/10.48436/27k90-dvw73",
        "credit": "Florian Wolling and Gabor Pal, CC BY 4.0, cropped and overlaid",
        "files": names,
        "summary": summary,
        "rows": rows,
    }
    for path in [Path("results"), out]:
        (path / "wet.json").write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
