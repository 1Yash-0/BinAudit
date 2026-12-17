"""Fresh then two new tabs in the same anonymous browser context. HTTP cache stays enabled."""

import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

url = "https://neur0n1-binaudit-hosting.static.hf.space/"
if len(sys.argv) > 3:
    url = sys.argv[3]
slow = sys.argv[2] == "slow"
rows = []
with sync_playwright() as api:
    b = api.chromium.launch(channel="chrome")
    context = b.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
    )
    for visit in range(1 if len(sys.argv) > 4 else 3):
        p = context.new_page()
        p.set_default_timeout(270000)
        c = context.new_cdp_session(p)
        c.send("Network.enable")
        if slow:
            c.send(
                "Network.emulateNetworkConditions",
                dict(
                    offline=False,
                    latency=150,
                    downloadThroughput=375000,
                    uploadThroughput=125000,
                    connectionType="cellular3g",
                ),
            )
        ids = set()
        sizes = []

        def request(e):
            if e["request"]["url"].split("?")[0].endswith((".bin", ".onnx", ".wasm")):
                ids.add(e["requestId"])

        c.on("Network.requestWillBeSent", request)
        c.on(
            "Network.loadingFinished",
            lambda e: (
                sizes.append(e["encodedDataLength"]) if e["requestId"] in ids else None
            ),
        )
        t = time.perf_counter()
        p.goto(url, wait_until="domcontentloaded")
        p.wait_for_function("!!original")
        p.set_input_files(
            "#file", sys.argv[4] if len(sys.argv) > 4 else "runs/probe.png"
        )
        p.wait_for_function("!sample && !photoLoading")
        p.evaluate(
            "el('run').addEventListener('click',()=>window.tapTime=performance.now(),{once:true})"
        )
        p.tap("#run")
        p.wait_for_function("record && !el('run').disabled")
        scan = p.evaluate(
            "()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve((performance.now()-tapTime)/1000))))"
        )
        elapsed = time.perf_counter() - t
        score = p.inner_text("#number")
        if len(sys.argv) <= 4:
            assert score == "32.6%"
        rows.append(
            dict(
                visit=visit,
                seconds=elapsed,
                tap=scan,
                model_requests=len(ids),
                encoded_bytes=sum(sizes),
                score=score,
                chrome=b.version,
            )
        )
        print(rows[-1], flush=True)
        Path(f"runs/{sys.argv[1]}-{sys.argv[2]}.json").write_text(
            json.dumps(rows, indent=2)
        )
        p.close()
    b.close()
