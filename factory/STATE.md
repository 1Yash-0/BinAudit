# BinAudit state

Last updated 2026-12-15 IST · CPU smoke test, iteration 003.

- **Smoke test only.** DWSD has CC BY 4.0 terms but the 114,095,343-byte prefix ends before the first Train mask at offset 251,042,320. The numeric key remains unverified. Zero usable training pairs.
- Open Images V7 validation subset, mask shard 0. Ten Flickr pages confirmed CC BY 2.0 and two returned 404 and were excluded. Google annotations are CC BY 4.0. Tomato, Bread and Orange (fruit) masks became single-class food proxies using the largest external contour. Unique image IDs and author profiles, pairwise perceptual hash distances above six. Reserve all ten IDs from later benchmarks. Local attribution and split manifest at `runs/oi/smoke/manifest.json`.
- Train/validation/held-out counts were 6/2/2 photos and 22/2/3 masks. YOLO11n-seg at 256 px completed three CPU batches, validation and reload of `runs/segment/runs/oi/trial/weights/last.pt`. The first held-out photo returned 32 predictions at 0.25 confidence for one annotated tomato. See `runs/oi/smoke/held.jpg`. This overprediction is a smoke observation only. GPU use 0 hours.

- Hosting gate passed via the [public Static Space](https://neur0n1-binaudit-hosting.static.hf.space/). A fresh signed-out browser at 360 px toggled between the photo and its saved CPU overlay and played the 7.1 s local scan recording. Public inference is unavailable. A local signed-out Gradio request returned a 640 × 437 PNG with one pretrained mask in 94 ms of reported CPU inference time. The recorded browser run measured 114 ms. These are local hosting-probe timings.
- Gradio ZeroGPU failed after build with `No @spaces.GPU function detected during startup`. Render Free Docker was blocked by missing Render access and a connected deployment source. The existing public Space was switched to Static. Its [repository](https://huggingface.co/spaces/Neur0n1/binaudit-hosting) includes the CPU model and local run instructions.
- Factory goal, roadmap, data workflow and repo license notes are in place. Pytest discovers only `tests/` and caches under ignored `runs/`. Five tests pass on Windows Python 3.12. The archive inspector also passed a valid-pair smoke check and rejected mismatched dimensions.
- DWSD v1 is pinned in `training/dwsd_source.json`. The official ZIP directory lists **784 image/mask pairs** (640 Train, 144 Test). The available archive prefix passed CRC, decode and pair-dimension checks for **144 pairs**. The full archive checksum and full asset manifest are pending. Mendeley’s direct route returned 403, and signed and resumed transfers timed out. A resumable copy remains in `data/raw/DSWD.zip`.
- DWSD samples contain semantic grayscale masks. A class-ID key is still unverified. If DWSD cannot enter the data pipeline at the Tuesday gate, use the same verified Open Images instance subset for both training rows and retain DWSD for a separate semantic diagnostic.
- TACO is excluded from v1. In the 1,500-image local metadata, 715 entries have no license value, 319 say only `CC`, and 466 carry an OpenLitterMap ODbL label. No per-image release-ready subset was verified.
- Waste-model metrics are pending. The hosting probe has its own Gradio entry point for the fixed pretrained model. **Kaggle GPU ledger** totals **0.0 / 10.0 hours** across zero jobs.

## Next session

Expand verified training sources and build the source-separated scene generator. The four-stream benchmark and training remain pending.
