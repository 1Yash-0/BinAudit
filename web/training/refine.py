"""Fine-tune multiscale features and select a checkpoint on six development dates."""

import hashlib
import json
import time

import cv2
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from torchvision.models import ResNet18_Weights, resnet18

from training.refine_data import manifest, work


def block(cin, cout):
    return nn.Sequential(
        nn.Conv2d(cin, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU()
    )


class Segmenter(nn.Module):
    def __init__(self):
        super().__init__()
        base = resnet18(weights=ResNet18_Weights.DEFAULT)
        self.stem = nn.Sequential(*list(base.children())[:5])
        self.mid = base.layer2
        self.deep = base.layer3
        self.stem.requires_grad_(False)
        self.decoder = nn.Sequential(block(448, 96), block(96, 48), nn.Conv2d(48, 3, 1))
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
        return self.decoder(
            torch.cat(
                [
                    a,
                    F.interpolate(b, scale_factor=2, mode="bilinear"),
                    F.interpolate(c, scale_factor=4, mode="bilinear"),
                ],
                1,
            )
        )


def batch(rows, role):
    photos, labels = [], []
    for r in rows:
        if r["role"] != role:
            continue
        with np.load(work / (r["key"] + ".npz")) as f:
            photos.append(
                cv2.resize(f["photo"], (320, 320), interpolation=cv2.INTER_AREA)
            )
            labels.append(f["mask"])
    return torch.tensor(np.stack(photos), device="cuda").permute(
        0, 3, 1, 2
    ).float() / 255, torch.tensor(np.stack(labels), device="cuda").long()


def augment(x, y):
    k = int(torch.randint(4, ()).item())
    x, y = torch.rot90(x, k, (2, 3)), torch.rot90(y, k, (1, 2))
    if torch.rand(()) < 0.5:
        x, y = x.flip(3), y.flip(2)
    scale = torch.rand(len(x), 1, 1, device=x.device) * 0.45 + 0.75
    affine = torch.eye(2, 3, device=x.device)[None] * scale
    affine[:, :, 2] = torch.rand(len(x), 2, device=x.device) * 0.24 - 0.12
    x = F.grid_sample(
        x,
        F.affine_grid(affine, x.shape, align_corners=False),
        align_corners=False,
        padding_mode="border",
    )
    y = y[:, None].float()
    y = F.grid_sample(
        y,
        F.affine_grid(affine, y.shape, align_corners=False),
        mode="nearest",
        align_corners=False,
        padding_mode="border",
    )
    return (x * (0.8 + 0.4 * torch.rand(len(x), 3, 1, 1, device=x.device))).clamp(
        0, 1
    ), y[:, 0].long()


def fit():
    rows = manifest()
    x, y = batch(rows, "train")
    val, gt = batch(rows, "dev")
    assert len(x) >= 54 and len(val) == 6
    start = time.perf_counter()
    torch.manual_seed(83)
    torch.set_num_threads(3)
    net = Segmenter().cuda()
    opt = torch.optim.AdamW(
        [
            {"params": net.mid.parameters(), "lr": 0.00008},
            {"params": net.deep.parameters(), "lr": 0.00018},
            {"params": net.decoder.parameters(), "lr": 0.0015},
        ]
    )
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 48)
    weights = x.new_tensor([0.6, 1.0, 2.0])
    best = -1
    for epoch in range(1, 49):
        net.train()
        net.stem.eval()
        for idx in torch.randperm(len(x)).split(8):
            a, b = augment(x[idx], y[idx])
            out = net(a)
            prob = out.softmax(1)
            target = F.one_hot(b, 3).permute(0, 3, 1, 2)
            dims = (0, 2, 3)
            dice = (2 * (prob * target).sum(dims) + 1) / ((prob + target).sum(dims) + 1)
            loss = F.cross_entropy(out, b, weight=weights) + 1 - dice.mean()
            opt.zero_grad()
            loss.backward()
            opt.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            pred = net(val).argmax(1)
            iou = [
                float(((pred == c) & (gt == c)).sum() / ((pred == c) | (gt == c)).sum())
                for c in range(3)
            ]
            quality = (iou[0] + iou[1] + 2 * iou[2]) / 4
            if quality > best:
                best = quality
                choice = {
                    "epoch": epoch,
                    "dev_iou": iou,
                    "train": len(x),
                    "dev": len(val),
                }
                torch.save(net.state_dict(), work / "best.pt")
        if epoch % 8 == 0:
            print(epoch, choice, flush=True)
    net.load_state_dict(torch.load(work / "best.pt", weights_only=True))
    dst = work / "refined.onnx"
    torch.onnx.export(
        net.cpu().eval(),
        val[:1].cpu(),
        dst,
        input_names=["images"],
        opset_version=17,
        dynamo=False,
    )
    choice.update(
        seconds=time.perf_counter() - start,
        sha256=hashlib.sha256(dst.read_bytes()).hexdigest(),
    )
    (work / "choice.json").write_text(json.dumps(choice, indent=2))
    print(choice)


if __name__ == "__main__":
    fit()
