# Training

Train the Ultralytics YOLO segmentation model on a Kaggle GPU and export it to ONNX for CPU inference.

## Prepare TACO

Run commands from the repo root. Install the training requirements and Kaggle CLI locally.
Use your Kaggle username for OWNER in the kernel ID and commands.

```text
kaggle datasets list -s taco
```

Pick a dataset with annotations.json and the matching image batches beside it or under images/.
Replace OWNER/TACO_DATASET_SLUG in training/kaggle_prepare/kernel-metadata.json with the full dataset slug.
The kernel runs in Kaggle's working directory. It writes taco_yolo/ and taco_yolo.zip.
The download includes both copies.

```text
python -m training.build_prepare
kaggle kernels push -p training/kaggle_prepare
kaggle kernels status OWNER/arbiter-binaudit-prepare
kaggle kernels output OWNER/arbiter-binaudit-prepare -p runs/prepare
```

Wait for completion before downloading. Rebuild after changing the classes, mapping or converter.
For local conversion use an empty output folder.

```text
python -m training.prepare_taco --annotations data/raw/annotations.json --output runs/taco_yolo
```

Use --images to specify a different image root. Check training/taco_mapping.json before training.
The mapping treats generic plastic wrappers as film, blister packs as multilayer packaging,
foam cups as cups and glass cups as glass. It drops unlabeled litter.

## Train on TACO

Replace OWNER in training/kaggle_train/kernel-metadata.json and the commands.
The default kernel reads the completed prepare kernel output.
To use a dataset instead, set USE_DATASET = True in train.py and set DATASET_SLUG
to the part after the slash. Set kernel_sources to [] and dataset_sources to
["OWNER/TACO_YOLO_DATASET_SLUG"] using the same dataset slug in the metadata.

```text
kaggle kernels push -p training/kaggle_train
kaggle kernels status OWNER/arbiter-binaudit-train
kaggle kernels output OWNER/arbiter-binaudit-train -p runs/train
```

Download after completion. Look for taco_only_best.pt and metrics.json.
A null mask AP50 means the class had no validation score.
Training reserves an hour for validation and export based on the last epoch duration.
The worker stops at 8 hours 55 minutes even if validation is unfinished.
