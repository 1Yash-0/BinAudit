# BinAudit roadmap

All dates and times are IST. GPU caps include failed jobs. Stop after two failures with the same cause and record the blocker.

| Date | Priority | Milestone | Pass condition | Kaggle GPU cap |
| --- | --- | --- | --- | ---: |
| Mon 14 Dec | Must | Factory and DWSD | Factory files, verified DWSD source and asset manifests, TACO decision, legacy hostel notes, and scoped pytest discovery | 0 h |
| Tue 15 Dec | Must | Hosting proof | A signed-out Gradio ZeroGPU request loads ONNX on CPU and returns an overlay, or the first viable fallback is verified | 0 h |
| Tue 15 Dec | Must | Data generator and GPU smoke | Licensed Open Images cutouts, deterministic 120-scene benchmark plus negatives, passing split checks, sealed fixtures absent from Kaggle training input, and a usable smoke checkpoint | 0.5 h |
| Wed 16 Dec | Must | Matched training and scan | Both runs produce configs, checkpoints and dev metrics. A local scan produces masks, a score or abstention, and an item correction | 5.5 h |
| Thu 17 Dec | Must | Freeze, benchmark and report | ONNX passes dev parity before freeze. A script generates a sealed benchmark table. The mobile flow downloads a weekly PNG | 2 h recovery reserve |
| Fri 18 Dec | Must | Final hosted build | Signed-out mobile flow, cold-start sample history and warm latency verified. For a static release, verify the public sample and the local scan separately | 2 h final reserve |
| Sat 19 Dec | Must | Submission package | Captioned 2:45 video, public README, and Devpost description and theme paragraph are ready. Every product metric traces to script output | 0 h |
| Sun 20 Dec | Must | Submit | Public links work by 6 PM. Save Devpost submission confirmation by 9 PM | 0 h |

## Release decisions

- Reserve the first free ZeroGPU slot for BinAudit. Use Gradio with ONNX Runtime on CPU and no GPU allocation per request. If the Tuesday proof fails, try Render Free Docker with ten sequential anonymous scans, stable service and measured peak RSS below 512 MB. If that fails, use a free Static Space with a bundled interactive sample and recorded local scan.
- Start with 120 non-empty test scenes across four streams and five contamination bands, plus 24 negatives. Expand to 240 only after Tuesday’s split checks pass. Use Open Images masked cutouts first, with generated assets for gaps. Split source groups before compositing. Freeze model and thresholds before the sealed test.
- Match model initialization and optimizer steps across both trained rows. Score the visible wrong-stream share of all visible waste. Charge unscored non-empty scenes 100 percentage points in headline MAE and publish coverage.
- DWSD v1 stores semantic masks. Use a verified label key before mapping DWSD to item classes. If DWSD mapping or the full archive is unavailable at the data gate, train both rows on the same licensed Open Images instance subset and keep DWSD as a pending semantic diagnostic. For verified DWSD foreground labels, report dry foreground pixel IoU. Reserve real instance AP for held-out data with actual instance annotations.
- **Should** work includes paired bootstrap intervals and bilingual polish. **Optional** features go after the submission package. Cut QR and CSV first, then offline/voice and separate packaging, then secondary charts.
- Work one milestone per session. Update `STATE.md` and add one short numbered iteration before closing. Total GPU budget is **10 hours**.
