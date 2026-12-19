"""Select a flip ensemble on development only. Do not optimize on replay data."""

import json
from pathlib import Path
import torch
from training.pyramid import Pyramid, batch, work


@torch.no_grad()
def main():
    net = Pyramid().cuda().eval()
    net.load_state_dict(torch.load(work / "pyramid.pt", weights_only=True))
    rows = json.loads(Path("results/refined.json").read_text())["manifest"]
    x, y = batch(rows, "dev")

    def metrics(pred):
        iou = [
            float(((pred == c) & (y == c)).sum() / ((pred == c) | (y == c)).sum())
            for c in (1, 2)
        ]

        def score(z):
            return (z == 2).sum((1, 2)) * 100 / (z > 0).sum((1, 2)).clamp(min=1)

        err = torch.where((pred > 0).any((1, 2)), (score(pred) - score(y)).abs(), 100.0)
        return dict(organic=iou[0], contaminant=iou[1], mae=float(err.mean()))

    raw = net(x)
    report = {"single": metrics(raw.argmax(1))}
    for name, dims in [("mirror", [-1]), ("vertical", [-2]), ("rotate", [-1, -2])]:
        report[name] = metrics((raw + net(x.flip(dims)).flip(dims)).argmax(1))
    gallery = json.loads(Path("results/gallery.json").read_text())
    for group in ("fresh", "replay"):
        rows = [
            dict(r, role="verify") for r in gallery[group]["rows"] if r["truth"] >= 0
        ]
        x, y = batch(rows, "verify")

        def predict(x):
            return torch.cat([net(chunk) for chunk in x.split(8)])

        raw = predict(x)
        merged = raw + predict(x.flip([-1])).flip([-1])
        report[group] = {
            "n": len(rows),
            "single": metrics(raw.argmax(1)),
            "mirror": metrics(merged.argmax(1)),
        }
    print(report)
    Path("results/views.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
