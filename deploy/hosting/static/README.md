---
title: BinAudit · CPU Overlay Replay
sdk: static
app_file: index.html
license: agpl-3.0
---

# BinAudit CPU overlay replay

The page shows a saved overlay and a local Gradio recording. The recorded run used ONNX Runtime with `CPUExecutionProvider` and a pretrained YOLO11n-seg model. The public page serves the saved result.

## Run locally

Download `app.py`, `requirements.txt`, `yolo11n-seg.onnx` and `sample.png` into one directory. Use Python 3.12, install with `python -m pip install -r requirements.txt`, then run `python app.py`. Choose **Run CPU overlay** at the local URL.

- [YOLO11n-seg checkpoint](https://github.com/ultralytics/assets/releases/tag/v8.3.0) by Ultralytics, [AGPL-3.0](https://www.ultralytics.com/license). Exported on CPU with Ultralytics 8.4.191 and ONNX 1.20.1 at 512 px and opset 17, using a static shape and application-side NMS.
- [Botella plástica con agua](https://commons.wikimedia.org/wiki/File:Botella_pl%C3%A1stica_con_agua.jpg) by Rjcastillo, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The resized sample, overlay and sample imagery in the recording carry the same terms.
