"""Train a separate whole-photo material classifier on Open Images only."""

import json
import time
from pathlib import Path

import cv2
import numpy as np
import torch
from sklearn.linear_model import LogisticRegression
from torch import nn
from torchvision.models import MobileNet_V3_Large_Weights, mobilenet_v3_large

from scripts.external import photos
from training.sources import labels


class Material(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = mobilenet_v3_large(weights=MobileNet_V3_Large_Weights.DEFAULT)
        self.encoder.classifier = nn.Identity()
        self.head = nn.Linear(960, 1)
        self.register_buffer(
            "mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
        )
        self.register_buffer(
            "std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
        )

    def forward(self, x):
        return self.head(self.encoder((x - self.mean) / self.std))


def batch(images):
    return (
        torch.tensor(
            np.stack(
                [
                    cv2.resize(x, (224, 224), interpolation=cv2.INTER_AREA)
                    for x in images
                ]
            ),
            device="cuda",
        )
        .permute(0, 3, 1, 2)
        .float()
        / 255
    )


@torch.no_grad()
def main():
    start = time.perf_counter()
    net = Material().cuda().eval()
    rows = json.loads(Path("results/sources.json").read_text())

    def data(split):
        subset = [r for r in rows if r["split"] == split]
        x = batch(
            [cv2.imread("runs/oi/" + r["id"] + ".jpg")[:, :, ::-1] for r in subset]
        )
        return net.encoder((x - net.mean) / net.std).cpu().numpy(), np.array(
            [int(labels[next(iter(r["masks"].values()))] == 8) for r in subset]
        )

    train, y = data("train")
    val, v = data("val")
    models = [
        LogisticRegression(C=c, class_weight="balanced").fit(train, y)
        for c in [0.01, 0.1, 1.0]
    ]
    clf = max(models, key=lambda m: m.score(val, v))
    net.head.weight.copy_(torch.tensor(clf.coef_))
    net.head.bias.copy_(torch.tensor(clf.intercept_))
    torch.onnx.export(
        net.cpu(),
        torch.zeros(1, 3, 224, 224),
        "runs/release/material.onnx",
        opset_version=17,
        dynamo=False,
        input_names=["images"],
    )
    net.cuda()
    result = {
        "train": len(y),
        "dev": len(v),
        "C": clf.C,
        "dev_accuracy": clf.score(val, v),
        "train_export_seconds": time.perf_counter() - start,
    }
    counts = {}
    buf = []
    for label, image in photos():
        buf.append((label, image))
        if len(buf) == 32:
            evaluate(net, buf, counts)
            buf = []
    if buf:
        evaluate(net, buf, counts)
    result["external"] = counts
    result["accuracy"] = sum(r["correct"] for r in counts.values()) / sum(
        r["n"] for r in counts.values()
    )
    result["seconds"] = time.perf_counter() - start
    print(result)
    Path("results/material.json").write_text(json.dumps(result, indent=2))


def evaluate(net, buf, counts):
    scores = net(batch([x for _, x in buf])).flatten().cpu().numpy()
    for (label, _), logit in zip(buf, scores):
        row = counts.setdefault(label, {"correct": 0, "n": 0})
        row["n"] += 1
        row["correct"] += int((logit >= 0) == (label == "Food Organics"))


if __name__ == "__main__":
    main()
