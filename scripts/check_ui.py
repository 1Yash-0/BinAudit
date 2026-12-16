"""Exercise the deployed workflow in a disposable signed-out browser."""

import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

url = sys.argv[1]
with sync_playwright() as api:
    browser = api.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1280, "height": 980})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if url == "local":
        url = "https://demo.test/"
        page.route(
            "https://demo.test/**",
            lambda route: route.fulfill(
                path=Path("runs/release")
                / (route.request.url.split("/")[-1] or "index.html")
            ),
        )
    page.on(
        "response",
        lambda r: (
            print(r.status, r.url.split("?")[0], flush=True)
            if r.status >= 400
            else None
        ),
    )
    page.goto(url, timeout=120000)
    print(page.title(), errors, flush=True)
    page.wait_for_function("original !== undefined", timeout=120000)
    page.screenshot(path="runs/landing.png")
    for width in (360, 768, 1280):
        page.set_viewport_size({"width": width, "height": 980})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.screenshot(path=f"runs/inspect-{width}.png", full_page=True)
    page.click("#run")
    page.wait_for_function("record && record.specialist", timeout=120000)
    assert page.inner_text("#number") == "30.8%"
    assert page.is_hidden("#confirm")
    page.screenshot(path="runs/new-mask.png")
    page.click("#next")
    page.wait_for_function("!field")
    page.screenshot(path="runs/before.png")

    def scan():
        start = time.perf_counter()
        page.click("#run")
        page.wait_for_selector("#confirm", timeout=90000)
        return time.perf_counter() - start

    cold = scan()
    print(page.inner_text("#review"), flush=True)
    page.screenshot(path="runs/after.png")
    assert page.inner_text("#number") == "44.1%"
    page.click("#language")
    assert "में" in page.inner_text("#tips")
    page.click("#language")
    page.focus("#compare")
    page.keyboard.press("Home")
    assert page.input_value("#compare") == "0"
    page.keyboard.press("End")
    page.check("#check")
    page.click("#save")
    page.screenshot(path="runs/report.png")
    with page.expect_download() as d:
        page.click("#download")
    d.value.save_as("runs/card.png")
    page.click("#personal")
    assert "0 saved" in page.inner_text("#summary")
    page.click("#scanTab")
    warm = [scan() for _ in range(10)]
    page.click("#empty")
    assert page.is_hidden("#confirm")
    page.set_input_files("#file", "runs/release/sample1.jpg")
    page.wait_for_function("!sample")
    assert page.is_visible("#tools")
    page.click("#material")
    page.wait_for_function(
        "document.querySelector('#reading').innerText.includes('Likely')",
        timeout=120000,
    )
    assert page.is_hidden("#confirm")
    page.click("#photo")
    assert page.inner_text("#number") == "0.0%"
    page.select_option("#brush", index=1)
    page.click("#photo", position={"x": 60, "y": 60})
    assert page.inner_text("#number") == "50.0%"
    page.click("#undo")
    assert page.inner_text("#number") == "0.0%"
    page.check("#check")
    page.click("#save")
    assert "corrected" in page.inner_text("#trend")
    page.click("#scanTab")
    page.select_option("#bin", index=1)
    import cv2

    key = "non-organic-2024-04-19"
    image = cv2.imread(f"runs/tuw/{key}-images.png")
    h, w = image.shape[:2]
    crop = image[:, (w - h) // 2 : (w + h) // 2]
    cv2.imwrite(
        "runs/probe.png", cv2.resize(crop, (640, 640), interpolation=cv2.INTER_AREA)
    )
    page.set_input_files("#file", "runs/probe.png")
    page.wait_for_selector("#tools")
    page.click("#wetRun")
    page.wait_for_selector("#confirm", timeout=90000)
    score = float(page.inner_text("#number").strip("%"))
    expected = next(
        r["after"]["score"]
        for r in json.loads(Path("results/refined.json").read_text())["rows"]
        if r["key"] == key
    )
    assert abs(score - expected) < 0.2, (score, expected)
    page.click("#proofTab")
    page.wait_for_function(
        "document.querySelector('#wetView').naturalWidth>0", timeout=60000
    )
    page.wait_for_function("document.querySelector('#materials').rows.length===4")
    assert "27.3" in page.inner_text("#challenge")
    page.locator("#proof article").first.screenshot(path="runs/april.png")
    page.wait_for_function(
        "document.querySelector('#prediction').naturalWidth>0", timeout=60000
    )
    page.screenshot(path="runs/proof.png", full_page=True)
    page.select_option("#case", index=0)
    assert "Empty" in page.inner_text("#referenceTitle")
    page.set_viewport_size({"width": 360, "height": 800})
    for tab in ["proofTab", "floorTab", "scanTab"]:
        page.click("#" + tab)
        assert page.evaluate("document.documentElement.scrollWidth<=360"), tab
    assert not errors, errors
    results = {
        "url": url,
        "wet_score": score,
        "cold": cold,
        "warm": warm,
        "p95": max(warm),
        "browser": browser.version,
    }
    print(results)
    Path("runs/timing.json").write_text(json.dumps(results, indent=2))
    browser.close()
