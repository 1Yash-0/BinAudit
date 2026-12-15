# BinAudit

Scan a hostel bin, review misplaced items and download a weekly floor report. [Open the browser demo](https://huggingface.co/spaces/Neur0n1/binaudit-hosting).

Select **Scan photo** on the synthetic example. Orange marks misplaced waste. Confirm the visible masks, save the scan and download the report. Sample history uses generated scenes and simulated dates for one example floor. Uploaded photos run locally in your browser. Saved upload summaries stay in that browser, grouped by block, floor and stream.

## Real wet-bin checks

For your own photo, choose Wet and upload a tightly framed bin. Paint the correct and misplaced areas, or select **Try wet-only model** to propose a mask. Choose **Correct by hand** to edit it. Empty bins should be skipped. Manual edits clear automatic item suggestions. Floor reports mark manual and wet-only entries. Only scan summaries stay in local storage.

I used 62 distinct dates from [Florian Wolling and Gabor Pal, TU Wien](https://doi.org/10.48436/27k90-dvw73). The photos and masks are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). I cropped them to squares, resized them and added comparison overlays. One household used a fixed camera. Some contaminants were deliberately added.

- [First check](results/wet.json). The general scanner missed all 12 contaminated bins, flagged one of eight clean bins and scored two of six empty bins. Its mean absolute error on 20 nonempty bins was 10.8 percentage points. Always predicting zero gave 5.8 points. These dates were retired.
- [Separate wet-only experiment](results/specialist.json). A frozen ImageNet ResNet-18 backbone and a trained pixel classifier used 22 dates for training and six for development. Eight later April dates tested both models. The wet-only model flagged four of four affected bins and one of four clean bins. A flag needs only one predicted non-organic pixel. Pooled contaminant IoU was 18.3% at 80 × 80. On April 19 it estimated 5.7% against 32.5% annotated. This experiment had no empty controls.

| April comparison | Mean absolute error (pp) | Nonempty bins scored |
|---|---:|---:|
| General scanner | 16.8 | 7/8 |
| Wet-only | 3.9 | 8/8 |
| Constant zero | 4.5 | 8/8 |

Error uses non-organic pixels divided by all annotated waste pixels in the center crop, compared with the corresponding prediction. Abstentions cost 100 points. Bootstrap intervals in the JSON resample dates within one household. The small sample cannot establish performance in hostels.

## Open Images and synthetic tests

| Training | Synthetic area MAE (pp) | Coverage | Synthetic mask AP50 | Real dry mask AP50 | Laptop CPU p50 / p95 (ms) | Empty false scores |
|---|---:|---:|---:|---:|---:|---:|
| Dev median per bin | 28.8 | 100% | — | — | — | — |
| Real only | 41.5 | 99.2% | .265 | .513 | 24 / 36 | 0/24 |
| Real and generated | 2.4 | 100% | .882 | .522 | 21 / 32 | 24/24 |

The 120 nonempty test scenes use four visible objects on a regular layout. Source photos and background variants are held out, while the generator, layouts and proxy shapes share a design. Synthetic scores measure this restricted task. The real comparison uses 15 Open Images photos with 11 dry annotations. The model has no real hostel validation. Scores cover detected pixels only. Higher confidence wins overlaps. A missing score costs 100 points on a nonempty scene. Timing covers local Python inference and decoding. [Per-stream measurements and raw results](results/benchmark.json) · [Dev selection and export parity](results/freeze.json)

**Skip empty bins.** The selected model scored every empty control. Pad and battery shapes are synthetic, food examples include intact produce, and the bottle and cup categories include varied materials. Check all masks before saving. Unrecognised and covered items can bias the estimate.

## Run and reproduce

Download the [Space files](https://huggingface.co/spaces/Neur0n1/binaudit-hosting/tree/main) and serve their root with `python -m http.server 8000`. Open localhost on port 8000. The browser uses WebAssembly on CPU.

For experiments use Python 3.12, Ultralytics 8.4.191, ONNX 1.20.1, ONNX Runtime 1.23.2, ImageHash, requests, Pillow, NumPy and OpenCV. Place the [pretrained checkpoint](https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n-seg.pt) under `runs/hosting/`. Run these from the repo root in order.

1. `python -m training.sources` verifies public photo licenses. Availability can change. Use the frozen [attribution and split manifest](results/sources.json) to check source IDs before reproducing.
2. `python -m training.scenes` generates masks and split lists. Open Images validation photos form a project-specific pool. Group by photo and author, reject near-duplicates and keep the earlier smoke shard out. Mask crops and resized composites adapt the credited photos. Generic bottles use ID 0 and cups ID 4. Class 8 covers food, 9 and 10 cover generated proxies. Training polygons use the largest contour.
3. `python -m training.matched` runs six epochs per row, 160 draws per epoch, 320 px, batch eight. Both use the same 70 real sources. The mixed run replaces half of its draws with composites.
4. `python -m scripts.benchmark` selects by dev error and checks ONNX against native scores. Run `python -m scripts.benchmark --test` once after freezing.
5. Install onnxruntime-web 1.22.0 with npm under `runs/web`, then run `python -m scripts.package_demo`. Serve `runs/release` over HTTP. Include the ONNX Runtime license and third-party notices in distributions.

6. Run `python -m scripts.tuw_subset` then `python -m scripts.wet_eval` for the 26-photo comparison. The downloader reads selected ZIP ranges and checks each member CRC. Resume by repeating the download command if rate limited.
7. Run `python -m scripts.wet_split` then `python -m training.wet` for the separate wet experiment. This run used PyTorch 2.11.0, torchvision 0.26.0 and the standard pretrained ResNet-18 weights. Copy `runs/tuw/wet.onnx` to `runs/release/`. The evaluation scripts write the comparison images and JSON there. With Python Playwright and Chrome installed, run `python scripts/check_ui.py local` to verify browser inference and reports.

Open Images photo owners retain [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) terms. Google annotations use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Open Images licenses](https://storage.googleapis.com/openimages/web/factsfigures_v7.html#licenses)

## License

BinAudit and the YOLO11 model use [AGPL-3.0](LICENSE). [Ultralytics licensing](https://www.ultralytics.com/license) · [ONNX Runtime](https://github.com/microsoft/onnxruntime/tree/v1.22.0)
