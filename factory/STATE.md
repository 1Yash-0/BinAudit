# BinAudit state

Last updated 2026-12-15 IST · Tuesday hosting milestone, iteration 002.

- Hosting gate passed via the [public Static Space](https://neur0n1-binaudit-hosting.static.hf.space/). A fresh signed-out browser at 360 px toggled between the photo and its saved CPU overlay and played the 7.1 s local scan recording. Public inference is unavailable. A local signed-out Gradio request returned a 640 × 437 PNG with one pretrained mask in 94 ms of reported CPU inference time. The recorded browser run measured 114 ms. These are local hosting-probe timings.
- Gradio ZeroGPU failed after build with `No @spaces.GPU function detected during startup`. Render Free Docker was blocked by missing Render access and a connected deployment source. The existing public Space was switched to Static. Its [repository](https://huggingface.co/spaces/Neur0n1/binaudit-hosting) includes the CPU model and local run instructions.
- Factory goal, roadmap, data workflow and repo license notes are in place. Pytest discovers only `tests/` and caches under ignored `runs/`. Five tests pass on Windows Python 3.12. The archive inspector also passed a valid-pair smoke check and rejected mismatched dimensions.
- DWSD v1 is pinned in `training/dwsd_source.json`. The official ZIP directory lists **784 image/mask pairs** (640 Train, 144 Test). The available archive prefix passed CRC, decode and pair-dimension checks for **144 pairs**. The full archive checksum and full asset manifest are pending. Mendeley’s direct route returned 403, and signed and resumed transfers timed out. A resumable copy remains in `data/raw/DSWD.zip`.
- DWSD samples contain semantic grayscale masks. A class-ID key is still unverified. If DWSD cannot enter the data pipeline at the Tuesday gate, use the same verified Open Images instance subset for both training rows and retain DWSD for a separate semantic diagnostic.
- TACO is excluded from v1. In the 1,500-image local metadata, 715 entries have no license value, 319 say only `CC`, and 466 carry an OpenLitterMap ODbL label. No per-image release-ready subset was verified.
- Waste-model metrics are pending. The hosting probe has its own Gradio entry point for the fixed pretrained model. **Kaggle GPU ledger** totals **0.0 / 10.0 hours** across zero jobs.

## Next session

Start the separate Tuesday data generator and GPU smoke milestone. Resume DWSD or apply the licensed Open Images fallback at the data gate. If live public CPU inference is pursued later, Render access and a compatible deployment source are needed.
