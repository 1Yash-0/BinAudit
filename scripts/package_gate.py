from pathlib import Path
import hashlib, gzip, json
import numpy as np
from onnx import helper as h, numpy_helper, checker
from training.shared_gate import graph, work

m = graph()
with np.load(work / "shared-head.npz") as f:
    for k in ("weight", "bias"):
        m.graph.initializer.append(
            numpy_helper.from_array(f[k].astype("float32"), "gate_" + k)
        )
m.graph.node.append(
    h.make_node(
        "Gemm", ["features", "gate_weight", "gate_bias"], ["presence"], transB=1
    )
)
del m.graph.output[-1]
m.graph.output.append(h.make_tensor_value_info("presence", 1, [1, 1]))
checker.check_model(m)
raw = m.SerializeToString()
sha = hashlib.sha256(raw).hexdigest()
root = Path("runs/gate-release")
root.mkdir(exist_ok=True)
name = "wet-" + sha[:12]
packed = gzip.compress(b"".join(raw[i::4] for i in range(4)), compresslevel=3, mtime=0)
(root / (name + ".bin")).write_bytes(packed)
(root / (name + ".onnx")).write_bytes(raw)
manifest = json.loads(Path("runs/release/packed.json").read_text())
manifest["pyramid"] = dict(asset=name + ".bin", sha=sha, raw=name + ".onnx")
(root / "packed-gate.json").write_text(json.dumps(manifest, indent=2))
for file in ("index.html", "audit.js"):
    (root / file).write_bytes((Path("app") / file).read_bytes())
print(name, len(packed))
