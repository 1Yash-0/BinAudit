import sys
from local_scan import start
from playwright.sync_api import sync_playwright

server = start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    for w in [390, 1280]:
        p = browser.new_page(viewport={"width": w, "height": 844})
        p.on("pageerror", lambda err: print(err))
        p.goto(
            sys.argv[1]
            if len(sys.argv) > 1
            else "http://127.0.0.1:" + str(server.server_port)
        )
        p.wait_for_function("!!original")
        p.evaluate(
            "sample=false; fastOccupied=()=>false; occupied=async()=>false; scan(true)"
        )
        p.locator("#skipEmpty").click(timeout=5000)
        assert p.evaluate("record===null")
        p.evaluate("scan(true)")
        p.locator("#resumeScan").click(timeout=5000)
        p.locator("#previewArea").click(timeout=20000)
        print(
            w, p.locator("#projection").inner_text(), p.locator("#number").inner_text()
        )
        p.locator("#previewArea").click()
        assert p.evaluate(
            "preview===null && record.specialist && document.documentElement.scrollWidth<=innerWidth"
        )
        p.close()
server.shutdown()
