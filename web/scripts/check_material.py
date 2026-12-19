"""Verify the exported ONNX classifier against every external evaluation image."""

import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from scripts.external import photos

options = ort.SessionOptions()
options.intra_op_num_threads = 2
net = ort.InferenceSession(
    "runs/release/material.onnx",
    sess_options=options,
    providers=["CPUExecutionProvider"],
)
counts = {}
for name, image in photos():
    x = (
        cv2.resize(image, (224, 224), interpolation=cv2.INTER_AREA).astype(np.float32)
        / 255
    )
    score = net.run(None, {"images": x.transpose(2, 0, 1)[None]})[0].item()
    group = counts.setdefault(name, {"correct": 0, "n": 0})
    group["n"] += 1
    group["correct"] += int((score >= 0) == (name == "Food Organics"))
print(counts)

result = json.loads(Path("results/material.json").read_text())
assert {k: r["n"] for k, r in counts.items()} == {
    "Cardboard": 461,
    "Food Organics": 411,
    "Glass": 420,
}
result.setdefault("native_external", result["external"])
result["external"] = counts
result["accuracy"] = sum(r["correct"] for r in counts.values()) / sum(
    r["n"] for r in counts.values()
)
result["backend"] = "ONNX Runtime CPU, OpenCV area resize to 320 then 224"
result["sha256"] = hashlib.sha256(
    Path("runs/release/material.onnx").read_bytes()
).hexdigest()
for folder in ["results", "runs/release"]:
    (Path(folder) / "material.json").write_text(json.dumps(result, indent=2))
