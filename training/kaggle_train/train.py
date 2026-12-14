"""Train the TACO-only segmentation baseline in a Kaggle script kernel."""

import json
from pathlib import Path
import shutil
import subprocess
import sys
from time import monotonic

USE_DATASET = False
DATASET_SLUG = "TACO_YOLO_DATASET_SLUG"
PREPARE_SLUG = "arbiter-binaudit-prepare"
START = monotonic()


def find_data(inputs):
    """Accept a mounted output directory or the exported archive."""
    slug = DATASET_SLUG if USE_DATASET else PREPARE_SLUG
    roots = [p for p in inputs.rglob(slug) if p.is_dir()]
    if len(roots) != 1:
        raise ValueError(f"Expected one {slug} source. Check metadata and USE_DATASET.")
    root = roots[0]
    configs = list(root.rglob("data_taco.yaml"))
    if not configs:
        archives = list(root.rglob("taco_yolo.zip"))
        if len(archives) != 1:
            raise ValueError("Expected data_taco.yaml or one taco_yolo.zip")
        root = Path("taco_yolo")
        shutil.unpack_archive(archives[0], root)
        configs = list(root.rglob("data_taco.yaml"))
    if len(configs) != 1:
        raise ValueError("Expected one data_taco.yaml")
    return configs[0]


def metrics_dict(results, names):
    """Missing validation classes have undefined AP, represented by null."""
    per_class = dict.fromkeys(names.values())
    for index, ap in zip(results.seg.ap_class_index, results.seg.ap50, strict=True):
        per_class[names[int(index)]] = float(ap)
    return {
        "box_map50": float(results.box.map50),
        "box_map50_95": float(results.box.map),
        "mask_map50": float(results.seg.map50),
        "mask_map50_95": float(results.seg.map),
        "mask_ap50_per_class": per_class,
    }


def epoch_start(trainer):
    """Print the previous duration and total time at each epoch start."""
    trainer.started_at = monotonic()
    previous = getattr(trainer, "epoch_time", None)
    duration = "n/a" if previous is None else f"{previous:.1f}s"
    print(f"Epoch {trainer.epoch + 1}: previous {duration}, elapsed {trainer.started_at - START:.1f}s", flush=True)


def epoch_end(trainer):
    """Reserve the last hour for validation and export."""
    elapsed = monotonic() - START
    duration = monotonic() - trainer.started_at
    print(f"Epoch {trainer.epoch + 1} took {duration:.1f}s", flush=True)
    if elapsed + duration >= 8 * 3600:
        trainer.stop = True


def train():
    """Run on one GPU so Ultralytics can select the batch size."""
    data = find_data(Path("../input"))
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "ultralytics"], check=True)
    import ultralytics
    from ultralytics import YOLO

    configs = Path(ultralytics.__file__).parent / "cfg" / "models"
    weights = "yolo11s-seg.pt"
    if (configs / "26" / "yolo26-seg.yaml").is_file():
        weights = "yolo26s-seg.pt"
    model = YOLO(weights)
    print(f"Using {weights} with Ultralytics {ultralytics.__version__}", flush=True)
    model.add_callback("on_train_epoch_start", epoch_start)
    model.add_callback("on_fit_epoch_end", epoch_end)
    model.train(
        data=str(data), device=0, imgsz=640, epochs=60, batch=-1,
        patience=15, cos_lr=True, seed=42, mosaic=1.0, close_mosaic=10,
        name="taco_only",
    )
    checkpoint = Path("taco_only_best.pt")
    shutil.copyfile(model.trainer.best, checkpoint)
    best = YOLO(checkpoint)
    results = best.val(data=str(data), device=0, imgsz=640, batch=1)
    report = json.dumps(metrics_dict(results, best.names), indent=2, allow_nan=False)
    Path("metrics.json").write_text(report + "\n", encoding="utf-8")
    print(report)


if __name__ == "__main__":
    if "--worker" in sys.argv:
        train()
    else:
        # Enforce a wall-clock limit even if an epoch or final validation stalls.
        subprocess.run([sys.executable, __file__, "--worker"], timeout=8 * 3600 + 55 * 60, check=True)
