# BinAudit

A phone-photo waste bin audit tool for Indian college hostels.
One photo of a bin -> instance segmentation of waste items -> map items to India's
SWM Rules 2026 streams (wet, dry, sanitary, special) -> contamination % for the
chosen bin type -> dashboard by block and floor.

## Stack

Python 3.11, Ultralytics YOLO segmentation (training on Kaggle GPU),
ONNX Runtime for CPU inference, FastAPI, SQLite, plain HTML/CSS/JS frontend with
Chart.js from a CDN, Docker for Hugging Face Spaces.

## Classes

| ID | Name | Stream |
| --- | --- | --- |
| 0 | plastic_bottle | dry |
| 1 | plastic_film_bag | dry |
| 2 | multilayer_wrapper | dry |
| 3 | paper_cardboard | dry |
| 4 | disposable_cup_plate | dry |
| 5 | metal_can | dry |
| 6 | glass | dry |
| 7 | styrofoam | dry |
| 8 | food_organic | wet |
| 9 | tissue_sanitary | sanitary |
| 10 | special_care | special |
| 11 | other_dry | dry |

## Rules

- The developer is learning. Keep code readable, add short docstrings and avoid clever one-liners.
- Never hardcode secrets. Read them from environment variables.
- Never use the hostel test set in data/hostel/test for training or tuning.
- Commit after each task with a short message authored only by the repo owner.
- Never add Co-Authored-By lines or any AI attribution to commits.
- Support Windows and Linux. Use pathlib and relative paths. Avoid Bash-only scripts.
