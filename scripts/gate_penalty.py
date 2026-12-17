"""Score automatic wet results with a 100 pp penalty for paused or blank occupied bins."""

from pathlib import Path
import json, cv2, numpy as np, onnxruntime as ort


def main():
    folder = Path("runs/gate-release")
    path = (
        folder / json.loads((folder / "packed-gate.json").read_text())["pyramid"]["raw"]
    )
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    net = ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])
    old = {
        r["key"]: r["logit"] >= np.log(9)
        for r in json.loads(Path("results/occupancy.json").read_text())["rows"]
    }
    data = json.loads(Path("results/gallery.json").read_text())
    report = {}
    for group in ["fresh", "replay"]:
        scores = {"old": [], "cascade": []}
        for r in data[group]["rows"]:
            if r["truth"] < 0:
                continue
            with np.load(Path("runs/refine") / (r["key"] + ".npz")) as f:
                image = cv2.resize(f["photo"], (320, 320), interpolation=cv2.INTER_AREA)
            x = image.transpose(2, 0, 1)[None].astype("float32") / 255
            a, gate = net.run(["703", "presence"], {"images": x})
            b = net.run(["703"], {"images": x[:, :, :, ::-1].copy()})[0]
            mask = (a + b[:, :, :, ::-1]).argmax(1)
            error = (
                abs(100 * (mask == 2).sum() / np.count_nonzero(mask) - r["truth"])
                if mask.any()
                else 100
            )
            present = old[r["key"]]
            scores["old"].append(error if present else 100)
            scores["cascade"].append(
                error if present or gate.item() >= np.log(999) else 100
            )
        report[group] = dict(
            n=len(scores["old"]), **{k: np.mean(v) for k, v in scores.items()}
        )
    print(report)
    Path("results/gate-penalty.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
