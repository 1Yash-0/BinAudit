"""Compare two compact exports with the exact shipped wet graph."""

import gzip, hashlib, json
from pathlib import Path
import cv2, numpy as np, onnx, torch
from training.compact import build, Pyramid, work
from scripts.compare_wet import load, measure, summary


def main():
    torch.set_num_threads(2)
    student = build(Pyramid().cuda()).cpu().eval()
    student.load_state_dict(
        torch.load(work / "compact.pt", weights_only=True, map_location="cpu")
    )
    torch.onnx.export(
        student,
        torch.zeros(1, 3, 320, 320),
        work / "compact.onnx",
        input_names=["images"],
        opset_version=17,
        dynamo=False,
    )
    release = Path("runs/release/pyramid.onnx")
    graph = onnx.load(release)
    for w in graph.graph.initializer:
        if w.data_type == 1 and len(w.dims) >= 2 and w.raw_data:
            u = np.frombuffer(w.raw_data, dtype="<u4")
            w.raw_data = ((u + 127 + ((u >> 8) & 1)) & np.uint32(0xFFFFFF00)).tobytes()
    onnx.save(graph, work / "rounded.onnx")
    graph = onnx.load(release)
    for w in graph.graph.initializer:
        if w.data_type == 1 and len(w.dims) >= 2 and w.raw_data:
            u = np.frombuffer(w.raw_data, dtype="<u4")
            w.raw_data = ((u + 7 + ((u >> 4) & 1)) & np.uint32(0xFFFFFFF0)).tobytes()
    onnx.save(graph, work / "conservative.onnx")
    results = {}
    masks = {}
    for tag, path in [
        ("baseline", release),
        ("compact", work / "compact.onnx"),
        ("rounded", work / "rounded.onnx"),
        ("conservative", work / "conservative.onnx"),
    ]:
        raw = path.read_bytes()
        sha = hashlib.sha256(raw).hexdigest()
        session = load(path, sha)
        packed = gzip.compress(
            b"".join(raw[i::4] for i in range(4)), compresslevel=3, mtime=0
        )
        results[tag] = dict(sha=sha, packed_bytes=len(packed))
        for group, data in json.loads(Path("results/gallery.json").read_text()).items():
            if group not in ["fresh", "replay"]:
                continue
            changes = 0
            for r in data["rows"]:
                with np.load(work / (r["key"] + ".npz")) as f:
                    x = (
                        cv2.resize(f["photo"], (320, 320), interpolation=cv2.INTER_AREA)
                        .transpose(2, 0, 1)[None]
                        .astype("float32")
                        / 255
                    )
                    a = session.run(None, {"images": x})[0]
                    b = session.run(None, {"images": x[:, :, :, ::-1].copy()})[0]
                    pred = (a + b[:, :, :, ::-1])[0].argmax(0)
                    changes += int((masks.setdefault(r["key"], pred) != pred).sum())
                    r["trial"] = measure(pred, f["mask"])
            results[tag][group] = dict(
                summary(data["rows"], "trial"), changed_pixels=changes
            )
        print(
            tag,
            len(packed),
            [
                (results[tag][g]["mae"], results[tag][g]["changed_pixels"])
                for g in ["fresh", "replay"]
            ],
            flush=True,
        )
    Path("results/compact-onnx.json").write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
