# BinAudit state

Last updated 2026-12-14 · Monday milestone, iteration 001.

- Factory goal, roadmap, data workflow and repo license notes are in place. Pytest discovers only `tests/` and caches under ignored `runs/`. Five tests pass on Windows Python 3.12. The archive inspector also passed a valid-pair smoke check and rejected mismatched dimensions.
- DWSD v1 is pinned in `training/dwsd_source.json`. The official ZIP directory lists **784 image/mask pairs** (640 Train, 144 Test). The available archive prefix passed CRC, decode and pair-dimension checks for **144 pairs**. The full archive checksum and full asset manifest are pending. Mendeley’s direct route returned 403, and signed and resumed transfers timed out. A resumable copy remains in `data/raw/DSWD.zip`.
- DWSD samples contain semantic grayscale masks. A class-ID key is still unverified. If DWSD cannot enter the data pipeline at the Tuesday gate, use the same verified Open Images instance subset for both training rows and retain DWSD for a separate semantic diagnostic.
- TACO is excluded from v1. In the 1,500-image local metadata, 715 entries have no license value, 319 say only `CC`, and 466 carry an OpenLitterMap ODbL label. No per-image release-ready subset was verified.
- Model metrics are pending. The app and inference modules remain stubs. **Kaggle GPU ledger** totals **0.0 / 10.0 hours** across zero jobs.

## Next session

Prove one signed-out CPU ONNX overlay on the Gradio ZeroGPU Space and apply the published fallback ladder if needed. Ask Yash to create the free Space on-device when reaching that step. In the subsequent data session, resume DWSD, run the archive inspector and apply the Open Images fallback if necessary.
