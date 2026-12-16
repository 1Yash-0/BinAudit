"""Compare both classifiers on the exact same RealWaste crops."""

import json
from pathlib import Path
import numpy as np
import cv2
from scripts.quantize_scan import build, load, root, hashlib
from scripts.external import photos


def session(path):
    return load(path, hashlib.sha256(path.read_bytes()).hexdigest())


nets = [session(root / "material.onnx"), session(build("material", "half"))]
counts = {}
for name, image in photos():
    x = (
        cv2.resize(image, (224, 224), interpolation=cv2.INTER_AREA).astype(np.float32)
        / 255
    )
    a, b = [
        n.run(None, {"images": x.transpose(2, 0, 1)[None]})[0].item() >= 0 for n in nets
    ]
    group = counts.setdefault(name, dict(n=0, original=0, half=0, changes=0))
    group["n"] += 1
    group["changes"] += int(a != b)
    group["original"] += int(a == (name == "Food Organics"))
    group["half"] += int(b == (name == "Food Organics"))
print(counts)
Path("results/material-half.json").write_text(json.dumps(counts, indent=2))
