"""Small wet-only segmentation experiment with a chronological holdout."""

import hashlib
import json
import time
import zipfile
from pathlib import Path

import cv2
import imagehash
import numpy as np
import onnxruntime as ort
import torch
from PIL import Image
from torch import nn
from torch.nn import functional as F
from torchvision.models import ResNet18_Weights, resnet18

from scripts import wet_eval as ev
from scripts.wet_split import names, split

root = Path("runs/tuw")
device = "cuda" if torch.cuda.is_available() else "cpu"


class WetNet(nn.Module):
    """Fuse three scales from a frozen ResNet with a small trainable pixel classifier."""

    def __init__(self):
        super().__init__()
        base = resnet18(weights=ResNet18_Weights.DEFAULT)
        self.stem = nn.Sequential(*list(base.children())[:5])
        self.mid = base.layer2
        self.deep = base.layer3
        self.requires_grad_(False)
        self.head = nn.Sequential(
            nn.Conv2d(448, 64, 1),
            nn.BatchNorm2d(64),
            nn.ReLU(),
            nn.Dropout2d(0.15),
            nn.Conv2d(64, 3, 1),
        )
        self.register_buffer(
            "mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
        )
        self.register_buffer(
            "std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
        )

    def forward(self, x):
        a = self.stem((x - self.mean) / self.std)
        b = self.mid(a)
        c = self.deep(b)
        return self.head(
            torch.cat(
                [
                    a,
                    F.interpolate(b, scale_factor=2, mode="bilinear"),
                    F.interpolate(c, scale_factor=4, mode="bilinear"),
                ],
                1,
            )
        )


def load():
    groups = {s: [] for s in ("train", "dev", "test")}
    hashes = []
    manifest = []
    for name in list(names(zipfile.ZipFile(ev.tail)))[::2]:
        date = Path(name).name[:10]
        key = Path(name).parent.name + "-" + date
        group = split(date)
        photo, mask, truth = ev.pair(key)
        fingerprint = imagehash.phash(Image.fromarray(photo[:, :, ::-1]))
        for other, prior in hashes:
            if prior != group:
                assert fingerprint - other > 7, (key, prior)
        hashes.append((fingerprint, group))
        image = cv2.resize(photo, (320, 320), interpolation=cv2.INTER_AREA)
        tensor = image[:, :, ::-1].transpose(2, 0, 1).astype(np.float32) / 255
        target = cv2.resize(mask, (80, 80), interpolation=cv2.INTER_NEAREST)
        groups[group].append((tensor, target, truth, key))
        manifest.append({"file": name, "split": group, "phash": str(fingerprint)})
    return groups, manifest


def classify(output, threshold):
    prob = output.softmax(1)
    labels = prob[:, :2].argmax(1)
    labels[prob[:, 2] >= threshold] = 2
    return labels.cpu().numpy().astype(np.uint8)


def area(mask):
    count = np.count_nonzero(mask)
    return 100 * np.count_nonzero(mask == 2) / count if count else None


def fit(groups):
    model = WetNet().to(device).eval()
    opt = torch.optim.AdamW(model.head.parameters(), lr=0.002)
    train = groups["train"]
    x = torch.tensor(np.stack([r[0] for r in train]), device=device)
    y = torch.tensor(np.stack([r[1] for r in train]), device=device, dtype=torch.long)
    val = torch.tensor(np.stack([r[0] for r in groups["dev"]]), device=device)
    weights = torch.tensor([1.0, 1.0, 5.0], device=device)
    best = float("inf")
    for epoch in range(1, 21):
        model.head.train()
        for indices in torch.randperm(len(train)).split(4):
            a, b = x[indices], y[indices]
            k = int(torch.randint(4, ()).item())
            a, b = torch.rot90(a, k, (2, 3)), torch.rot90(b, k, (1, 2))
            if torch.rand(()) < 0.5:
                a, b = a.flip(3), b.flip(2)
            opt.zero_grad()
            loss = F.cross_entropy(model(a), b, weight=weights)
            loss.backward()
            opt.step()
        model.eval()
        with torch.no_grad():
            out = model(val)
            for threshold in [0.3, 0.5, 0.7]:
                pred = classify(out, threshold)
                true = np.stack([r[1] for r in groups["dev"]])
                iou = [
                    np.sum((pred == c) & (true == c))
                    / max(1, np.sum((pred == c) | (true == c)))
                    for c in (1, 2)
                ]
                errors = [
                    100 if area(m) is None else abs(area(m) - r[2])
                    for m, r in zip(pred, groups["dev"])
                ]
                cost = float(np.mean(errors) + 10 * (1 - np.mean(iou)))
                if cost < best:
                    best = cost
                    choice = {"epoch": epoch, "threshold": threshold, "dev_cost": cost}
                    torch.save(model.state_dict(), root / "best.pt")
    model.load_state_dict(
        torch.load(root / "best.pt", weights_only=True, map_location=device)
    )
    model.cpu().eval()
    torch.onnx.export(
        model,
        val[:1].cpu(),
        root / "wet.onnx",
        input_names=["images"],
        opset_version=17,
        dynamo=False,
    )
    choice["sha256"] = hashlib.sha256((root / "wet.onnx").read_bytes()).hexdigest()
    (root / "freeze.json").write_text(json.dumps(choice))
    return choice


def main():
    torch.manual_seed(19)
    torch.set_num_threads(3)
    groups, manifest = load()
    start = time.perf_counter()
    choice = fit(groups)
    seconds = time.perf_counter() - start
    print(choice, seconds, flush=True)
    net = ort.InferenceSession(
        str(root / "wet.onnx"), providers=["CPUExecutionProvider"]
    )
    rows = []
    for x, gt, truth, key in groups["test"]:
        output = net.run(None, {"images": x[None]})[0]
        pred = classify(torch.from_numpy(output), choice["threshold"])[0]
        row = ev.evaluate(key)
        row["specialist"] = area(pred)
        row["zero"] = 0.0
        row["intersection"] = int(np.sum((gt == 2) & (pred == 2)))
        row["union"] = int(np.sum((gt == 2) | (pred == 2)))
        ev.overlay(ev.pair(key)[0], pred, key + "-specialist")
        rows.append(row)
    summary = {name: ev.metrics(rows, name) for name in ["mixed", "specialist", "zero"]}
    iou = sum(r["intersection"] for r in rows) / max(1, sum(r["union"] for r in rows))
    result = {
        "manifest": manifest,
        "choice": choice,
        "device": device,
        "seconds": seconds,
        "rows": rows,
        "summary": summary,
        "contaminant_iou": iou,
    }
    print(summary, iou)
    for folder in (Path("results"), ev.out):
        (folder / "specialist.json").write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
