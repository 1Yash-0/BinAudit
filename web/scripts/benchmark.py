"""Evaluate the fixed 320 px browser pipeline. Test runs require a frozen dev choice."""

import argparse
import hashlib
import json
import os
import time
from collections import Counter
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from binaudit.classes import CLASS_TO_STREAM

os.environ["YOLO_CONFIG_DIR"] = "runs/hosting/config"
os.environ["YOLO_AUTOINSTALL"] = "false"
from ultralytics import YOLO

root = Path("runs/audit")
streams = ["dry", "wet", "sanitary", "special"]
models = ["real", "mixed"]


def session(mode):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return ort.InferenceSession(
        str(root / f"{mode}.onnx"),
        sess_options=options,
        providers=["CPUExecutionProvider"],
    )


def predict(net, image):
    tensor = image[:, :, ::-1].transpose(2, 0, 1)[None].astype(np.float32) / 255
    if isinstance(net, ort.InferenceSession):
        raw, proto = net.run(None, {"images": tensor})
    else:
        import torch

        with torch.no_grad():
            out = net(torch.from_numpy(tensor.copy()))
        raw = out[0][0].numpy()
        proto = out[0][1].numpy()
    rows = raw[0].T
    boxes = rows[:, :4].copy()
    boxes[:, :2] -= boxes[:, 2:] / 2
    conf = rows[:, 4:16].max(1)
    ids = rows[:, 4:16].argmax(1)
    chosen = cv2.dnn.NMSBoxes(boxes.tolist(), conf.tolist(), 0.001, 0.45)
    results = []
    for i in chosen[:60]:
        x, y, w, h = boxes[i]
        logits = rows[i, 16:] @ proto[0].reshape(32, -1)
        mask = logits.reshape(80, 80) > 0
        xx = np.arange(80) * 4
        mask &= (xx >= x) & (xx < x + w) & (xx[:, None] >= y) & (xx[:, None] < y + h)
        if mask.any():
            results.append((float(conf[i]), int(ids[i]), mask))
    return results


def score(preds, target, threshold):
    seen = np.zeros((80, 80), bool)
    wrong = 0
    for confidence, category, mask in preds:
        if confidence < threshold:
            continue
        if CLASS_TO_STREAM[category] != target:
            wrong += int((mask & ~seen).sum())
        seen |= mask
    return 100 * wrong / int(seen.sum()) if seen.any() else None


def evaluate(folder, net, threshold, real=False):
    rows = json.loads((folder / "scenes.json").read_text())
    if real:
        sources = json.loads(Path("results/sources.json").read_text())
        rows = [
            dict(key=r["id"], stream="dry", truth=0)
            for r in sources
            if r["split"] == "test"
        ]
    errors = []
    timings = []
    true = Counter()
    detected = Counter()
    correct = Counter()
    scores = []
    ranked = []
    support = Counter()
    for row in rows:
        key = row["key"]
        image = cv2.resize(
            cv2.imread(str(folder / "images" / (key + ".jpg"))), (320, 320)
        )
        start = time.perf_counter()
        preds = predict(net, image)
        estimate = score(preds, row["stream"], threshold)
        timings.append(1000 * (time.perf_counter() - start))
        scores.append(estimate)
        errors.append(100 if estimate is None else abs(estimate - row["truth"]))
        with np.load(folder / (key + ".npz")) as gt:
            masks = [
                cv2.resize(m, (80, 80), interpolation=cv2.INTER_NEAREST).astype(bool)
                for m in gt["masks"]
            ]
            ids = gt["ids"]
        support.update(ids)
        true.update(CLASS_TO_STREAM[c] for c in ids)
        used = set()
        matched = set()
        for confidence, category, mask in preds:
            stream = CLASS_TO_STREAM[category]
            ious = [(mask & m).sum() / max(1, (mask | m).sum()) for m in masks]

            def best(pool):
                return max(pool, key=lambda j: ious[j], default=None)

            j = best(j for j, c in enumerate(ids) if c == category and j not in used)
            hit = j is not None and ious[j] >= 0.5
            if hit:
                used.add(j)
            ranked.append((confidence, category, hit))
            if confidence >= threshold:
                detected[stream] += 1
                j = best(
                    j
                    for j, c in enumerate(ids)
                    if CLASS_TO_STREAM[c] == stream and j not in matched
                )
                if j is not None and ious[j] >= 0.5:
                    matched.add(j)
                    correct[stream] += 1
    ap = []
    for category, count in support.items():
        if real and CLASS_TO_STREAM[category] != "dry":
            continue
        hits = np.array(
            [hit for _, c, hit in sorted(ranked, reverse=True) if c == category]
        )
        precision = hits.cumsum() / np.arange(1, len(hits) + 1)
        recall = hits.cumsum() / count
        ap.append(
            np.mean(
                [precision[recall >= r].max(initial=0) for r in np.linspace(0, 1, 101)]
            )
        )
    if real:
        return dict(
            images=len(rows),
            dry_instances=sum(
                n for c, n in support.items() if CLASS_TO_STREAM[c] == "dry"
            ),
            dry_mask_ap50=float(np.mean(ap)),
        )
    negatives = list((folder / "images").glob("empty*.jpg"))
    false_scores = sum(
        score(
            predict(net, cv2.resize(cv2.imread(str(p)), (320, 320))), "dry", threshold
        )
        is not None
        for p in negatives
    )
    measured = [e for e, s in zip(errors, scores) if s is not None]
    return dict(
        scenes=len(rows),
        mae=float(np.mean(errors)),
        coverage=len(measured) / len(rows),
        scored_mae=float(np.mean(measured)) if measured else None,
        mask_ap50=float(np.mean(ap)),
        p50=float(np.median(timings)),
        p95=float(np.percentile(timings, 95)),
        false_scores=false_scores,
        negatives=len(negatives),
        streams={
            s: dict(
                support=true[s],
                precision=correct[s] / max(1, detected[s]),
                recall=correct[s] / true[s],
            )
            for s in streams
        },
    ), scores


def digest(mode):
    return hashlib.sha256((root / f"{mode}.onnx").read_bytes()).hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    freeze = Path("results/freeze.json")
    threshold = 0.25
    if not args.test:
        dev = {}
        for mode in models:
            model = YOLO(root / f"{mode}.pt")
            model.export(
                format="onnx", device="cpu", imgsz=320, opset=17, simplify=False
            )
            net = session(mode)
            dev[mode], scores = evaluate(root / "val", net, threshold)
            import torch

            native = YOLO(root / f"{mode}.pt").model.float().eval()
            native.fuse()
            torch.set_num_threads(2)
            parity = []
            for row, estimate in zip(
                json.loads((root / "val/scenes.json").read_text()), scores
            ):
                image = cv2.resize(
                    cv2.imread(str(root / "val/images" / (row["key"] + ".jpg"))),
                    (320, 320),
                )
                other = score(predict(native, image), row["stream"], threshold)
                parity.append(
                    other == estimate
                    if None in (other, estimate)
                    else abs(other - estimate) <= 2
                )
            dev[mode]["parity"] = float(np.mean(parity))
            dev[mode]["sha256"] = digest(mode)
        winner = min(models, key=lambda m: dev[m]["mae"])
        assert dev[winner]["parity"] >= 0.95
        freeze.write_text(
            json.dumps(dict(dev=dev, winner=winner, threshold=threshold), indent=2)
        )
        print(winner, dev[winner])
    else:
        config = json.loads(freeze.read_text())
        results = {}
        for mode in models:
            assert digest(mode) == config["dev"][mode]["sha256"]
            results[mode], _ = evaluate(
                root / "test", session(mode), config["threshold"]
            )
            results[mode]["real"] = evaluate(
                root / "test", session(mode), config["threshold"], real=True
            )
        val = json.loads((root / "val/scenes.json").read_text())
        test = json.loads((root / "test/scenes.json").read_text())
        medians = {
            s: np.median([r["truth"] for r in val if r["stream"] == s]) for s in streams
        }
        results["constant_mae"] = float(
            np.mean([abs(r["truth"] - medians[r["stream"]]) for r in test])
        )
        Path("results/benchmark.json").write_text(json.dumps(results, indent=2))
        print(results)
