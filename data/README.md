# Local datasets

- `raw/` holds original images and annotations before processing.
- `hostel/train/` holds hostel samples for model development. Split validation data from this set.
- `hostel/test/` is reserved for final evaluation. Never use it for training or tuning.

Git ignores everything in this directory except this README.

## Prepare hostel photos

From the project root, import each folder once. Group photos by block, floor and bin type.

```sh
python scripts/ingest_photos.py data/raw/A_2_dry --block A --floor 2 --bin dry
```

Choose `wet`, `dry`, `sanitary` or `special`. Install `pillow-heif` for HEIC photos.
Each run adds numbered JPEGs to `data/hostel/all/` and appends metadata to
`data/hostel/manifest.csv`. Importing the same folder twice creates duplicates.

Once all batches are ready (at least 40 photos), run
`python scripts/split_hostel.py`. It reserves 40 photos by bin type using seed 42,
copies them to `data/hostel/test/images/` and copies the rest to
`data/hostel/train/images/`. Keep `data/hostel/split.csv` so reruns retain the
same test photos and assign new photos to training.
