from pathlib import Path
import hashlib, gzip, json

raw = Path("runs/refine/conservative.onnx").read_bytes()
sha = hashlib.sha256(raw).hexdigest()
report = json.loads(Path("results/compact-onnx.json").read_text())["conservative"]
assert sha == report["sha"]
for data in [report, json.loads(Path("results/compact-browser.json").read_text())]:
    assert all(data[k]["changed_pixels"] == 0 for k in ("fresh", "replay"))
root = Path("runs/compact-release")
root.mkdir(exist_ok=True)
name = "wet-" + sha[:12]
packed = gzip.compress(b"".join(raw[i::4] for i in range(4)), compresslevel=3, mtime=0)
(root / (name + ".bin")).write_bytes(packed)
(root / (name + ".onnx")).write_bytes(raw)
manifest = json.loads(Path("runs/release/packed.json").read_text())
manifest["pyramid"] = dict(asset=name + ".bin", sha=sha, raw=name + ".onnx")
(root / "packed-wet.json").write_text(json.dumps(manifest, indent=2))
(root / "audit.js").write_bytes(Path("app/audit.js").read_bytes())
