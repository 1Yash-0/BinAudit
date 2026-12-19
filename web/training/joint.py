"""Train TU masks with auxiliary nonorganic pixels from the DWSD training split."""

import hashlib
import json
import time
import zipfile
from pathlib import Path

import cv2
import numpy as np
import torch
from torch.nn import functional as F

from training.pyramid import Pyramid
from training.refine import augment, batch, work


def india():
    rows = json.loads(Path("data/dwsd_assets.json").read_text())["assets"]
    xs, ys, ids = [], [], []
    with zipfile.ZipFile("data/raw/DSWD.zip") as z:
        for row in rows:
            if row["publisher_split"] != "Train":
                continue

            def read(kind, flag):
                return cv2.imdecode(
                    np.frombuffer(z.read(row[kind]["member"]), np.uint8), flag
                )

            mask = read("mask", 0)
            valid = (mask > 0) & (mask < 15)
            if valid.sum() < 1500:
                continue
            # Only confirmed material pixels participate. Ignore class 15 and unlabeled scene.
            xs.append(
                cv2.resize(read("image", 1), (320, 320), interpolation=cv2.INTER_AREA)[
                    :, :, ::-1
                ]
            )
            ys.append(
                cv2.resize(
                    valid.astype(np.uint8), (80, 80), interpolation=cv2.INTER_NEAREST
                )
            )
            ids.append(row["sample_id"])
    return (
        torch.tensor(np.stack(xs), device="cuda").permute(0, 3, 1, 2).float() / 255,
        torch.tensor(np.stack(ys), device="cuda").long(),
        ids,
    )


def main(conservative=False):
    name = "guarded" if conservative else "joint"
    torch.manual_seed(210)
    torch.set_num_threads(3)
    rows = json.loads(Path("results/refined.json").read_text())["manifest"]
    x, y = batch(rows, "train")
    v, t = batch(rows, "dev")
    ix, iy, ids = india()
    start = time.perf_counter()
    net = Pyramid().cuda()
    net.load_state_dict(torch.load(work / "pyramid.pt", weights_only=True))
    opt = torch.optim.AdamW(
        [p for p in net.parameters() if p.requires_grad],
        lr=0.000024 if conservative else 0.000075,
    )
    # Negative patches contain only background from training masks.
    empty = []
    for im, mask in zip(x, y):
        for top, left in [(0, 0), (0, 56), (56, 0), (56, 56)]:
            if not mask[top : top + 24, left : left + 24].any():
                empty.append(im[:, top * 4 : top * 4 + 96, left * 4 : left * 4 + 96])
    bg = F.interpolate(torch.stack(empty), size=320, mode="bilinear")
    if conservative:
        from copy import deepcopy

        teacher = deepcopy(net).eval().requires_grad_(False)
        baseline = json.loads(Path("results/pyramid.json").read_text())["dev_iou"]
    best = -1
    for epoch in range(1, 26):
        net.eval()
        for indices in torch.randperm(len(x)).split(8):
            a, b = augment(x[indices], y[indices])
            j = torch.randint(len(ix), (5,))
            neg = bg[torch.randint(len(bg), (2,))]
            out = net(torch.cat([a, neg, ix[j]]))
            labels = torch.cat([b, torch.zeros_like(b[:2])])
            loss = F.cross_entropy(out[:-5], labels, weight=x.new_tensor([0.6, 1, 2]))
            aux = -out[-5:].log_softmax(1)[:, 2]
            if conservative:
                # Anchor predictions on augmented household photos to the original wet model.
                loss += (
                    1.5
                    * F.kl_div(
                        out[: len(a)].log_softmax(1),
                        teacher(a).softmax(1),
                        reduction="none",
                    )
                    .sum(1)
                    .mean()
                )
            loss += (
                (0.012 if conservative else 0.12)
                * (aux * iy[j]).sum()
                / iy[j].sum().clamp(min=1)
            )
            opt.zero_grad()
            loss.backward()
            opt.step()
        with torch.no_grad():
            pred = net(v).argmax(1)
            iou = [
                float(((pred == c) & (t == c)).sum() / ((pred == c) | (t == c)).sum())
                for c in range(3)
            ]
            q = (iou[0] + iou[1] + 2 * iou[2]) / 4
            if q > best and (
                not conservative or iou[1] >= baseline[1] and iou[2] >= baseline[2]
            ):
                best = q
                choice = dict(
                    epoch=epoch,
                    dev_iou=iou,
                    quality=q,
                    background_patches=len(bg),
                    india_ids=ids,
                )
                torch.save(net.state_dict(), work / f"{name}.pt")
    if best < 0:
        Path(f"results/{name}.json").write_text(
            json.dumps(dict(rejected=True, seconds=time.perf_counter() - start))
        )
        return
    net.load_state_dict(torch.load(work / f"{name}.pt", weights_only=True))
    dst = work / f"{name}.onnx"
    torch.onnx.export(
        net.cpu(),
        v[:1].cpu(),
        dst,
        input_names=["images"],
        opset_version=17,
        dynamo=False,
    )
    choice.update(
        seconds=time.perf_counter() - start,
        sha256=hashlib.sha256(dst.read_bytes()).hexdigest(),
    )
    Path(f"results/{name}.json").write_text(json.dumps(choice, indent=2))
    print(best, choice["epoch"], len(ids), len(bg))


if __name__ == "__main__":
    import sys

    main("--guarded" in sys.argv)
