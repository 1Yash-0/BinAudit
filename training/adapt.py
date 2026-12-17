"""Matched decoder adaptation with partial Malaysian labels. Never deploy automatically."""

import json, time
from pathlib import Path
import cv2, numpy as np, torch
from torch.nn import functional as F
from training.pyramid import Pyramid
from training.refine import batch, augment, work
from scripts.compare_wet import measure, summary


def auxiliary():
    photos, masks = [], []
    for r in json.loads(Path("data/mta018-clean.json").read_text()):
        image = cv2.imread(str(Path("data/raw/mta018") / r["name"]))
        h, w = image.shape[:2]
        planes = np.zeros((2, 80, 80), np.uint8)
        for a in r["annotations"]:
            k = a["category_id"]
            if k not in [1, 2, 3, 4, 5, 6, 12]:
                continue
            for p in a["segmentation"]:
                xy = np.array(p).reshape(-1, 2) * [80 / w, 80 / h]
                cv2.fillPoly(planes[int(k != 12)], [xy.astype("int32")], 1)
        mask = np.where(planes.sum(0) == 1, 1 + planes[1], 255)
        if (mask == 1).any():
            photos.append(
                cv2.resize(image, (320, 320), interpolation=cv2.INTER_AREA)[:, :, ::-1]
            )
            masks.append(mask)
    return torch.tensor(np.stack(photos), device="cuda").permute(
        0, 3, 1, 2
    ).float() / 255, torch.tensor(np.stack(masks), device="cuda").long()


def main():
    start = time.monotonic()
    torch.set_num_threads(3)
    rows = json.loads(Path("results/refined.json").read_text())["manifest"]
    x, y = batch(rows, "train")
    v, t = batch(rows, "dev")
    a, b = auxiliary()
    out = Path("runs/adapt")
    out.mkdir(exist_ok=True)
    results = dict(train=len(x), dev=len(v), aux=len(a))
    for tag, weight in [("control", 0), ("mixed", 0.12)]:
        torch.manual_seed(319)
        net = Pyramid().cuda().eval()
        net.load_state_dict(torch.load(work / "pyramid.pt", weights_only=True))
        for name, p in net.named_parameters():
            p.requires_grad_(name.startswith(("decode", "top")))
        opt = torch.optim.AdamW(
            filter(lambda p: p.requires_grad, net.parameters()), lr=4e-5
        )
        best = -1
        for epoch in range(9):
            if epoch:
                for idx in torch.randperm(len(x)).split(10):
                    u, l = augment(x[idx], y[idx])
                    j = torch.randint(len(a), (4,))
                    pred = net(u)
                    prob = pred.softmax(1)
                    frac = prob[:, 2].sum((1, 2)) / prob[:, 1:].sum(
                        (1, 2, 3)
                    ).clamp_min(1)
                    target = (l == 2).sum((1, 2)) / (l > 0).sum((1, 2)).clamp_min(1)
                    loss = (
                        F.cross_entropy(pred, l, weight=x.new_tensor([0.65, 1, 2]))
                        + 0.35 * (frac - target).abs().mean()
                    )
                    if weight:
                        loss = loss + weight * F.cross_entropy(
                            net(a[j]), b[j], ignore_index=255
                        )
                    opt.zero_grad()
                    loss.backward()
                    opt.step()
            with torch.no_grad():
                q = (net(v) + net(v.flip(3)).flip(3)).argmax(1)
                scores = [
                    float(((q == i) & (t == i)).sum() / ((q == i) | (t == i)).sum())
                    for i in range(3)
                ]
                quality = sum(scores) + scores[2]
                if epoch and quality > best:
                    best = quality
                    results[tag] = dict(epoch=epoch, dev_iou=scores)
                    torch.save(net.state_dict(), out / (tag + ".pt"))
        net.load_state_dict(torch.load(out / (tag + ".pt"), weights_only=True))
    results["local_seconds"] = time.monotonic() - start
    with torch.no_grad():
        for tag in ["baseline", "control", "mixed"]:
            path = work / "pyramid.pt" if tag == "baseline" else out / (tag + ".pt")
            net.load_state_dict(torch.load(path, weights_only=True))
            for group, data in json.loads(
                Path("results/gallery.json").read_text()
            ).items():
                if group not in ("fresh", "replay"):
                    continue
                for r in data["rows"]:
                    with np.load(work / (r["key"] + ".npz")) as f:
                        u = (
                            torch.tensor(
                                cv2.resize(
                                    f["photo"], (320, 320), interpolation=cv2.INTER_AREA
                                ),
                                device="cuda",
                            )
                            .permute(2, 0, 1)[None]
                            .float()
                            / 255
                        )
                        q = (net(u) + net(u.flip(3)).flip(3)).argmax(1)[0]
                        r["check"] = measure(q.cpu().numpy(), f["mask"])
                results.setdefault(tag, {})[group] = summary(data["rows"], "check")
    Path("results/adapt.json").write_text(json.dumps(results, indent=2))
    print(results)


if __name__ == "__main__":
    main()
