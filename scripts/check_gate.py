from local_scan import start
from playwright.sync_api import sync_playwright
from pathlib import Path
import json, base64, cv2, numpy as np

root = Path("runs/release")
work = Path("runs/refine")
previous = json.loads((root / "packed-wet.json").read_text())["pyramid"]["raw"]
server = start()
with sync_playwright() as api:
    browser = api.chromium.launch(channel="chrome")
    p = browser.new_page()
    p.goto("http://127.0.0.1:" + str(server.server_port))
    p.wait_for_function("!!original")
    p.evaluate(
        """async path=>{
      window.newNet=await model('pyramid')
      window.oldNet=await ort.InferenceSession.create(path,{executionProviders:['wasm']})
      window.testInput=async x=>newNet.run({images:new ort.Tensor('float32',x,[1,3,320,320])})
    }""",
        previous,
    )
    result = {}
    for source in ("occupancy", "kirsch-half"):
        rows = json.loads(Path("results/" + source + ".json").read_text())["rows"]
        counts = dict(
            n=len(rows),
            empty=0,
            missed=0,
            fast=0,
            paused=0,
            old_paused=0,
            changed_logits=0,
        )
        for row in rows:
            if source == "occupancy":
                with np.load(work / (row["key"] + ".npz")) as f:
                    x = cv2.resize(f["photo"], (320, 320), interpolation=cv2.INTER_AREA)
                fast, diff = p.evaluate(
                    """async raw=>{
                  const b=atob(raw), x=new Float32Array(307200)
                  for(let i=0;i<102400;i++)for(let c=0;c<3;c++)x[c*102400+i]=b.charCodeAt(3*i+c)/255
                  let diff=0,fast
                  for(let pass=0;pass<2;pass++){
                    const u=pass?x.map((_,i)=>x[i+319-2*(i%320)]):x
                    const out=await testInput(u)
                    if(!pass)fast=fastOccupied(out)
                    const prev=await oldNet.run({images:new ort.Tensor('float32',u,[1,3,320,320])})
                    diff+=out['703'].data.filter((v,i)=>prev['703'].data[i]!==v).length
                  }
                  return [fast,diff]
                }""",
                    base64.b64encode(x).decode(),
                )
                empty = row["empty"]
                old = row["logit"] >= np.log(9)
                counts["changed_logits"] += diff
            else:
                p.set_input_files("#file", Path("runs/kirsch/real") / row["image"])
                p.wait_for_function("!sample && !photoLoading")
                fast, old = p.evaluate("""async()=>{
                  const input=new Float32Array(307200), a=original.data
                  for(let i=0;i<102400;i++)for(let c=0;c<3;c++){
                    const k=(Math.floor(i/320)*1280+(i%320)*2)*4+c
                    input[c*102400+i]=Math.round((a[k]+a[k+4]+a[k+2560]+a[k+2564])/4)/255
                  }
                  return [fastOccupied(await testInput(input)),await occupied()]
                }""")
                assert old == row["present"]
                empty = row["image"].startswith("empty/")
            counts["empty"] += int(empty)
            counts["fast"] += int(fast)
            counts["missed"] += int(empty and (fast or old))
            counts["old_paused"] += int(not empty and not old)
            counts["paused"] += int(not empty and not (fast or old))
        if source != "occupancy":
            del counts["changed_logits"]
        print(source, counts, flush=True)
        result[source] = counts
    p.set_input_files("#file", "runs/probe.png")
    p.wait_for_function("!sample && !photoLoading")
    print(
        p.evaluate(
            """async()=>{let used=false;const check=occupied;occupied=()=>{used=true;return check()};await scan(true);return [used,record?.score]}"""
        )
    )
    for counts in result.values():
        assert counts["missed"] == 0 and counts["paused"] <= counts["old_paused"]
    assert result["occupancy"]["changed_logits"] == 0
    Path("results/gate-browser.json").write_text(json.dumps(result, indent=2))

server.shutdown()
