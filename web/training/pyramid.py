"""Train on the unchanged 58 training captures. Freeze selection before external tests."""

import hashlib
import json
import time
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F
from torchvision.models import EfficientNet_B0_Weights, efficientnet_b0

from training.refine import augment, batch, block, work


class Pyramid(nn.Module):
    def __init__(self):
        super().__init__()
        base = efficientnet_b0(weights=EfficientNet_B0_Weights.DEFAULT).features
        self.stem = base[:3]
        self.stem.requires_grad_(False)
        self.middle = base[3:4]
        self.deep = base[4:6]
        self.context = base[6:8]
        self.top = block(320, 96)
        self.decode16 = block(112 + 96, 96)
        self.decode8 = block(40 + 96, 64)
        self.decode4 = nn.Sequential(
            block(24 + 64, 48), block(48, 32), nn.Conv2d(32, 3, 1)
        )
        self.register_buffer(
            "mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
        )
        self.register_buffer(
            "std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
        )

    def forward(self, x):
        def join(x, y):
            return torch.cat([x, F.interpolate(y, scale_factor=2, mode="bilinear")], 1)

        a = self.stem((x - self.mean) / self.std)
        b = self.middle(a)
        c = self.deep(b)
        d = self.top(self.context(c))
        return self.decode4(join(a, self.decode8(join(b, self.decode16(join(c, d))))))


def main():
    torch.manual_seed(119)
    torch.set_num_threads(3)
    rows = json.loads(Path("results/refined.json").read_text())["manifest"]
    x, y = batch(rows, "train")
    v, t = batch(rows, "dev")
    assert len(x) == 58 and len(v) == 6
    start = time.perf_counter()
    net = Pyramid().cuda()
    encoder = [
        p
        for k, p in net.named_parameters()
        if k.split(".")[0] in ("middle", "deep", "context")
    ]
    decoder = [p for k, p in net.named_parameters() if k.startswith(("top", "decode"))]
    opt = torch.optim.AdamW(
        [{"params": encoder, "lr": 0.00016}, {"params": decoder, "lr": 0.0015}]
    )
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 60)
    best = -1
    for epoch in range(1, 61):
        net.train()
        for m in (net.stem, net.middle, net.deep, net.context):
            m.eval()
        for idx in torch.randperm(len(x)).split(10):
            a, b = augment(x[idx], y[idx])
            logits = net(a)
            probs = logits.softmax(1)
            labels = F.one_hot(b, 3).permute(0, 3, 1, 2)
            axes = (0, 2, 3)
            dice = (2 * (probs * labels).sum(axes) + 1) / (
                (probs + labels).sum(axes) + 1
            )
            loss = (
                F.cross_entropy(logits, b, weight=x.new_tensor([0.65, 1.0, 2.0]))
                + 1
                - dice.mean()
            )
            opt.zero_grad()
            loss.backward()
            opt.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            pred = net(v).argmax(1)
            iou = [
                float(((pred == c) & (t == c)).sum() / ((pred == c) | (t == c)).sum())
                for c in range(3)
            ]
            quality = (iou[0] + iou[1] + 2 * iou[2]) / 4
            if quality > best:
                best = quality
                choice = {"epoch": epoch, "dev_iou": iou, "quality": quality}
                torch.save(net.state_dict(), work / "pyramid.pt")
        if epoch % 10 == 0:
            print(epoch, choice, flush=True)
    net.load_state_dict(torch.load(work / "pyramid.pt", weights_only=True))
    dst = work / "pyramid.onnx"
    torch.onnx.export(
        net.cpu().eval(),
        v[:1].cpu(),
        dst,
        input_names=["images"],
        opset_version=17,
        dynamo=False,
    )
    choice.update(
        seconds=time.perf_counter() - start,
        sha256=hashlib.sha256(dst.read_bytes()).hexdigest(),
        reserve_hash=hashlib.sha256(
            Path("results/reserved.json").read_bytes()
        ).hexdigest(),
    )
    Path("results/pyramid.json").write_text(json.dumps(choice, indent=2))
    print(choice)


if __name__ == "__main__":
    main()
