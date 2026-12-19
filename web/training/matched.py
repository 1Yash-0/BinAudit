"""Run both small CPU trials from the same checkpoint."""

import os
from pathlib import Path
import shutil

os.environ["YOLO_CONFIG_DIR"] = "runs/hosting/config"
os.environ["YOLO_AUTOINSTALL"] = "false"
from ultralytics import YOLO

if __name__ == "__main__":
    for mode in ("mixed", "real"):
        model = YOLO("runs/hosting/yolo11n-seg.pt")
        model.train(
            data=f"runs/audit/{mode}.yaml",
            epochs=6,
            batch=8,
            imgsz=320,
            device="cpu",
            workers=0,
            plots=False,
            seed=42,
            freeze=10,
            amp=False,
            mosaic=0,
            name=f"binaudit_{mode}",
            verbose=False,
        )
        shutil.copyfile(model.trainer.last, Path("runs/audit") / f"{mode}.pt")
        shutil.copyfile(model.trainer.csv, Path("results") / f"{mode}.csv")
