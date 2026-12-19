"""External pointing task only. Compare peak non-organic pixel against KITTI boxes."""

import json
import zipfile
from pathlib import Path

import cv2
import numpy as np

from scripts.field_gallery import networks


def main():
    nets = networks()
    del nets["original"]
    path = Path("runs/rcd-val.zip")
    if not zipfile.is_zipfile(path):
        path = Path("runs/rcd.zip")
    z = zipfile.ZipFile(path)
    files = sorted(n for n in z.namelist() if "/val/image/" in n and n.endswith(".jpg"))
    assert len(files) == 564
    rows = []
    for n in files:
        p = cv2.imdecode(np.frombuffer(z.read(n), np.uint8), cv2.IMREAD_COLOR)
        h, w = p.shape[:2]
        s = min(h, w)
        l, t = (w - s) // 2, (h - s) // 2
        crop = p[t : t + s, l : l + s]
        mask = np.zeros((h, w), np.uint8)
        label = n.replace("/image/", "/label/")[:-4] + ".txt"
        for line in z.read(label).decode().splitlines():
            parts = line.split()
            if not parts:
                continue
            assert parts[0] == "plastic_bag", parts[0]
            a, b, c, d = (round(float(v)) for v in parts[4:8])
            mask[max(0, b) : d, max(0, a) : c] = 1
        mask = mask[t : t + s, l : l + s]
        row = {
            "id": Path(n).stem,
            "box_share": float(mask.mean()),
            "center": int(mask[s // 2, s // 2]),
        }
        if mask.any():
            x = (
                cv2.resize(crop, (320, 320), interpolation=cv2.INTER_AREA)[:, :, ::-1]
                .transpose(2, 0, 1)[None]
                .astype(np.float32)
                / 255
            )
            for name, net in nets.items():
                a, b, c = net.run(None, {"images": x})[0][0]
                y, u = np.unravel_index(np.argmax(c - np.logaddexp(a, b)), c.shape)
                row[name] = int(mask[int((y + 0.5) * s / 80), int((u + 0.5) * s / 80)])
        rows.append(row)
    valid = [r for r in rows if r["box_share"] > 0]
    stats = {
        k: float(np.mean([r[k] for r in valid]))
        for k in ["box_share", "center", "current", "candidate"]
    }
    out = {
        "source": "https://doi.org/10.5281/zenodo.8248169",
        "frames": len(rows),
        "eligible": len(valid),
        "stats": stats,
        "rows": rows,
    }
    print(len(rows), len(valid), stats)
    Path("results/truck.json").write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
