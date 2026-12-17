# BinAudit state

16 Dec 2026 · [Iteration 016](iterations/016.md) · [Live scanner](https://neur0n1-binaudit-hosting.static.hf.space/) 81c7c3f

- Shared FP16 classifier weights. Wet and general masks stay FP32. No occupancy decision changes across 78 household and 74 independent photos. RealWaste 1,166 → 1,167 correct out of 1,292. No retraining. Kaggle GPU 0.0 / 10 h.
- First wet scan 81.36 → 67.87 seconds on 3 Mbps. Warm visits 6.67 → 5.72 s. Compact camera and drop area, report and gallery. Reference material moved to Evidence. Physical phone validation and a smaller wet graph remain open.

16 Dec 2026 · [Iteration 015](iterations/015.md) · [Live campus layout](https://neur0n1-binaudit-hosting.static.hf.space/) 774b997

- Persistent verified model cache. Two return visits averaged 18.55 → 2.03 s unthrottled and 79.90 → 6.67 s at 3 Mbps. No repeat weight or WASM transfers. First slow visit still 81.36 s. Test physical phones and smaller first-download models next.
- New campus panorama and responsive styling. 19 unit tests passed. Local corruption and blocked-storage checks passed. No training. Kaggle GPU 0.0 / 10 h.

16 Dec 2026 · [Iteration 014](iterations/014.md) · [Live scanner](https://neur0n1-binaudit-hosting.static.hf.space/) 35214de

- Wet upload tap-to-mask median 12.85 → 9.03 s, synthetic 7.47 → 3.58 s. Three fresh signed-out Chrome contexts per case per release. Worst final wet tap 22.95 s. Network variability remains high.
- Verified compressed weights, mobile camera input with fixture, explicit brush mode, review, report download and gallery. 19 tests passed. No training. Kaggle 0.0 / 10 GPU hours. Physical phone shutter and network checks remain.

16 Dec 2026 · [Iteration 013](iterations/013.md) · [Live notebook](https://neur0n1-binaudit-hosting.static.hf.space/) 551e2f7

- Rebuilt the inspection, gallery, evidence and report layouts. Signed-out Chrome 158 passed, including mobile widths, 32.6% sample, saved gallery comparisons and PNG export. Design Taste 0 failures and 0 warnings. 19 tests passed. No model changes. Kaggle 0.0 / 10 GPU hours.
- First synthetic scan took 9.69 s in the public run. Investigate cold loading and check physical phones next.

16 Dec 2026 · [Iteration 012](iterations/012.md) · [Live workspace](https://neur0n1-binaudit-hosting.static.hf.space/) 6634b0d

- Published scan progress, mask switch, navigation and gallery search, saved comparisons, keyboard sorting and motion preferences. Signed-out Chrome 158 passed including 360 px layout and reload. 19 local tests passed. No new training or video. Kaggle 0.0 / 10 GPU hours.
- Independent site with both bin masks and empty controls remains outstanding.

16 Dec 2026 · [Iteration 011](iterations/011.md) · [Live workspace](https://neur0n1-binaudit-hosting.static.hf.space/) aa7062b

- Shipped two-pass wet inference and rebuilt navigation, report styling, gallery and evidence. Rejected guarded DWSD fine-tune. Replayed 24-photo area error 3.81 → 3.63 pp and 47-photo error 4.62 → 4.48 pp. Both organic overlaps improved.
- New German-source PackWISE recall 58.48 → 58.12% on 84 eligible frames. Independent Kirsch occupancy paused 22/22 empty and 26/52 occupied. No single verified bin site with both masks and empty controls. Keep both new tests out of tuning.
- 19 tests passed. Signed-out Chrome 158 verified 32.6% wet result, upload, empty pause, report, gallery and responsive layout. Local training 25.08 s. Kaggle 0.0 / 10 GPU hours. No video work or submission.

16 Dec 2026 · [Iteration 010](iterations/010.md) · [Live gallery](https://neur0n1-binaudit-hosting.static.hf.space/#gallery) dfce112

- Kept the existing wet model after joint training on 58 TU Wien and 341 DWSD samples. ReciclAI transfer was worse for organics. No verified third-location whole-bin masks yet.
- New empty check paused 7/7 empties and 9/71 occupied photos retrospectively. Signed-out Chrome checked the uploaded empty photo, mobile widths, 77 gallery records, paused filter and report. 16 tests passed locally.
- Local CUDA joint run 23.65 s. Kaggle GPU 0.0 / 10 h. Rebuilt 134 s narrated screen demo and ZIP. No submission. Next collect independent full-bin masks and empty controls with site IDs.

16 Dec 2026 · [Iteration 009](iterations/009.md) · [Live gallery](https://neur0n1-binaudit-hosting.static.hf.space/#gallery) 3ef6c53

- EfficientNet wet model shipped. Mean area error 3.81 pp on 24 unseen captures from the same household, versus 6.61 pp previously. All six earlier empty controls still failed. Independent Remondis bag pointing 28.7% on 557 eligible frames. Cross-site area validation still needed.
- Signed-out Chrome loaded all 77 comparisons. Fourteen tests passed. ZIP and video rebuilt. Kaggle GPU 0.0 / 10 h. No submissions.

16 Dec 2026 · [Iteration 008](iterations/008.md) · [Live Space](https://neur0n1-binaudit-hosting.static.hf.space/) d851bc6

- New wet model trained on 58 photos, including 36 added mixed captures. Paired MAE on 47 nonempty bins improved from 14.18 to 4.99 pp. Both models falsely scored 6/6 empty controls. All 53 evaluation dates from one previously evaluated household. Keep manual review.
- Signed-out Chrome verified April 19 at 30.8%. Eleven tests passed. Updated local video and ZIP. Kaggle GPU 0.0 / 10 h. Next collect independent empty and mixed benchmarks.

15 Dec 2026 · [Iteration 007](iterations/007.md) · [Live Space](https://neur0n1-binaudit-hosting.static.hf.space/) ceb40dd

- Real-photo inspection UI and separate single-item model shipped. Signed-out Chrome passed, ten tests passed. See results/browser-007.json. Refreshed local video and ZIP. No Kaggle GPU time.
- Australian food vs dry ONNX accuracy 1166/1292 on three complete classes. Mixed-bin area remains unreliable. All 19 new household dates were contaminated. Mean error 27.27 pp, pooled IoU 8.98%. No area evidence across sites. Keep operator review. GitHub, video posting and submission pending.

15 Dec 2026 · [Iteration 006](iterations/006.md) · [Live Space](https://neur0n1-binaudit-hosting.static.hf.space/) 671e828

- All eight wet-only fixed crops matched Python in signed-out Chrome. Original uploads averaged 3.94 pp error. Small positives now show <0.1%. No retraining or fresh test cohort. Kaggle GPU 0.0 / 10 h.
- Verified runs/BinAudit-demo.zip includes models, app, video and draft. GitHub publication, video hosting and submission remain pending with Yash. Multi-site validation still needed.

15 Dec 2026 · Iteration 005 · [Live app](https://neur0n1-binaudit-hosting.static.hf.space/) · Space e93c282

- Signed-out Chrome passed both ONNX models, manual mask review, separate local reports and download. General cold scan 8.52 s and ten warm scans p95 142 ms. Eight tests pass. See [iteration 005](iterations/005.md) and results/browser.json.
- TU Wien first 26 dates exposed 12/12 missed contaminated bins and 2/6 empty false scores for the general scanner. Uploaded photos open in manual mode. Optional Wet model trained separately on 22 dates, selected on six, tested on eight. Local RTX 4060 training and export 4.03 s. Kaggle GPU 0.0 / 10 h.
- April MAE 3.88 pp wet-only vs 16.82 general vs 4.52 always zero. Wet-only flagged 4/4 affected and 1/4 clean but pooled contaminant IoU only 18.3%. One household. No hostel validation. Retire both test sets. DWSD verified 640 train and 144 test pairs, class key unresolved. No DWSD labels used.
- Refreshed runs/BinAudit.mp4 and docs/devpost.md. GitHub, video publishing and submission remain with Yash. Next technical priority is independent multi-site validation including empties.

## Historical baseline · Iteration 004

- [Public browser app](https://neur0n1-binaudit-hosting.static.hf.space/) deployed in Space revision f402b4d. ONNX Runtime Web runs on-device. A clean signed-out Chrome session scored the synthetic sample at 44.1%, detected two misplaced items of four, accepted a separate upload and downloaded a report PNG. Checked layout width at 360 px. Five existing tests pass.
- DWSD training masks and numeric key remain unavailable. TACO lacks verified per-photo licenses. Open Images shards 1–4 yielded 115 verified sources after author grouping and photo hash checks, split 70 train / 15 dev / 15 test / 15 demo. Shard 0 smoke data stays separate. Results and credits live in results/.
- Two CPU runs of six epochs each, 320 px, 160 draws per epoch. Selected the mixed checkpoint on dev. Native/ONNX score parity passed for all 40 dev scenes. Kaggle GPU ledger 0.0 / 10 hours.
- On 120 synthetic scenes the mixed model achieved 2.4 pp MAE and 100% coverage, versus 41.5 pp real-only. It falsely scored 24/24 empty controls. Real dry AP50 was 0.522 across 11 annotated dry items. The generator shares layout and proxy shape designs across splits. Real hostel reliability remains unknown. Keep the empty-bin warning and operator review. Test assets are retired from model selection.
- Local 1080p narrated pitch at runs/BinAudit.mp4, screenshots at runs/live-after.png and runs/live-report.png. Devpost draft in docs/devpost.md. The static Space has the browser app source. No GitHub remote or video-host upload configured.

## 17 Dec 2026 · [Iteration 017](iterations/017.md)
Downloaded and verified BWISD and RECLAIM. Both isolated. Resolve BWISD filename overlaps and near duplicates before training. Unseen mixed wet-bin masks and matched empty controls still needed. No training or deployment. Kaggle GPU 0 h.

## 17 Dec 2026 · [Iteration 018](iterations/018.md)
MTA v8 organic subset downloaded. 86 photos, 26 after burst filtering including 23 mixed. No qualifying unseen bin site with empty controls yet. No training or deployment. Kaggle GPU 0 h.

## 17 Dec 2026 · [Iteration 019](iterations/019.md)
Rejected both decoder updates. Original weights remain live with pause recovery and removal preview on e49eae4. Kaggle 0 h. Next focus on independent bin masks with empty controls and smaller model delivery. No new location benchmark.

## 17 Dec 2026 · [Iteration 020](iterations/020.md)
Live e069c02. Wet payload 14.45 to 12.80 MB, 77 identical replay masks on CPU and WASM. Cold slow 64.30 s, repeat 6.13 s. Student rejected. Kaggle 0 h. Still need independent bin site with empty controls and lower cold latency.

## 17 Dec 2026 · [Iteration 021](iterations/021.md)
Live 1b25cdb. Shared wet check cut household occupied pauses 9 to 4 of 71. All 29 empty controls paused. Kirsch still pauses 26/52 occupied. No mask changes. Slow first scan 49.95 s on a fast case and 64.29 s fallback. CPU only. Next priority real independent empty and occupied bin training data separate from evaluation.
