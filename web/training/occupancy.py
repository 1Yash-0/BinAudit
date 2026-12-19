"""Train an occupancy gate on positive crops and background-only training patches."""

import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
import torch
from sklearn.linear_model import LogisticRegression

from training.material import Material
from training.refine_data import prepare, work


@torch.no_grad()
def main():
    net = Material().eval().cuda()

    def embed(samples):
        x = (
            torch.tensor(np.stack(samples), device="cuda").float().permute(0, 3, 1, 2)
            / 255
        )
        return net.encoder((x - net.mean) / net.std).cpu().numpy()

    def resize(x):
        return cv2.resize(x, (224, 224), interpolation=cv2.INTER_AREA)

    rows = json.loads(Path("results/refined.json").read_text())["manifest"]
    positive = []
    negatives = []
    for r in rows:
        if r["role"] != "train":
            continue
        with np.load(work / (r["key"] + ".npz")) as f:
            x = f["photo"]
            positive.append(resize(x))
            for s in [16, 24, 32]:
                for i, j in [(0, 0), (0, 80 - s), (80 - s, 0), (80 - s, 80 - s)]:
                    if not f["mask"][i : i + s, j : j + s].any():
                        negatives.append(
                            resize(x[8 * i : 8 * (i + s), 8 * j : 8 * (j + s)])
                        )
    clf = LogisticRegression(C=0.1, class_weight="balanced").fit(
        embed(positive + negatives), [1] * len(positive) + [0] * len(negatives)
    )
    net.head.weight.copy_(torch.tensor(clf.coef_))
    net.head.bias.copy_(torch.tensor(clf.intercept_))
    dst = Path("runs/release/occupancy.onnx")
    torch.onnx.export(
        net.cpu(),
        torch.zeros(1, 3, 224, 224),
        dst,
        input_names=["images"],
        opset_version=17,
        dynamo=False,
    )
    import onnxruntime as ort

    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    sess = ort.InferenceSession(
        str(dst), sess_options=opt, providers=["CPUExecutionProvider"]
    )
    other = "extra-2024-03-12_16%3A48%3A15.583574"
    prepare({"key": other})
    keys = (
        [r["key"] for r in rows if r["role"] == "test"]
        + [
            r["key"]
            for r in json.loads(Path("results/gallery.json").read_text())["included"]
        ]
        + [other]
    )
    records = []
    for key in keys:
        with np.load(work / (key + ".npz")) as f:
            x = resize(f["photo"]).transpose(2, 0, 1)[None].astype(np.float32) / 255
            score = sess.run(None, {"images": x})[0].item()
            records.append(dict(key=key, empty=bool(f["truth"] < 0), logit=score))
    result = dict(
        positive=len(positive),
        negative=len(negatives),
        rows=records,
        sha256=hashlib.sha256(dst.read_bytes()).hexdigest(),
    )
    Path("results/occupancy.json").write_text(json.dumps(result, indent=2))
    print(
        len(negatives),
        [round(r["logit"], 2) for r in records if r["empty"]],
        sum(r["logit"] < 0 and not r["empty"] for r in records),
    )


if __name__ == "__main__":
    main()
