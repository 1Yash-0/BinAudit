"""Generate the smaller runtime from the existing licensed ONNX Runtime asset."""

import gzip
import hashlib
import json
from pathlib import Path

root = Path("runs/release")
original = (root / "ort-wasm-simd-threaded.wasm").read_bytes()
compressed = gzip.compress(original, compresslevel=9, mtime=0)
assert gzip.decompress(compressed) == original
(root / "runtime-gzip.bin").write_bytes(compressed)

# Group byte positions within 4-byte floats to improve lossless gzip compression.
manifest = {}
for name in ("occupancy", "pyramid", "model"):
    raw = (root / (name + ".onnx")).read_bytes()
    packed = gzip.compress(
        b"".join(raw[i::4] for i in range(4)), compresslevel=3, mtime=0
    )
    digest = hashlib.sha256(raw).hexdigest()
    asset = f"{name}-{digest[:12]}.bin"
    manifest[name] = dict(asset=asset, sha=digest)
    (root / asset).write_bytes(packed)
    print(asset, len(packed))
(root / "packed.json").write_text(json.dumps(manifest, indent=2))
