"""Run the frozen upload gate on the real subset only, through Chrome canvas."""

from pathlib import Path
import json, hashlib, sys
from collections import Counter
from playwright.sync_api import sync_playwright

root = Path("runs/kirsch/real")
files = sorted(root.glob("*/*.png"))
assert Counter(f.parent.name for f in files) == dict(empty=22, full=19, halffull=33)
release = Path("runs/release")
sha = hashlib.sha256((release / "occupancy.onnx").read_bytes()).hexdigest()
assert sha == json.loads(Path("results/occupancy.json").read_text())["sha256"]
variant = "--half" in sys.argv
if variant:
    candidate = Path("runs/quant/occupancy-half.onnx")
    sha = hashlib.sha256(candidate.read_bytes()).hexdigest()
rows = []
with sync_playwright() as api:
    browser = api.chromium.launch(channel="chrome")
    page = browser.new_page()
    url = "https://demo.test/"
    page.route(
        url + "**",
        lambda r: r.fulfill(
            path=release / (r.request.url.removeprefix(url) or "index.html")
        ),
    )
    if not variant:
        candidate = release / "occupancy.onnx"
    page.route(url + "gate.onnx", lambda route: route.fulfill(path=candidate))
    page.goto(url)
    page.wait_for_function("original !== undefined")
    page.evaluate(
        """async()=>{await runtime();preparePhoto=()=>{};occupancySession=await ort.InferenceSession.create('gate.onnx',{executionProviders:['wasm']})}"""
    )
    for f in files:
        page.set_input_files("#file", f)
        page.wait_for_function("!sample && !photoLoading")
        present = page.evaluate("occupied()")
        rows.append(
            dict(
                image=f.relative_to(root).as_posix(),
                sha256=hashlib.sha256(f.read_bytes()).hexdigest(),
                present=present,
            )
        )
    browser.close()
assert len({r["sha256"] for r in rows}) == 74
if variant:
    prev = json.loads(Path("results/kirsch.json").read_text())["rows"]
    print("Changed", sum(a != b for a, b in zip(prev, rows)))
Path("results/kirsch-half.json" if variant else "results/kirsch.json").write_text(
    json.dumps(
        dict(revision="b2a470de0d0c48ff56d714696db37339a6cc4e91", model=sha, rows=rows),
        indent=2,
    )
)
print(Counter((r["image"].split("/")[0], r["present"]) for r in rows))
