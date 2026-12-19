"""Paired test of the frozen ONNX exports, with masks from the exact same crops."""

import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFont

from training.refine_data import work

sample = "non-organic-2024-04-19"


def load(path, sha):
    assert hashlib.sha256(path.read_bytes()).hexdigest() == sha
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return ort.InferenceSession(
        str(path), sess_options=options, providers=["CPUExecutionProvider"]
    )


def measure(mask, gt):
    target = gt == 2
    other = mask == 2
    total = int((mask > 0).sum())
    return {
        "score": 100 * int(other.sum()) / total if total else None,
        "inter": int((target & other).sum()),
        "union": int((target | other).sum()),
        "background": int(((gt == 0) & (mask > 0)).sum()),
        "bg_total": int((gt == 0).sum()),
        "wet_inter": int(((gt == 1) & (mask == 1)).sum()),
        "wet_union": int(((gt == 1) | (mask == 1)).sum()),
    }


def summary(rows, name):
    valid = [r for r in rows if r["truth"] >= 0]
    errors = [
        abs(r["truth"] - r[name]["score"]) if r[name]["score"] is not None else 100
        for r in valid
    ]

    def total(k):
        return sum(r[name][k] for r in rows)

    return {
        "mae": float(np.mean(errors)),
        "nonempty": len(valid),
        "scored": sum(r[name]["score"] is not None for r in valid),
        "empty": len(rows) - len(valid),
        "false_scores": sum(
            r["truth"] < 0 and r[name]["score"] is not None for r in rows
        ),
        "iou": total("inter") / total("union"),
        "wet_iou": total("wet_inter") / total("wet_union"),
        "background_rate": total("background") / total("bg_total"),
    }


def overlay(photo, mask):
    colors = np.array([[0, 0, 0], [10, 189, 126], [255, 96, 18]], np.uint8)
    labels = cv2.resize(mask, (640, 640), interpolation=cv2.INTER_NEAREST)
    out = cv2.addWeighted(photo, 0.45, colors[labels], 0.55, 0)
    out[labels == 0] = photo[labels == 0]
    return Image.fromarray(out)


def figure(photo, gt, masks, row):
    canvas = Image.new("RGB", (1504, 656), "#fafaf8")
    draw = ImageDraw.Draw(canvas)

    def line(x, y, s, size):
        draw.text((x, y), s, font=ImageFont.truetype("arial.ttf", size), fill="#162724")

    line(24, 16, "Wet bin    /    19 April 2024", 30)
    line(
        770,
        21,
        "Green = organic      Orange = contamination      Clear = background",
        21,
    )
    for i, (title, mask, value) in enumerate(
        [
            ("Before", masks["before"], row["before"]["score"]),
            ("After", masks["after"], row["after"]["score"]),
            ("Human annotation", gt, row["truth"]),
        ]
    ):
        x = 24 + 488 * i
        label = "No score" if value is None else f"{value:.1f}%"
        line(x, 68, title + "   " + label, 28)
        canvas.paste(overlay(photo, mask).resize((480, 480)), (x, 114))
    line(
        24,
        611,
        "TU Wien  /  Florian Wolling and Gabor Pal  /  CC BY 4.0  /  Cropped overlays  /  doi.org/10.48436/27k90-dvw73",
        19,
    )
    canvas.save("results/comparison.png")


def main():
    choice = json.loads((work / "choice.json").read_text())
    old = json.loads(Path("results/specialist.json").read_text())["choice"]
    nets = {
        "before": load(Path("runs/release/wet.onnx"), old["sha256"]),
        "after": load(work / "refined.onnx", choice["sha256"]),
    }
    manifest = json.loads((work / "manifest.json").read_text())
    rows = []
    for item in manifest:
        if item["role"] != "test":
            continue
        key = item["key"]
        with np.load(work / (key + ".npz")) as f:
            photo, gt = f["photo"], f["mask"]
            row = {"key": key, "truth": float(f["truth"])}
        x = (
            cv2.resize(photo, (320, 320), interpolation=cv2.INTER_AREA)
            .transpose(2, 0, 1)[None]
            .astype(np.float32)
            / 255
        )
        masks = {}
        for name, net in nets.items():
            out = net.run(None, {"images": x})[0][0]
            pred = out.argmax(0).astype(np.uint8)
            if name == "before":
                a, b, c = out
                pred = np.where(np.logaddexp(a, b) <= c, 2, b > a).astype(np.uint8)
            masks[name] = pred
            row[name] = measure(pred, gt)
        if key == sample:
            print(row)
            figure(photo, gt, masks, row)
        rows.append(row)
    assert len(rows) == 53
    stats = {name: summary(rows, name) for name in nets}
    print(stats)
    result = {
        "choice": choice,
        "baseline": old["sha256"],
        "summary": stats,
        "rows": rows,
        "manifest": manifest,
    }
    Path("results/refined.json").write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
