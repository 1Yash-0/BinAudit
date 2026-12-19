"""Compare two fixed inference procedures on unused dates. No checkpoint tuning."""

import json
import zipfile
from pathlib import Path

import cv2
import imagehash
import numpy as np
from PIL import Image

from scripts.challenge import challenge, source
from scripts.external import model, predict
from training.wet import area, ev


def main():
    manifest = json.loads(Path("results/specialist.json").read_text())["manifest"]
    previous = [imagehash.hex_to_hash(r["phash"]) for r in manifest]
    net = model()
    rows = []
    for n in list(challenge(zipfile.ZipFile(source.tail)))[::2]:
        key = "non-organic-" + Path(n).name[:10]
        image, mask, truth = ev.pair(key)
        h = imagehash.phash(Image.fromarray(image[:, :, ::-1]))
        distance = min(int(h - other) for other in previous)
        assert distance > 7
        previous.append(h)
        x = cv2.resize(image, (320, 320), interpolation=cv2.INTER_AREA)[:, :, ::-1]
        row = {"key": key, "truth": truth, "distance": distance, "file": n}
        target = cv2.resize(mask, (80, 80), interpolation=cv2.INTER_NEAREST) == 2
        for mode in ["original", "flip_average"]:
            pred = predict(net, [x], mode == "flip_average")[0]
            row[mode] = area(pred)
            row[mode + "_intersection"] = int(np.sum(target & (pred == 2)))
            row[mode + "_union"] = int(np.sum(target | (pred == 2)))
        rows.append(row)
    assert len(rows) == 19
    summary = {}
    for mode in ["original", "flip_average"]:
        summary[mode] = ev.metrics(rows, mode)
        summary[mode]["iou"] = sum(r[mode + "_intersection"] for r in rows) / sum(
            r[mode + "_union"] for r in rows
        )
    print(summary)
    Path("results/challenge.json").write_text(
        json.dumps({"rows": rows, "summary": summary}, indent=2)
    )


if __name__ == "__main__":
    main()
