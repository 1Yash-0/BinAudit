"""Frozen PackWISE v2 publisher test. Evaluate packaging pixels separately from occupancy."""

import json, zipfile, hashlib
from pathlib import Path
import cv2
import numpy as np
from pycocotools import mask as coco
from scripts.compare_wet import load

archive = Path("runs/packwise.zip")
model = json.loads(Path("results/pyramid.json").read_text())["sha256"]
net = load(Path("runs/release/pyramid.onnx"), model)
skip = {"undefined", "wood", "tissue", "textile"}
rows = []
with zipfile.ZipFile(archive) as z:
    data = json.loads(z.read("data/test.json"))
    keep = {r["id"] for r in data["categories"] if r["name"] not in skip}
    for item in data["images"]:
        ann = [
            r["segmentation"]
            for r in data["annotations"]
            if r["image_id"] == item["id"] and r["category_id"] in keep
        ]
        if not ann:
            continue
        mask = coco.decode(coco.merge(ann))
        assert mask.shape == (4096, 4096)
        gt = cv2.resize(mask, (80, 80), interpolation=cv2.INTER_NEAREST_EXACT) > 0
        if not gt.any():
            continue
        rgb = cv2.imdecode(
            np.frombuffer(z.read("data/test/" + item["file_name"]), np.uint8), 1
        )
        x = (
            cv2.resize(rgb, (320, 320), interpolation=cv2.INTER_AREA)[:, :, ::-1]
            .transpose(2, 0, 1)[None]
            .astype(np.float32)
            / 255
        )
        a = net.run(None, {"images": x})[0][0]
        b = net.run(None, {"images": x[:, :, :, ::-1].copy()})[0][0][:, :, ::-1]
        row = dict(id=item["id"], pixels=int(gt.sum()))
        for name, out in [("single", a), ("mirror", a + b)]:
            row[name] = int((out.argmax(0)[gt] == 2).sum())
        rows.append(row)
summary = {
    k: sum(r[k] for r in rows) / sum(r["pixels"] for r in rows)
    for k in ("single", "mirror")
}
print(len(rows), summary)
Path("results/packwise.json").write_text(
    json.dumps(
        dict(
            archive=hashlib.sha256(archive.read_bytes()).hexdigest(),
            model=model,
            excluded=sorted(skip),
            total=len(data["images"]),
            recall=summary,
            rows=rows,
        ),
        indent=2,
    )
)
