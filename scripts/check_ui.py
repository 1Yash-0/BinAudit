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
    weights = []
    page.on(
        "request",
        lambda req: (
            weights.append(req.url.split("/")[-1])
            if req.url.endswith((".bin", ".onnx"))
            else None
        ),
    )
    page.on("pageerror", lambda e: errors.append(str(e)))
    if url == "local":
        url = "https://demo.test/"
        page.route(
            "https://demo.test/**",
            lambda route: route.fulfill(
                path=Path("runs/release")
                / (route.request.url.removeprefix(url) or "index.html")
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
    opening = page.inner_text("#number")
    print("Opening", opening, flush=True)
    assert page.is_hidden("#confirm")
    page.wait_for_timeout(350)
    assert page.evaluate(
        "document.fonts.check('500 16px \"Instrument Sans\"') && document.querySelector('#locationSlot #settings')!==null"
    )
    page.screenshot(path="runs/new-mask.png")
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("window.scrollTo(0,0)")
    page.wait_for_timeout(350)
    page.screenshot(path="runs/field-mobile.png")
    page.set_viewport_size({"width": 1280, "height": 980})
    page.click("#maskSwitch")
    assert page.input_value("#compare") == "0"
    page.keyboard.press("Space")
    assert page.input_value("#compare") == "100"
    assert page.is_hidden("#scanStage")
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
    page.wait_for_timeout(400)
    assert page.is_visible("#reportSlot #settings")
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
    assert page.is_hidden("#tools")
    page.click("#moreScans summary")
    page.click("#material")
    page.wait_for_function(
        "document.querySelector('#reading').innerText.includes('Likely')",
        timeout=120000,
    )
    assert page.is_hidden("#confirm")
    page.click("#edit")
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
    page.wait_for_function("!sample && !photoLoading")
    page.click("#run")
    page.wait_for_selector("#confirm", timeout=90000)
    score = float(page.inner_text("#number").strip("%"))
    expected = next(
        r["mirror"]["score"]
        for r in json.loads(Path("results/gallery.json").read_text())["replay"]["rows"]
        if r["key"] == key
    )
    assert abs(float(opening.strip("%")) - expected) < 0.2
    assert abs(score - expected) < 0.2, (score, expected)
    empty = "runs/tuw/extra-2024-03-12_16%3A48%3A15.583574-images.png"
    page.set_input_files("#file", empty)
    page.wait_for_function("!sample && !photoLoading")
    page.click("#run")
    page.wait_for_function(
        "document.querySelector('#message').innerText.includes('Possibly empty')",
        timeout=25000,
    )
    assert page.is_hidden("#confirm") and page.inner_text("#number") == "—"
    page.screenshot(path="runs/emptycheck.png")
    page.click("#proofTab")
    page.click("#oldEvidence summary")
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
    page.click("#galleryTab")
    page.wait_for_function(
        "document.querySelectorAll('#cases article').length===6 && Array.from(document.querySelectorAll('#cases img')).every(i=>i.naturalWidth===2496)",
        timeout=90000,
    )
    assert "24 matching" in page.inner_text("#total")
    page.wait_for_timeout(350)
    page.screenshot(path="runs/gallery-live.png")
    assert not page.locator("#cases .loading").count()
    heart = page.locator(".heart").first
    heart.click()
    page.click("#onlySaved")
    assert page.inner_text("#total").startswith("1 ")
    page.click("#openSearch")
    page.fill("#query", "1999")
    assert "No matches" in page.inner_text("#total")
    page.keyboard.press("Escape")
    assert page.inner_text("#total").startswith("1 ")
    page.click("#sortButton")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    assert page.inner_text("#sortButton") == "Biggest gain"
    page.reload()
    page.wait_for_selector(".heart")
    assert "1" in page.inner_text("#onlySaved")
    page.click("#onlySaved")
    heart.click()
    assert "0" in page.inner_text("#onlySaved")
    page.click("#resetGallery")
    page.click("#proofTab")
    page.click("#galleryTab")
    page.locator("#cases figure div").first.click()
    assert page.is_visible("#preview")
    page.keyboard.press("ArrowRight")
    assert "Single pass" in page.inner_text("#caption")
    page.click("#nextView")
    assert "Two passes" in page.inner_text("#caption")
    page.click("#close")
    page.click("#forward")
    assert "7–12" in page.inner_text("#position")
    page.select_option("#cohort", "replay")
    page.select_option("#pair", "original,current")
    for label, n in [("Better", 23), ("Worse", 21), ("Tie", 3), ("Empty", 6)]:
        page.select_option("#outcome", label)
        assert page.inner_text("#total").startswith(str(n) + " ")
    page.click("#resetGallery")
    page.select_option("#cohort", "all")
    assert "77 matching" in page.inner_text("#total")
    page.select_option("#outcome", "Paused")
    assert "15 matching" in page.inner_text("#total"), page.inner_text("#total")
    page.go_back()
    assert page.is_visible("#proof")
    page.go_forward()
    assert page.is_visible("#gallery")
    page.set_viewport_size({"width": 360, "height": 800})
    page.emulate_media(reduced_motion="reduce")
    page.click("#openSearch")
    page.click("#sortButton")
    assert page.evaluate(
        "document.querySelector('#sortList').getBoundingClientRect().right<=innerWidth"
    )
    page.screenshot(path="runs/gallery-mobile.png")
    page.keyboard.press("Escape")
    assert page.is_hidden("#sortList")
    assert page.evaluate(
        "getComputedStyle(document.querySelector('.glide')).transitionDuration==='0s'"
    )
    for tab in ["galleryTab", "proofTab", "floorTab", "scanTab"]:
        page.click("#" + tab)
        assert page.evaluate("document.documentElement.scrollWidth<=360"), tab
    assert page.get_attribute("#camera", "capture") == "environment"
    page.set_input_files("#camera", "runs/probe.png")
    page.wait_for_function("!photoLoading && !sample")
    assert page.is_hidden("#tools")
    page.select_option("#bin", index=1)
    page.click("#run")
    page.wait_for_selector("#confirm")
    assert page.inner_text("#number") == "32.6%"
    page.screenshot(path="runs/review14.png")
    page.click("#edit")
    assert page.is_visible("#tools")
    page.click("#done")
    assert page.is_hidden("#tools")
    assert page.inner_text("#number") == "32.6%"
    print(weights, flush=True)
    assert "item-head.bin" in weights and "material.onnx" not in weights
    for name in ["occupancy", "pyramid", "model"]:
        assert name + ".onnx" not in weights and any(
            asset.startswith(name + "-") for asset in weights
        )
    # A reloaded tab must reuse all three wet-scan assets.
    assert weights.count("runtime-gzip.bin") == 1
    for prefix in ("occupancy-", "pyramid-"):
        assert sum(f.startswith(prefix) for f in weights) == 1
    assert (
        page.evaluate("""async()=>{
        const storage=await caches.open('binaudit-models-v1')
        const paths=(await storage.keys()).map(k=>k.url.split('/').pop()).sort()
        return paths.join(',')
    }""")
        == "material,model,occupancy,pyramid,runtime"
    )
    if url == "https://demo.test/":
        assert page.evaluate("""async()=>{
          const storage=await caches.open('binaudit-models-v1')
          const path=new URL('./_models/pyramid',location.href)
          const response=await storage.match(path)
          await storage.put(path,new Response('broken',{headers:response.headers}))
          const recovered=await weightsFor('pyramid')
          const hash=response.headers.get('X-Model-Hash')
          if(!await verified(recovered,hash))return false
          const originalOpen=caches.open
          try{
            caches.open=()=>Promise.reject(new Error('Blocked'))
            return await verified(await weightsFor('pyramid'),hash)
          }finally{caches.open=originalOpen}
        }""")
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
