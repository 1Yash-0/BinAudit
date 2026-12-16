"""Weight-only alternatives. Original graph inputs, outputs and accumulator precision stay float32."""

import hashlib, json, math
from pathlib import Path
import cv2, numpy as np, onnx
from onnx import helper as h, numpy_helper as nh
from scripts.compare_wet import load, measure, summary

root = Path("runs/release")
out = Path("runs/quant")
out.mkdir(exist_ok=True)


def build(name, mode):
    net = onnx.load(root / (name + ".onnx"))
    extra = []
    for w in list(net.graph.initializer):
        if w.data_type != 1 or len(w.dims) < 2 or np.prod(w.dims) < 512:
            continue
        x = nh.to_array(w)
        key = w.name
        if mode == "int8":
            scale = np.maximum(np.abs(x).reshape(len(x), -1).max(1) / 127, 1e-12)
            q = (
                np.rint(x / scale.reshape((-1,) + (1,) * (x.ndim - 1)))
                .clip(-127, 127)
                .astype("int8")
            )
            net.graph.initializer.extend(
                [
                    nh.from_array(scale, key + "_scale"),
                    nh.from_array(np.zeros_like(scale, dtype="int8"), key + "_zero"),
                ]
            )
            extra.append(
                h.make_node(
                    "DequantizeLinear",
                    [key + "_q", key + "_scale", key + "_zero"],
                    [key],
                    axis=0,
                )
            )
        else:
            q = x.astype("float16")
            extra.append(h.make_node("Cast", [key + "_q"], [key], to=1))
        w.CopyFrom(nh.from_array(q, key + "_q"))
    nodes = extra + list(net.graph.node)
    del net.graph.node[:]
    net.graph.node.extend(nodes)
    onnx.checker.check_model(net)
    dst = out / f"{name}-{mode}.onnx"
    onnx.save(net, dst)
    return dst


def evaluate(name, mode):
    path = root / (name + ".onnx") if mode == "original" else build(name, mode)
    sha = hashlib.sha256(path.read_bytes()).hexdigest()
    session = load(path, sha)
    result = dict(sha=sha, size=path.stat().st_size)

    def logits(photo, n):
        x = (
            cv2.resize(photo, (n, n), interpolation=cv2.INTER_AREA)
            .transpose(2, 0, 1)[None]
            .astype("float32")
            / 255
        )
        a = session.run(None, {"images": x})[0]
        if n == 224:
            return a.item()
        return (
            a + session.run(None, {"images": x[:, :, :, ::-1].copy()})[0][:, :, :, ::-1]
        )[0].argmax(0)

    if name == "occupancy":
        rows = json.loads(Path("results/occupancy.json").read_text())["rows"]
        changes = 0
        for r in rows:
            with np.load(Path("runs/refine") / (r["key"] + ".npz")) as f:
                paused = logits(f["photo"], 224) < math.log(9)
            changes += paused != (r["logit"] < math.log(9))
        result.update(n=len(rows), changed=changes)
    else:
        gallery = json.loads(Path("results/gallery.json").read_text())
        for group in ["fresh", "replay"]:
            rows = gallery[group]["rows"]
            for r in rows:
                with np.load(Path("runs/refine") / (r["key"] + ".npz")) as f:
                    r["check"] = measure(logits(f["photo"], 320), f["mask"])
            result[group] = summary(rows, "check")
            result[group]["changed"] = sum(r["check"] != r["mirror"] for r in rows)
    return result


if __name__ == "__main__":
    data = {}
    for name in ["occupancy", "pyramid"]:
        data[name] = {}
        for mode in ["original", "int8", "half"]:
            result = evaluate(name, mode)
            data[name][mode] = result
            print(name, mode, result, flush=True)
            Path("results/quantization.json").write_text(json.dumps(data, indent=2))
