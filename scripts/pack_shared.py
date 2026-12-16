"""Pack shared FP16 classifier weights after the evaluation gates pass."""

from pathlib import Path
import json, gzip, hashlib
import numpy as np

root = Path("runs/release")


def read(key):
    return json.loads(Path("results/" + key + ".json").read_text())


def sha(b):
    return hashlib.sha256(b).hexdigest()


assert read("quantization")["occupancy"]["half"]["changed"] == 0
assert read("kirsch-half")["rows"] == read("kirsch")["rows"]
assert all(v["half"] >= v["original"] for v in read("material-half").values())
base, other = [
    Path("runs/quant/" + n + "-half.onnx").read_bytes()
    for n in ("occupancy", "material")
]
assert sha(base) == read("kirsch-half")["model"]
diff = np.flatnonzero(np.frombuffer(base, "u1") != np.frombuffer(other, "u1"))
start, end = int(diff.min()), int(diff.max() + 1)
patch = other[start:end]
assert len(patch) < 4096 and base[:start] + patch + base[end:] == other
packed = gzip.compress(base[::2] + base[1::2], compresslevel=5, mtime=0)
(root / "occupancy-half.bin").write_bytes(packed)
(root / "item-head.bin").write_bytes(patch)
(root / "occupancy-half.onnx").write_bytes(base)
info = dict(
    occupancy=sha(base),
    material=sha(other),
    offset=start,
    download=len(packed),
    extra=len(patch),
)
Path("results/shared.json").write_text(json.dumps(info, indent=2))
print(info)
