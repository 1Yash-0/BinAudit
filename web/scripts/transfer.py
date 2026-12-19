"""Out-of-source tests restricted to pixels with documented labels."""

import hashlib
import json
import zipfile
from pathlib import Path

import cv2
import numpy as np
import torch

from training.pyramid import Pyramid, work


def india():
    with zipfile.ZipFile("data/raw/DSWD.zip") as z:
        for row in json.loads(Path("data/dwsd_assets.json").read_text())["assets"]:
            if row["publisher_split"] != "Test":
                continue

            def read(key, flag):
                return cv2.imdecode(
                    np.frombuffer(z.read(row[key]["member"]), np.uint8), flag
                )

            mask = read("mask", 0)
            yield (
                read("image", 1),
                np.where((mask > 0) & (mask < 15), 2, 0).astype(np.uint8),
            )


def reciclai():
    path = Path("runs/reciclai.zip")
    assert (
        hashlib.md5(path.read_bytes()).hexdigest() == "69004e5adfba5c700ccd54a89b4d1b3a"
    )
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            if "/test/images/" not in n or not n.endswith(".jpg"):
                continue
            lines = (
                z.read(n.replace("/images/", "/labels/")[:-4] + ".txt")
                .decode()
                .splitlines()
            )
            im = cv2.imdecode(np.frombuffer(z.read(n), np.uint8), 1)
            h, w = im.shape[:2]
            mask = np.zeros((h, w), np.uint8)
            for line in lines:
                parts = line.split()
                if not parts or parts[0] not in ("1", "2", "3", "6"):
                    continue
                pts = np.array(parts[1:], float).reshape(-1, 2) * [w, h]
                cv2.fillPoly(mask, [pts.astype(np.int32)], 1 if parts[0] == "2" else 2)
            if mask.any():
                yield im, mask


@torch.no_grad()
def main(mirror=False):
    models = {}
    for k in ["pyramid"] if mirror else ["pyramid", "joint"]:
        net = Pyramid()
        net.load_state_dict(
            torch.load(work / (k + ".pt"), weights_only=True, map_location="cpu")
        )
        models[k] = net.eval().cuda()
    results = {}
    for name, gen in [("DWSD", india), ("ReciclAI", reciclai)]:
        xs, ys = [], []
        for im, mask in gen():
            h, w = mask.shape
            s = min(h, w)
            a, b = (h - s) // 2, (w - s) // 2
            y = cv2.resize(
                mask[a : a + s, b : b + s], (80, 80), interpolation=cv2.INTER_NEAREST
            )
            if y.any():
                xs.append(
                    cv2.resize(
                        im[a : a + s, b : b + s],
                        (320, 320),
                        interpolation=cv2.INTER_AREA,
                    )[:, :, ::-1]
                )
                ys.append(y)
        y = np.stack(ys)
        results[name] = {"n": len(xs)}
        for k, model in models.items():
            pred = []
            for i in range(0, len(xs), 24):
                x = (
                    torch.tensor(np.stack(xs[i : i + 24]), device="cuda")
                    .permute(0, 3, 1, 2)
                    .float()
                    / 255
                )
                out = model(x)
                if mirror:
                    out += model(x.flip([-1])).flip([-1])
                pred.extend(out.argmax(1).cpu().numpy())
            pr = np.stack(pred)
            results[name][k] = {
                str(c): {
                    "pixels": int((y == c).sum()),
                    "recall": float((pr[y == c] == c).mean()),
                }
                for c in (1, 2)
                if (y == c).any()
            }
        print(name, results[name], flush=True)
    Path(
        "results/mirror_transfer.json" if mirror else "results/transfer.json"
    ).write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    import sys

    main("--mirror" in sys.argv)
