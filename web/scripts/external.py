"""Recover complete RealWaste classes from the UCI ZIP. Evaluate only frozen models."""

import json
import struct
import zlib
from pathlib import Path

import cv2
import numpy as np
import torch

from training.wet import WetNet, classify, device, root


def photos():
    with open("runs/realwaste.zip", "rb") as f:
        while h := f.read(30):
            assert h[:4] == b"PK\x03\x04"
            crc, length, size, n, e = struct.unpack_from("<IIIHH", h, 14)
            name = f.read(n).decode()
            if "/Metal/" in name:
                break
            f.seek(e, 1)
            raw = f.read(length)
            if not name.endswith(".jpg"):
                continue
            payload = zlib.decompress(raw, -15) if h[8] == 8 else raw
            assert zlib.crc32(payload) == crc and len(payload) == size
            image = cv2.imdecode(np.frombuffer(payload, np.uint8), cv2.IMREAD_COLOR)
            yield (
                Path(name).parent.name,
                cv2.resize(image, (320, 320), interpolation=cv2.INTER_AREA)[:, :, ::-1],
            )


def model():
    net = WetNet()
    net.load_state_dict(
        torch.load(root / "best.pt", map_location=device, weights_only=True)
    )
    return net.eval().to(device)


def predict(net, images, augmented):
    x = torch.tensor(np.stack(images), device=device).float().permute(0, 3, 1, 2) / 255
    with torch.no_grad():
        out = net(x)
        if augmented:
            out = (
                out
                + net(x.flip(3)).flip(3)
                + net(x.flip(2)).flip(2)
                + net(x.flip((2, 3))).flip((2, 3))
            ) / 4
    return classify(out, 0.5)


def main():
    net = model()
    groups = {"Cardboard": [], "Food Organics": [], "Glass": []}
    for label, image in photos():
        groups[label].append(image)
    assert [len(v) for v in groups.values()] == [461, 411, 420]
    results = {}
    for mode in ["original", "flip_average"]:
        results[mode] = {}
        for label, images in groups.items():
            counts = [0, 0, 0]
            for i in range(0, len(images), 32):
                for mask in predict(net, images[i : i + 32], mode == "flip_average"):
                    _, food, other = np.bincount(mask.flatten(), minlength=3)
                    counts[0 if food == other else 1 if food > other else 2] += 1
            results[mode][label] = {
                "abstain": counts[0],
                "organic": counts[1],
                "nonorganic": counts[2],
                "correct": counts[1 if label == "Food Organics" else 2],
                "n": len(images),
            }
    print(results)
    Path("results/external.json").write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
