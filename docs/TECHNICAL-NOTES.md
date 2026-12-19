> Technical notes moved from the old README. The product overview is in [../README.md](../README.md).

# BinAudit

Scan a hostel bin, review misplaced items and download a weekly floor report. [Open the browser demo](https://huggingface.co/spaces/Neur0n1/binaudit-hosting).

Select **Check wet bin** to compare the April 19 estimate with the annotated photo. For the simulated workflow select **Synthetic bin**, then **Scan photo**. Orange marks misplaced waste. Confirm the visible masks, save the scan and download the report. Sample history uses generated scenes and simulated dates for one example floor. Uploaded photos run locally in your browser. Saved upload summaries stay in that browser, grouped by block, floor and stream.

## Mobile model release

The scanner uses FP16 storage for large weights in the bin occupancy and single-item classifiers. It restores FP32 values for computation. The wet and general segmentation graphs retain their original precision. Both classifiers share a 5.21 MB compressed download. Identifying one item adds 1,943 bytes of classifier weights. The browser verifies each reconstructed graph before use.

| Replayed evaluation | Before | Shipped |
|---|---:|---:|
| Wet area error on 24 photos | 3.634 pp | 3.634 pp |
| Wet area error on 47 earlier occupied photos | 4.479 pp | 4.479 pp |
| Empty bins paused, Kirsch | 22/22 | 22/22 |
| Occupied bins paused in error, Kirsch | 26/52 | 26/52 |
| Food vs dry correct, RealWaste | 1,166/1,292 | 1,167/1,292 |

The two smaller wet models each regressed on at least one metric. INT8 increased area error on 24 photos to 3.666 pp. FP16 lowered contaminant overlap on the earlier set from 60.0733% to 60.0661%. The INT8 occupancy candidate changed one household decision. Details are in [candidate results](../results/quantization.json). These are repeated measurements on known datasets.

To rebuild, use the original model files and data as described below. Run python -m scripts.quantize_scan, python -m scripts.quant_material, python scripts/check_kirsch.py --half and python scripts/pack_shared.py. The last command checks the evaluation gates and emits the binary assets. Before publishing any future models, match the digests and head offset in app/audit.js to results/shared.json. Preserve the original FP32 models for baseline reproduction.

## Phone capture and first scan

Choose **Camera** for the rear camera on supported phones or **Upload photo** for an existing image. Check the square crop and the stream, then tap Scan. Touching the picture only paints in **Edit mask** mode. Select Done to return to scrolling. Mask checked enables a reviewed save. A paused scan needs manual review or a skip.

To rebuild the release assets, run python scripts/compress_runtime.py after copying the original ONNX files and ONNX Runtime Web assets into runs/release. This groups the four byte lanes before gzip compression. The loader restores their order and verifies the original SHA-256 digest. Browsers without the required APIs can still use the original files. Opening Inspect starts the shared runtime download. Choosing a photo starts the occupancy and stream models together. Data Saver suppresses speculative model requests when the browser reports that preference.

Run python scripts/time_scan.py LABEL after scripts/check_ui.py has built runs/probe.png. Each run uses three pairs of fresh signed-out Chrome contexts. The fixture enters via the photo input and excludes time spent taking the picture. Measurements depend on the network and do not represent physical phone hardware.

## Repeat visits

The browser keeps verified model and runtime bytes in Cache Storage under binaudit-models-v1. The wet path uses about 34 MB of local storage. Models for other scan types are saved only when requested. Photos never enter this cache. A changed digest or corrupt entry triggers a replacement. Clearing site data, private browsing, storage eviction and changing browser profiles can all require another download. The HTML, manifest and other site assets still need a connection.

Run python scripts/repeat_visit.py LABEL normal and repeat with slow. The script opens the public app in a fresh context, then closes and reopens the tab twice without changing the profile. Slow uses Chrome network emulation with 3 Mbps down, 1 Mbps up and 150 ms latency. Each new tab must recreate the inference session. Model transfer counters cover binary weights and the WASM runtime, excluding the HTML, manifest and interface assets.

## Two-pass wet scanner

Wet uploads now use the same EfficientNet-B0 weights twice. We reverse the horizontal reflection of the second output and add the logits before class selection. A guarded DWSD training run failed the development overlap requirements for organic and contaminant masks and was rejected. On six development photos, a horizontal reflection improved both overlaps and area error. We fixed this choice before the new PackWISE evaluation.

| Previously evaluated photos | Area error, single → two passes | Organic IoU | Contaminant IoU |
|---|---:|---:|---:|
| 24 recent | 3.81 → 3.63 pp | 89.13 → 89.27% | 71.11 → 71.44% |
| 53 earlier | 4.62 → 4.48 pp | 89.28 → 89.52% | 58.97 → 60.07% |

Area error uses full-resolution reference percentages on occupied bins. IoU includes empty controls. Both compare raw masks before occupancy review. The development script uses downsampled masks for exploratory comparisons. [ONNX gallery results](../results/gallery.json) are authoritative. ReciclAI organic pixel recall rose from 74.37% to 74.68%. Dry recall slipped from 77.71% to 77.52% there and from 47.83% to 47.24% on DWSD.

### Two new external checks

- [Roming et al., PackWISE v2](https://fordatis.fraunhofer.de/handle/fordatis/463.2), CC BY 4.0. The material came from Lobbe RSW GmbH in Iserlohn, Germany. No PackWISE images entered training or development. Among 88 publisher test frames, 84 had eligible masks after excluding undefined, tissue, wood and textile. At 80 × 80 resolution, recall over the marked packaging pixels fell from 58.48% to 58.12%. This is a conveyor test with documented material origin. It has no whole-bin contamination labels. [Results](../results/packwise.json)
- [André Kirsch and Jan Rexilius, Vision-Based Autonomous Waste Bin Fill-Level Monitoring with a Micro Aerial Vehicle](https://doi.org/10.1109/IE69249.2026.11539031), [dataset](https://huggingface.co/datasets/akirsch1/waste-bin-dataset), CC BY-SA 4.0. A frozen browser check paused 22/22 empty, 20/33 half-full and 6/19 full real photos. All simulated photos were excluded. No images are republished. The source does not establish a location for this test. [Results](../results/kirsch.json)

We still need an independent site with both real empty bins and pixel masks for occupied bins. The two checks above cannot be pooled to answer that question.

With the existing model cache, run python -m training.views, python -m scripts.field_gallery and python -m scripts.transfer --mirror. Place PackWISE_dataset_v2.zip at runs/packwise.zip and run python -m scripts.packwise with pycocotools. Put the real subset at runs/kirsch/real and run python scripts/check_kirsch.py with Playwright and Chrome. For the rejected training run use python -m training.joint --guarded.

## Single-pass transfer and empty-bin review

The deployed wet model still uses the TU Wien training photos. A second model used 58 household photos and 341 eligible [DWSD](https://data.mendeley.com/datasets/gr99ny6b8p/1) training images. DWSD includes synthetic and real examples. We used [documented labels](https://pmc.ncbi.nlm.nih.gov/articles/PMC11848783/) 1–14 as dry supervision and ignored 0 and undocumented 15. We retained masks with at least 1,500 marked pixels. The joint model scored 0.540 on development versus 0.560 for the deployed model.

| Labelled pixel recall | Deployed | Joint candidate |
| --- | ---: | ---: |
| DWSD dry, 83 eligible publisher test crops | 47.8% | 98.9% |
| ReciclAI brown bin, 2,470 eligible crops overall | 74.4% | 54.7% |
| ReciclAI blue, green and yellow bins | 77.7% | 89.3% |

Only the deployed model had never trained on West Bengal data. [ReciclAI v3](https://zenodo.org/records/15638987) by Mario Campos Mocholí was held out from both models. Its bin labels approximate material type. We could not verify the capture locations. Neither test measures whole-bin contamination error. Both datasets use CC BY 4.0. See [transfer results](../results/transfer.json).

The new upload check paused all seven empty photos and nine of 71 occupied photos. We selected the threshold after seeing these examples. Use **Gallery → All 77 → Paused** to inspect 15 cases. The seventh empty photo is outside the gallery. The raw model scores below predate this check. See the independent fill-level test above.

Run modules training.joint, scripts.transfer and training.occupancy with the prior wet-model inputs, data/raw/DSWD.zip and runs/reciclai.zip. To rebuild the film, run scripts/narrate.py, scripts/capture.py and scripts/edit_film.py in order with Kokoro, Chrome, Playwright and FFmpeg installed.

## Earlier single-pass benchmark

Open **Gallery** for the 24 recent captures, 53 earlier photos or all 77. Choose a model pair and filter by improvement, regression, tie or empty control. Tap a panel to enlarge it. Original, Previous and Single pass refer to the frozen ResNet head, fine-tuned ResNet and EfficientNet-B0 feature pyramid respectively. Green indicates organic waste in these wet-bin examples.

The new model uses the same 58 training photos and six development photos as the previous model. Weighted development IoU selected epoch 41 of 60. The new test list was locked before training. Eight of 32 unused images were excluded at perceptual hash distance seven or less from existing or already accepted crops. The 24 remaining photos were unseen by the model and share the same household, camera and test dates with earlier work. None share a date with training or development.

| Cohort | Mean absolute error before / after | Contaminant IoU before / after |
|---|---:|---:|
| 24 unseen captures, 16 contaminated and 8 clean | 6.61 / 3.81 pp | 62.6 / 71.1% |
| Earlier 53 dates, 47 nonempty | 4.99 / 4.62 pp | 48.5 / 59.0% |

All six empty controls still received false scores. IoU pools pixels and area error excludes empty controls. [Per-photo results](../results/gallery.json)

[Remondis Contamination Dataset](https://doi.org/10.5281/zenodo.8248169), Iqbal, Barthelemy, Perez and Davies, CC BY 4.0. Our [independent pointing test](../results/truck.json) used the 564 JPEGs in the validation folder of the MD5-verified archive. The landing page describes 157 validation samples. We report frame counts because nearby frames can be correlated. Seven frames had no bag box left in the center crop. On 557 eligible frames the peak non-organic probability landed in a box 28.7% of the time, versus 19.2% previously and 14.0% for the center pixel. Box coverage averaged 12.7%. These frames have no organic-area masks. No truck frames were used for training or published here.

After the previous model steps below, run `python -m scripts.reserve`, `python -m training.pyramid`, then `python -m scripts.field_gallery`. Keep the original frozen weights to replay the measurements. Copy runs/refine/pyramid.onnx and app/gallery.js into runs/release along with the updated HTML and audit.js. To reproduce the pointing test place the Remondis ZIP at runs/rcd.zip and run `python -m scripts.truck`.

## Previous wet model

![April 19 comparison](../results/comparison.png)

On the same 47 nonempty photos, mean absolute error fell from 14.18 to 4.99 percentage points. On all 53 photos, pooled contaminant IoU rose from 8.0% to 48.5% and the fraction of background incorrectly marked as waste fell from 10.4% to 5.0%. Both models scored all six empty bins incorrectly. Skip empty bins. These are repeated tests from one household, including the earlier pilot, April and challenge sets. They do not establish hostel accuracy.

The previous model fine-tunes two ResNet-18 stages and a convolutional decoder using 58 photos from 22 training dates, including 36 additional mixed captures. Six development dates selected epoch 22 of 48 by weighted IoU. No test dates entered training. The app uses the highest scoring class at each pixel. Both exports use 320 px inputs and 80 px square masks. [Photo-level results and split manifest](../results/refined.json)

After the original experiment, run `python -m scripts.more_wet`, `python -m training.refine`, then `python -m scripts.compare_wet` with CUDA and the original wet.onnx in runs/release. Copy runs/refine/refined.onnx, results/comparison.png and results/refined.json into runs/release.

## Earlier real-world checks

**Mixed bins.** [Nineteen further dates](../results/challenge.json) from the same TU Wien household exposed a larger error. The wet model flagged 18 of 19 contaminated bins but mean error reached 27.3 percentage points (date bootstrap interval 17.0–37.9). Pooled contaminant IoU was 9.0%. All photos contained contamination. This cohort cannot estimate false alarms. Averaging four flipped views raised error to 28.4 points and was excluded from the app. The eight April dates below and these 19 have different class mixes. Neither study validates a hostel deployment.

**Single items.** Upload a tightly framed item and select **Identify one item**. The MobileNetV3 classifier learned a binary food versus dry distinction on 70 Open Images photos with 15 for development. No RealWaste photos were used for training. [ONNX CPU results](../results/material.json) on the first three complete classes in the interrupted [UCI RealWaste archive](https://archive.ics.uci.edu/dataset/908/realwaste) were 1,166/1,292 correct (90.25%). Correct counts were 386/461 cardboard, 377/411 food and 403/420 glass. The native model got one additional glass photo right. The previous wet-mask majority rule called everything organic. I saw that failure before building the new classifier, so this is an exploratory comparison. The result covers three material categories at one Australian site and does not measure area. Browser uploads use a different resize path.

[Single et al., RealWaste](https://www.mdpi.com/2078-2489/14/12/633) collected these images at Whyte’s Gully, Wollongong. UCI lists CC BY 4.0 but the ZIP README says CC BY-NC-SA 4.0. No RealWaste photos or weights trained on them are redistributed. For local reproduction place the UCI ZIP at `runs/realwaste.zip`. Each included JPEG passes its ZIP CRC. Run `python -m scripts.external`, `python -m training.material`, then `python -m scripts.check_material` with CUDA and scikit-learn. Use `python -m scripts.challenge` and `python -m scripts.extra_dates` after the wet-only experiment below to reproduce the additional date check. Keep these test dates out of future model selection.

## Original wet-bin checks

For your own photo, choose Wet and upload a tightly framed bin. Paint the correct and misplaced areas, or select **Try wet-only model** to propose a mask. Choose **Correct by hand** to edit it. Empty bins should be skipped. Manual edits clear automatic item suggestions. Floor reports mark manual and wet-only entries. Only scan summaries stay in local storage.

I used 62 distinct dates from [Florian Wolling and Gabor Pal, TU Wien](https://doi.org/10.48436/27k90-dvw73). The photos and masks are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). I cropped them to squares, resized them and added comparison overlays. One household used a fixed camera. Some contaminants were deliberately added.

- [First check](../results/wet.json). The general scanner missed all 12 contaminated bins, flagged one of eight clean bins and scored two of six empty bins. Its mean absolute error on 20 nonempty bins was 10.8 percentage points. Always predicting zero gave 5.8 points. These dates were retired.
- [Separate wet-only experiment](../results/specialist.json). A frozen ImageNet ResNet-18 backbone and a trained pixel classifier used 22 dates for training and six for development. Eight later April dates tested both models. The wet-only model flagged four of four affected bins and one of four clean bins. A flag needs only one predicted non-organic pixel. Pooled contaminant IoU was 18.3% at 80 × 80. On April 19 it estimated 5.7% against 32.5% annotated. This experiment had no empty controls.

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

The 120 nonempty test scenes use four visible objects on a regular layout. Source photos and background variants are held out, while the generator, layouts and proxy shapes share a design. Synthetic scores measure this restricted task. The real comparison uses 15 Open Images photos with 11 dry annotations. The model has no real hostel validation. Scores cover detected pixels only. Higher confidence wins overlaps. A missing score costs 100 points on a nonempty scene. Timing covers local Python inference and decoding. [Per-stream measurements and raw results](../results/benchmark.json) · [Dev selection and export parity](../results/freeze.json)

**Skip empty bins.** The selected model scored every empty control. Pad and battery shapes are synthetic, food examples include intact produce, and the bottle and cup categories include varied materials. Check all masks before saving. Unrecognised and covered items can bias the estimate.

## Run and reproduce

Download the [Space files](https://huggingface.co/spaces/Neur0n1/binaudit-hosting/tree/main) and serve their root with `python -m http.server 8000`. Open localhost on port 8000. The browser uses WebAssembly on CPU.

For experiments use Python 3.12, Ultralytics 8.4.191, ONNX 1.20.1, ONNX Runtime 1.23.2, ImageHash, requests, Pillow, NumPy and OpenCV. Place the [pretrained checkpoint](https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n-seg.pt) under `runs/hosting/`. Run these from the repo root in order.

1. `python -m training.sources` verifies public photo licenses. Availability can change. Use the frozen [attribution and split manifest](../results/sources.json) to check source IDs before reproducing.
2. `python -m training.scenes` generates masks and split lists. Open Images validation photos form a project-specific pool. Group by photo and author, reject near-duplicates and keep the earlier smoke shard out. Mask crops and resized composites adapt the credited photos. Generic bottles use ID 0 and cups ID 4. Class 8 covers food, 9 and 10 cover generated proxies. Training polygons use the largest contour.
3. `python -m training.matched` runs six epochs per row, 160 draws per epoch, 320 px, batch eight. Both use the same 70 real sources. The mixed run replaces half of its draws with composites.
4. `python -m scripts.benchmark` selects by dev error and checks ONNX against native scores. Run `python -m scripts.benchmark --test` once after freezing.
5. Install onnxruntime-web 1.22.0 with npm under `runs/web`, then run `python -m scripts.package_demo`. Serve `runs/release` over HTTP. Include the ONNX Runtime license and third-party notices in distributions.

6. Run `python -m scripts.tuw_subset` then `python -m scripts.wet_eval` for the 26-photo comparison. The downloader reads selected ZIP ranges and checks each member CRC. Resume by repeating the download command if rate limited.
7. Run `python -m scripts.wet_split` then `python -m training.wet` for the separate wet experiment. This run used PyTorch 2.11.0, torchvision 0.26.0 and the standard pretrained ResNet-18 weights. Copy `runs/tuw/wet.onnx` to `runs/release/`. The evaluation scripts write the comparison images and JSON there. With Python Playwright and Chrome installed, run `python scripts/check_ui.py local` to verify browser inference and reports.

Open Images photo owners retain [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) terms. Google annotations use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Open Images licenses](https://storage.googleapis.com/openimages/web/factsfigures_v7.html#licenses)

## License

BinAudit and the YOLO11 model use [AGPL-3.0](../LICENSE). [Ultralytics licensing](https://www.ultralytics.com/license) · [ONNX Runtime](https://github.com/microsoft/onnxruntime/tree/v1.22.0)
