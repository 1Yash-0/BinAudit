"""Fresh anonymous Chrome context per scan. No user think time or camera capture time."""

import sys, json, time
from pathlib import Path
from playwright.sync_api import sync_playwright

url = "https://neur0n1-binaudit-hosting.static.hf.space/"
out = Path("runs") / ("timing-" + sys.argv[1] + ".json")
rows = []
with sync_playwright() as api:
    browser = api.chromium.launch(channel="chrome")
    for rep in range(3):
        for kind in ["upload", "synthetic"]:
            page = browser.new_page(
                viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
            )
            page.set_default_timeout(120000)
            start = time.perf_counter()
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_function("!!original")
            if kind == "upload":
                page.set_input_files("#file", "runs/probe.png")
                page.wait_for_function("!sample")
            else:
                page.tap("#next")
                page.wait_for_function("!field")
            page.locator("#run").scroll_into_view_if_needed()
            page.evaluate(
                "window.tapTime=0;document.querySelector('#run').addEventListener('click',()=>window.tapTime=performance.now(),{once:true})"
            )
            page.tap("#run")
            page.wait_for_function(
                "!!record && !document.querySelector('#run').disabled"
            )
            scan = page.evaluate(
                "()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve((performance.now()-tapTime)/1000))))"
            )
            total = time.perf_counter() - start
            score = page.inner_text("#number")
            assert score == ("32.6%" if kind == "upload" else "44.1%"), score
            row = dict(
                kind=kind,
                rep=rep,
                scan=scan,
                total=total,
                score=score,
                resources=page.evaluate(
                    "performance.getEntriesByType('resource').filter(r=>/onnx|wasm|bin$/.test(r.name)).map(r=>[r.name.split('/').pop(),Math.round(r.startTime),Math.round(r.duration),r.transferSize])"
                ),
            )
            rows.append(row)
            out.write_text(json.dumps(rows, indent=2))
            print(kind, scan, total, flush=True)
            page.context.close()
    browser.close()
