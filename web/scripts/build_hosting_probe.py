"""Build the public Gradio probe bundle from pinned, locally downloaded assets."""

from hashlib import file_digest
from pathlib import Path
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile

from PIL import Image, ImageOps


WORK = Path("runs/hosting")
DEPLOY = Path("deploy/hosting")
CHECKPOINT = WORK / "yolo11n-seg.pt"
SAMPLE = WORK / "bottle.jpg"
CHECKPOINT_SHA256 = "55ed65c56c91713d23e8402371c6c49a6fd84f257f7dce452e8d70e41dcbe152"
SAMPLE_SHA256 = "21c9739be17ed5b648759ffbeb0cc0885c758898b82d0c2f98c8ea51bae89d03"


def verify_sha256(path, expected):
    with path.open("rb") as handle:
        actual = file_digest(handle, "sha256").hexdigest()
    if actual != expected:
        raise ValueError(f"SHA-256 mismatch for {path}: {actual}")


def main():
    verify_sha256(CHECKPOINT, CHECKPOINT_SHA256)
    verify_sha256(SAMPLE, SAMPLE_SHA256)

    from ultralytics import YOLO

    model = YOLO(CHECKPOINT)
    exported = Path(model.export(
        format="onnx", device="cpu", imgsz=512, opset=17, simplify=False, dynamic=False, nms=False,
    ))

    bundle = WORK / "space"
    bundle.mkdir(parents=True, exist_ok=True)
    assets = {
        "app.py": DEPLOY / "app.py",
        "README.md": DEPLOY / "README.md",
        "requirements.txt": DEPLOY / "requirements.txt",
        "LICENSE": Path("LICENSE"),
        "build_hosting_probe.py": Path(__file__),
        "verify_hosting_probe.py": Path("scripts/verify_hosting_probe.py"),
        "yolo11n-seg.onnx": exported,
    }
    for name, source in assets.items():
        copyfile(source, bundle / name)
    photo = bundle / "sample.png"
    with Image.open(SAMPLE) as source:
        sample = ImageOps.exif_transpose(source).convert("RGB")
        sample.thumbnail((640, 640), Image.Resampling.LANCZOS)
        sample.save(photo)

    with ZipFile(WORK / "binaudit-hosting-space.zip", "w", ZIP_DEFLATED) as archive:
        for name in (*assets, "sample.png"):
            archive.write(bundle / name, name)
    print(bundle)


if __name__ == "__main__":
    main()
