"""Use the release WASM runtime in signed-out local Chrome on the same 77 crops."""

import base64, json
from pathlib import Path
import numpy as np, cv2
from playwright.sync_api import sync_playwright

root = Path("runs/release")
work = Path("runs/refine")


def serve(r):
    name = r.request.url.split("/")[-1]
    if not name:
        return r.fulfill(
            body='<script src="/ort.wasm.min.js"></script>', content_type="text/html"
        )
    return r.fulfill(path=(work if name == "conservative.onnx" else root) / name)


with sync_playwright() as api:
    browser = api.chromium.launch(channel="chrome")
    p = browser.new_page()
    p.route("https://demo.test/**", serve)
    p.goto("https://demo.test/")
    p.evaluate("""async()=>{
    ort.env.wasm.numThreads=1
    window.sessions=[]
    for(const n of ['pyramid','conservative'])sessions.push(await ort.InferenceSession.create('/'+n+'.onnx',{executionProviders:['wasm']}))
    }""")
    result = {}
    for group in ["fresh", "replay"]:
        rows = json.loads(Path("results/gallery.json").read_text())[group]["rows"]
        changes = []
        for row in rows:
            with np.load(work / (row["key"] + ".npz")) as f:
                photo = cv2.resize(f["photo"], (320, 320), interpolation=cv2.INTER_AREA)
            changes.append(
                p.evaluate(
                    """async src=>{
            const p=atob(src), preds=[]
            for(const session of sessions){
              const sums=new Float32Array(19200)
              for(const flip of [false,true]){
                const x=new Float32Array(307200)
                for(let i=0;i<102400;i++)for(let c=0;c<3;c++)
                  x[102400*c+i]=p.charCodeAt(3*(flip?i+319-2*(i%320):i)+c)/255
                const a=Object.values(await session.run({images:new ort.Tensor('float32',x,[1,3,320,320])}))[0].data
                for(let i=0;i<a.length;i++)sums[i]+=a[flip?i+79-2*(i%80):i]
              }
              preds.push(Array.from({length:6400},(_,i)=>sums[i+12800]>Math.max(sums[i],sums[i+6400])?2:Number(sums[i+6400]>sums[i])))
            }
            return preds[0].filter((v,i)=>v!==preds[1][i]).length
            }""",
                    base64.b64encode(photo).decode(),
                )
            )
        result[group] = dict(images=len(rows), changed_pixels=sum(changes))
        print(result, flush=True)
    Path("results/compact-browser.json").write_text(json.dumps(result, indent=2))
