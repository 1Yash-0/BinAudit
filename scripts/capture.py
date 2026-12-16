"""Record actual browser interactions against the packaged site."""

import json
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path("runs/film")
url = "https://demo.test/"
with sync_playwright() as api:
    b = api.chromium.launch(channel="chrome")
    size = dict(width=1280, height=960)
    p = b.new_page(viewport=size, record_video_dir=root, record_video_size=size)
    start = time.monotonic()
    v = p.video
    p.route(
        url + "**",
        lambda r: r.fulfill(
            path=Path("runs/release")
            / (r.request.url.removeprefix(url) or "index.html")
        ),
    )
    p.goto(url)
    p.wait_for_function("original !== undefined")
    p.set_default_timeout(6000)
    p.evaluate("""()=>{
 let c=document.createElement('div');document.body.append(c)
 c.style='position:fixed;z-index:99999;pointer-events:none;background:#ffb43c;border:3px solid white;box-shadow:0 2px 8px #14292388;border-radius:50%;width:19px;height:19px;transform:translate(-50%,-50%);left:-40px'
 document.onmousemove=e=>{c.style.left=e.clientX+'px';c.style.top=e.clientY+'px'}
 document.onmousedown=()=>c.animate([{scale:1},{scale:2},{scale:1}],350)
 }""")
    cuts = []

    def mark():
        cuts.append(round(time.monotonic() - start, 3))
        print(len(cuts) - 1, cuts[-1], flush=True)

    def wait(ms=650):
        p.wait_for_timeout(ms)

    def move(sel, x=0.5, y=0.5):
        l = p.locator(sel).first
        l.scroll_into_view_if_needed()
        r = l.bounding_box()
        p.mouse.move(r["x"] + x * r["width"], r["y"] + y * r["height"], steps=22)

    def click(key):
        move("#" + key)
        wait(120)
        p.mouse.click(
            **p.evaluate(
                "k=>{let r=document.getElementById(k).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}",
                key,
            )
        )
        wait()

    try:
        mark()
        wait()
        move("#photo", 0.4, 0.34)
        wait(1200)
        mark()
        click("floorTab")
        wait()
        click("scanTab")
        mark()
        move("#floor")
        p.select_option("#floor", "3")
        wait()
        move("#bin")
        wait()
        move("#run")
        mark()
        click("run")
        p.wait_for_function("record && record.specialist")
        wait()
        move("#compare", 0.97)
        p.mouse.down()
        move("#compare", 0.02)
        wait()
        move("#compare", 0.98)
        p.mouse.up()
        wait()
        mark()
        move("#number")
        wait()
        move("#photo", 0.4, 0.45)
        wait()
        mark()
        p.set_input_files(
            "#file", "runs/tuw/extra-2024-03-12_16%3A48%3A15.583574-images.png"
        )
        wait()
        click("wetRun")
        p.wait_for_function("el('message').innerText.includes('Possibly empty')")
        wait(1300)
        click("empty")
        mark()
        click("realSample")
        click("next")
        click("run")
        p.wait_for_selector("#confirm")
        wait()
        move("#tips")
        wait()
        mark()
        click("edit")
        p.select_option("#brush", index=2)
        move("#photo", 0.42, 0.48)
        p.mouse.down()
        move("#photo", 0.52, 0.48)
        p.mouse.up()
        wait()
        click("undo")
        click("check")
        mark()
        click("save")
        wait()
        click("download")
        wait()
        mark()
        click("galleryTab")
        p.wait_for_selector("#cases article")
        move("#cohort")
        p.select_option("#cohort", "all")
        wait()
        move("#cases figure div")
        p.mouse.wheel(0, 380)
        wait()
        mark()
        move("#outcome")
        p.select_option("#outcome", "Worse")
        wait()
        move("#cases figure:nth-child(3) div")
        p.locator("#cases figure:nth-child(3) div").first.click()
        wait(1400)
        p.click("#close")
        wait()
        mark()
        click("proofTab")
        wait()
        move("#proof article")
        wait()
        p.mouse.wheel(0, 260)
        wait()
        mark()
        p.evaluate(
            "el('truckResult').scrollIntoView({block:'center',behavior:'smooth'})"
        )
        wait(1200)
        move("#truckResult")
        wait()
        mark()
        click("floorTab")
        wait()
        click("scanTab")
        click("realSample")
        click("run")
        wait(1200)
        mark()
    finally:
        p.screenshot(path="runs/end.png")
        p.context.close()
        v.save_as(root / "screen.webm")
        b.close()
        (root / "cuts.json").write_text(json.dumps(cuts))
