# BinAudit data workflow

Use public waste photos and generated bin scenes. Keep raw archives and generated datasets in the Git-ignored `data/` tree. Public data terms apply to the source assets and their adaptations.

## DWSD v1

DWSD is the real dry-waste anchor. The tracked [source manifest](../training/dwsd_source.json) pins the Mendeley record and its archive checksum. The archive is named `DSWD.zip`. Keep the unmodified file at `data/raw/DSWD.zip`. Reserve a grouped real-photo test split before making cutouts or training labels. Source folders and filename similarity can help identify related photographs. Read origin metadata where it is available and keep near-duplicates in the same split.

From the repo root, run `python scripts/inspect_dwsd.py`. It checks the archive hash, verifies each image/mask pair and writes `data/dwsd_assets.json` with member paths, dimensions, hashes and stored mask value counts. The publisher split is source metadata. Form BinAudit splits after grouping. Stored mask values describe semantic regions, so use a verified label key before assigning item classes. Connected regions can serve as approximate training labels, with that derivation recorded in the manifest.

Credit Asfak Ali, Suvojit Acharjee, Md Manarul Sk, Salman Z. Alharthi, Sheli Sinha Chaudhuri, and Adnan Akhunzada, *DWSD: Dense Waste Segmentation Dataset*, v1, 2024. [Dataset record](https://data.mendeley.com/datasets/gr99ny6b8p/1) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Other inputs

- Open Images V7 provides masked photo cutouts for supported foods and dry objects. Check image-level rights and record the author, original URL, license, source ID and modifications before use. Group by source image before compositing. [Open Images V7](https://storage.googleapis.com/openimages/web/factsfigures_v7.html#licenses)
- Generate assets for uncovered types and composite them into scenes with known visible masks. Keep test families separate from training and demo families.
- TACO is excluded from the v1 training bundle. The local annotation metadata mixes generic license labels, missing labels and OpenLitterMap-derived records. Future inclusion requires verified source rights and attribution for each image.

## Legacy hostel tools

`scripts/ingest_photos.py` and `scripts/split_hostel.py` remain available for existing data. The active BinAudit workflow uses public and generated data.
