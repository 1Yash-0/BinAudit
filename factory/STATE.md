# BinAudit state

Last updated 2026-12-14 IST · Tuesday hosting milestone, iteration 002.

- The hosting probe bundle is ready under `runs/hosting/space/`, with a ZIP beside it. A signed-out local HTTP request returned a 640 × 437 PNG with one mask in 94 ms of reported CPU inference time. The rendered mask changes source pixels outside the status badge. This is a pretrained bottle fixture, with no waste-model performance claim. Public verification is pending Space creation.
- Factory goal, roadmap, data workflow and repo license notes are in place. Pytest discovers only `tests/` and caches under ignored `runs/`. Five tests pass on Windows Python 3.12. The archive inspector also passed a valid-pair smoke check and rejected mismatched dimensions.
- DWSD v1 is pinned in `training/dwsd_source.json`. The official ZIP directory lists **784 image/mask pairs** (640 Train, 144 Test). The available archive prefix passed CRC, decode and pair-dimension checks for **144 pairs**. The full archive checksum and full asset manifest are pending. Mendeley’s direct route returned 403, and signed and resumed transfers timed out. A resumable copy remains in `data/raw/DSWD.zip`.
- DWSD samples contain semantic grayscale masks. A class-ID key is still unverified. If DWSD cannot enter the data pipeline at the Tuesday gate, use the same verified Open Images instance subset for both training rows and retain DWSD for a separate semantic diagnostic.
- TACO is excluded from v1. In the 1,500-image local metadata, 715 entries have no license value, 319 say only `CC`, and 466 carry an OpenLitterMap ODbL label. No per-image release-ready subset was verified.
- Waste-model metrics are pending. The hosting probe has its own Gradio entry point for the fixed pretrained model. **Kaggle GPU ledger** totals **0.0 / 10.0 hours** across zero jobs.

## Next session

Yash has been asked to create the public Gradio ZeroGPU Space. Once it exists, upload the bundle with the signed-in on-device CLI and run `scripts/verify_hosting_probe.py` against the public app without cookies or tokens. Apply the published fallback ladder if free ZeroGPU hosting is unavailable. The separate Tuesday data milestone is queued after the hosting gate.
