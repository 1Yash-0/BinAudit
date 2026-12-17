"""Train a linear occupancy head over frozen wet features. Never select on test."""

import json, time, math
from pathlib import Path
import numpy as np, cv2, onnx, onnxruntime as ort
from onnx import helper as h
from sklearn.linear_model import LogisticRegression
from training.refine_data import work


def graph():
    m = onnx.load(work / "conservative.onnx")
    keys = [
        "/middle/middle.3/middle.3.1",
        "/deep/deep.5/deep.5.2",
        "/context/context.6/context.6.3",
    ]
    for i, k in enumerate(keys):
        m.graph.node.append(
            h.make_node("GlobalAveragePool", [k + "/Add_output_0"], ["pool" + str(i)])
        )
    m.graph.node.append(
        h.make_node("Concat", ["pool0", "pool1", "pool2"], ["joined"], axis=1)
    )
    m.graph.node.append(h.make_node("Flatten", ["joined"], ["features"], axis=1))
    m.graph.output.append(h.make_tensor_value_info("features", 1, [1, 344]))
    onnx.checker.check_model(m)
    return m


def training():
    for r in json.loads(Path("results/refined.json").read_text())["manifest"]:
        if r["role"] != "train":
            continue
        with np.load(work / (r["key"] + ".npz")) as f:
            photo, mask = f["photo"], f["mask"]
            yield photo, 1
            for s in (16, 24, 32):
                for i in [0, 80 - s]:
                    for j in [0, 80 - s]:
                        if not mask[i : i + s, j : j + s].any():
                            yield photo[i * 8 : (i + s) * 8, j * 8 : (j + s) * 8], 0


def main():
    start = time.monotonic()
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 3
    model = graph()
    sess = ort.InferenceSession(
        model.SerializeToString(), opt, providers=["CPUExecutionProvider"]
    )

    def embed(x):
        u = (
            cv2.resize(x, (320, 320), interpolation=cv2.INTER_AREA)
            .transpose(2, 0, 1)[None]
            .astype("float32")
            / 255
        )
        return sess.run(["features"], {"images": u})[0][0]

    xs, ys = zip(*[(embed(x), y) for x, y in training()])
    clf = LogisticRegression(C=0.1, class_weight="balanced").fit(xs, ys)
    result = dict(
        positive=sum(ys), negative=len(ys) - sum(ys), seconds=time.monotonic() - start
    )

    def check(photo, empty, old, split):
        margin = float(clf.decision_function([embed(photo)])[0])
        fast = margin >= math.log(999)
        result.setdefault(split, {}).setdefault("fast", 0)
        result[split]["fast"] += int(fast)
        new = margin >= math.log(9)
        for name, present in [
            ("baseline", old),
            ("shared", new),
            ("cascade", fast or old),
        ]:
            counts = result.setdefault(split, {}).setdefault(
                name, dict(empty=0, missed_empty=0, occupied=0, paused_occupied=0)
            )
            counts["empty" if empty else "occupied"] += 1
            counts["missed_empty"] += int(empty and present)
            counts["paused_occupied"] += int(not empty and not present)

    for row in json.loads(Path("results/occupancy.json").read_text())["rows"]:
        with np.load(work / (row["key"] + ".npz")) as f:
            check(f["photo"], row["empty"], row["logit"] >= math.log(9), "household")
    for row in json.loads(Path("results/kirsch-half.json").read_text())["rows"]:
        x = cv2.imread(str(Path("runs/kirsch/real") / row["image"]))
        h, w = x.shape[:2]
        s = min(w, h)
        crop = x[(h - s) // 2 : (h - s) // 2 + s, (w - s) // 2 : (w - s) // 2 + s, ::-1]
        check(crop, row["image"].startswith("empty/"), row["present"], "kirsch")
    print(result)
    Path("results/shared-gate.json").write_text(json.dumps(result, indent=2))
    np.savez(work / "shared-head.npz", weight=clf.coef_, bias=clf.intercept_)


if __name__ == "__main__":
    main()
