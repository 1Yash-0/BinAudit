"""Replace the stride-32 context stack, distilling the frozen release on train only."""

import copy, json, time
from pathlib import Path
import cv2, numpy as np, torch
from torch import nn
from torch.nn import functional as F
from training.pyramid import Pyramid
from training.refine import augment, batch, block, work
from scripts.compare_wet import measure, summary


def build(teacher):
    student = copy.deepcopy(teacher)
    student.context = nn.Sequential(
        nn.Conv2d(112, 128, 3, 2, 1, bias=False),
        nn.BatchNorm2d(128),
        nn.SiLU(),
        block(128, 96),
    ).cuda()
    student.top = nn.Identity()
    return student


def main():
    torch.manual_seed(320)
    torch.set_num_threads(3)
    teacher = Pyramid().cuda().eval().requires_grad_(False)
    teacher.load_state_dict(torch.load(work / "pyramid.pt", weights_only=True))
    net = build(teacher)
    rows = json.loads(Path("results/refined.json").read_text())["manifest"]
    x, y = batch(rows, "train")
    v, t = batch(rows, "dev")
    opt = torch.optim.AdamW(net.context.parameters(), lr=0.002)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 48)
    result = dict(train=len(x), dev=len(v))
    best = float("inf")
    start = time.monotonic()
    for epoch in range(48):
        net.context.train()
        for idx in torch.randperm(len(x)).split(10):
            u, _ = augment(x[idx], y[idx])
            with torch.no_grad():
                logits = teacher(u)
            pred = net(u)
            loss = (
                F.kl_div(
                    (pred / 2).log_softmax(1),
                    (logits / 2).softmax(1),
                    reduction="batchmean",
                )
                / 1600
            )
            opt.zero_grad()
            loss.backward()
            opt.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            d = (
                F.kl_div(
                    net(v).log_softmax(1), teacher(v).softmax(1), reduction="batchmean"
                ).item()
                / 6400
            )
            if d < best:
                best = d
                result.update(epoch=epoch + 1, dev_kl=d)
                torch.save(net.state_dict(), work / "compact.pt")
    net.load_state_dict(torch.load(work / "compact.pt", weights_only=True))
    result["local_train_seconds"] = time.monotonic() - start
    with torch.no_grad():
        for tag, net in [("baseline", teacher), ("compact", net)]:
            result[tag] = dict(parameters=sum(p.numel() for p in net.parameters()))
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
                result.setdefault(tag, {})[group] = summary(data["rows"], "check")
    Path("results/compact.json").write_text(json.dumps(result, indent=2))
    print(result)


if __name__ == "__main__":
    main()
