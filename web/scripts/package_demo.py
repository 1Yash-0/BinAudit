"""Assemble the browser app using the frozen checkpoint and demo pool."""

import json
import shutil
from pathlib import Path

import cv2

from binaudit.classes import CLASS_TO_STREAM
from scripts.benchmark import root, streams, session, predict, score, digest

output = Path("runs/release")
output.mkdir(exist_ok=True)
config = json.loads(Path("results/freeze.json").read_text())
mode = config["winner"]
assert digest(mode) == config["dev"][mode]["sha256"]
net = session(mode)
rows = []
for row in json.loads((root / "demo/scenes.json").read_text()):
    image = root / "demo/images" / (row["key"] + ".jpg")
    preds = predict(net, cv2.resize(cv2.imread(str(image)), (320, 320)))
    target = row["stream"]
    value = score(preds, target, config["threshold"])
    if value is None:
        continue
    wrong = [
        c
        for conf, c, m in preds
        if conf >= config["threshold"] and CLASS_TO_STREAM[c] != target
    ]
    rows.append(
        dict(bin=streams.index(target), score=value, wrong=wrong, key=row["key"])
    )
    if target == "dry":
        band = int(row["key"].split("_")[2])
        shutil.copyfile(image, output / f"sample{[4, 1, 0, 2, 3][band]}.jpg")
metrics = json.loads(Path("results/benchmark.json").read_text())[mode]
evidence = (
    f"On {metrics['scenes']} synthetic scenes, mean absolute error was {metrics['mae']:.1f} percentage points. "
    f"The model scored {metrics['false_scores']} of {metrics['negatives']} empty controls incorrectly. "
    "Real hostel-bin accuracy is unknown."
)
(output / "demo.json").write_text(json.dumps(dict(rows=rows, evidence=evidence)))
shutil.copyfile(root / f"{mode}.onnx", output / "model.onnx")
for path in [
    "app/index.html",
    "app/audit.js",
    "LICENSE",
    "results/benchmark.json",
    "results/sources.json",
]:
    shutil.copy(path, output)
for name in [
    "ort.wasm.min.js",
    "ort-wasm-simd-threaded.wasm",
    "ort-wasm-simd-threaded.mjs",
]:
    shutil.copy(Path("runs/web/node_modules/onnxruntime-web/dist") / name, output)
print(evidence)
print(rows[:5])
