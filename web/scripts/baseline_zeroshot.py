"""Run YOLO-World on CPU and save pixel-coordinate boxes by image name."""

import argparse
import json
import os
from pathlib import Path
import sys
from time import perf_counter

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).parent.parent))

from binaudit.classes import CLASS_NAMES

PROMPTS = {
    "plastic_bottle": ["plastic bottle", "water bottle", "plastic soda bottle"],
    "plastic_film_bag": ["plastic bag", "plastic film", "polythene bag"],
    "multilayer_wrapper": ["chips packet", "biscuit wrapper", "snack packet"],
    "paper_cardboard": ["paper", "cardboard box", "paper bag", "carton"],
    "disposable_cup_plate": ["paper cup", "plastic cup", "disposable plate"],
    "metal_can": ["aluminium can", "tin can", "aluminium foil", "metal lid"],
    "glass": ["glass bottle", "broken glass", "glass jar"],
    "styrofoam": ["styrofoam", "foam food container", "thermocol"],
    "food_organic": ["banana peel", "leftover food", "tea leaves", "fruit scraps"],
    "tissue_sanitary": ["used tissue", "sanitary pad", "diaper", "face mask"],
    "special_care": ["battery", "expired medicine", "electronic waste"],
    "other_dry": ["plastic spoon", "plastic straw", "cigarette butt", "plastic cap"],
}


def vocabulary():
    """Keep each synonym aligned with its BinAudit ID."""
    texts = []
    ids = []
    for index, name in enumerate(CLASS_NAMES):
        for text in PROMPTS[name]:
            texts.append(text)
            ids.append(index)
    return texts, ids


def detections(result, ids):
    """World predicts boxes only. Suppress overlapping synonyms within a class."""
    from torchvision.ops import batched_nms
    import torch

    boxes = result.boxes
    classes = torch.tensor(ids)[boxes.cls.long()]
    keep = batched_nms(boxes.xyxy, boxes.conf, classes, 0.7)
    return [
        {
            "class_id": int(classes[i]),
            "conf": float(boxes.conf[i]),
            "bbox_xyxy": boxes.xyxy[i].tolist(),
            "mask_polygon": None,
        }
        for i in keep
    ]


def main():
    """Time prediction and postprocessing separately from model setup."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--images", type=Path, default=Path("data/hostel/test/images"))
    parser.add_argument("--output", type=Path, default=Path("runs/zeroshot/preds.json"))
    parser.add_argument("--weights", default="yolov8s-worldv2.pt")
    parser.add_argument("--conf", type=float, default=0.001, help="Low threshold for AP evaluation")
    args = parser.parse_args()
    extensions = {".jpg", ".jpeg", ".png", ".webp"}
    images = sorted(p for p in args.images.glob("*") if p.suffix.lower() in extensions and p.is_file())
    if not images:
        parser.error(f"No images found in {args.images}")

    os.environ.setdefault("YOLO_AUTOINSTALL", "false")
    os.environ.setdefault("CUDA_VISIBLE_DEVICES", "-1")
    from ultralytics import YOLOWorld

    model = YOLOWorld(args.weights).to("cpu")
    texts, ids = vocabulary()
    model.set_classes(texts)
    predictions = {}
    total = 0
    for path in images:
        start = perf_counter()
        result = model.predict(str(path), device="cpu", imgsz=640, conf=args.conf, verbose=False)[0]
        predictions[path.name] = detections(result, ids)
        elapsed = (perf_counter() - start) * 1000
        total += elapsed
        print(f"{path.name}: {elapsed:.1f} ms, {len(predictions[path.name])} detections")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(predictions, indent=2, allow_nan=False), encoding="utf-8")
    print(f"Mean: {total / len(images):.1f} ms/image. Saved {args.output}")


if __name__ == "__main__":
    main()
