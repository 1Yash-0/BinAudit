"""Assemble the standalone demo with its licenses, video and evidence."""

import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path("runs/release")
dest = Path("runs/BinAudit-demo.zip")
for name, sha in [
    ("occupancy", json.loads(Path("results/occupancy.json").read_text())["sha256"]),
    ("pyramid", json.loads(Path("results/pyramid.json").read_text())["sha256"]),
    (
        "refined",
        json.loads(Path("results/refined.json").read_text())["choice"]["sha256"],
    ),
    ("material", json.loads(Path("results/material.json").read_text())["sha256"]),
    (
        "wet",
        json.loads(Path("results/specialist.json").read_text())["choice"]["sha256"],
    ),
    (
        "model",
        json.loads(Path("results/freeze.json").read_text())["dev"]["mixed"]["sha256"],
    ),
]:
    assert hashlib.sha256((root / (name + ".onnx")).read_bytes()).hexdigest() == sha
with ZipFile(dest, "w", ZIP_DEFLATED) as archive:
    for path in sorted(root.rglob("*")):
        if path.is_file() and not any(
            part.startswith(".") or part == "__pycache__" for part in path.parts
        ):
            assert path.suffix in {
                "",
                ".bin",
                ".svg",
                ".ttf",
                ".css",
                ".js",
                ".mjs",
                ".wasm",
                ".onnx",
                ".py",
                ".txt",
                ".json",
                ".jpg",
                ".png",
                ".webp",
                ".html",
                ".csv",
                ".md",
            }
            archive.write(path, "demo/" + path.relative_to(root).as_posix())
    archive.write("runs/BinAudit.mp4", "BinAudit.mp4")
    archive.write("docs/devpost.md", "devpost.md")
    archive.writestr(
        "START.txt",
        "Extract the ZIP. In the extracted folder run python -m http.server 8000 --bind 127.0.0.1 --directory demo\nOpen http://127.0.0.1:8000/ in Chrome. Select Check wet bin for the opening photo or Gallery for real photos.\n",
    )
with ZipFile(dest) as archive:
    assert archive.testzip() is None
    for name in [
        "demo/index.html",
        "demo/model.onnx",
        "demo/wet.onnx",
        "demo/LICENSE",
        "demo/ORT-LICENSE.txt",
        "demo/ThirdPartyNotices.txt",
        "BinAudit.mp4",
    ]:
        assert archive.getinfo(name).file_size > 0
print(dest, dest.stat().st_size)
