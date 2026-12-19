"""Replay frozen wet holdout crops and original PNGs in a fresh Chrome profile."""

import json
import sys
from pathlib import Path

import cv2
from playwright.sync_api import sync_playwright

url = sys.argv[1]
rows = json.loads(Path("results/gallery.json").read_text())["replay"]["rows"]
measurements = []
with sync_playwright() as api:
    browser = api.chromium.launch(channel="chrome")
    page = browser.new_page()
    if url == "local":
        url = "https://demo.test/"
        page.route(
            "https://demo.test/**",
            lambda route: route.fulfill(
                path=Path("runs/release")
                / (route.request.url.split("/")[-1] or "index.html")
            ),
        )
    page.goto(url, timeout=120000)
    page.wait_for_function("original !== undefined")
    page.screenshot(path="runs/landing.png")
    page.click("#next")
    page.wait_for_function("!field")
    page.select_option("#bin", index=1)
    for row in rows:
        if row["key"][-10:] < "2024-04-19":
            continue
        key = row["key"]
        source = Path("runs/tuw") / (key + "-images.png")
        image = cv2.imread(str(source))
        h, w = image.shape[:2]
        crop = image[:, (w - h) // 2 : (w + h) // 2]
        probe = Path("runs/probe.png")
        assert cv2.imwrite(
            str(probe), cv2.resize(crop, (640, 640), interpolation=cv2.INTER_AREA)
        )
        result = {
            "key": key,
            "reference": row["truth"],
            "python": row["candidate"]["score"],
        }
        for mode, path in [("crop", probe), ("original", source)]:
            page.set_input_files("#file", path)
            page.wait_for_selector("#tools")
            page.click("#wetRun")
            page.wait_for_selector("#confirm", timeout=90000)
            result[mode] = page.evaluate("record.score")
            display = page.inner_text("#number")
            if 0 < result[mode] < 0.1:
                assert display == "<0.1%"
            else:
                assert abs(float(display.strip("%")) - result[mode]) <= 0.051
            page.context.set_offline(True)
        measurements.append(result)
        print(result, flush=True)
    browser.close()
report = {
    "url": url,
    "rows": measurements,
    "full_upload_mae": sum(abs(r["original"] - r["reference"]) for r in measurements)
    / len(rows),
}
Path("runs/parity.json").write_text(json.dumps(report, indent=2))
assert all(abs(r["python"] - r["crop"]) < 0.2 for r in measurements)
