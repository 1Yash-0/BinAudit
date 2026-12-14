---
title: BinAudit Hosting Check
sdk: gradio
sdk_version: "5.49.1"
python_version: "3.12"
app_file: app.py
license: agpl-3.0
---

# BinAudit hosting check

Click **Run CPU overlay** to segment a bundled sample with a pretrained model. This verifies hosting before BinAudit trains its waste model. The result reports the ONNX Runtime provider, mask count and local inference time.

The Space uses the Gradio SDK on ZeroGPU hardware. Inference uses `CPUExecutionProvider` and requests no GPU allocation. The source, license, export recipe and signed-out verification script are included with the Space.

## Assets

- [YOLO11n-seg checkpoint](https://github.com/ultralytics/assets/releases/tag/v8.3.0) by Ultralytics, distributed under [AGPL-3.0](https://www.ultralytics.com/license). Exported on CPU with Ultralytics 8.4.191 and ONNX 1.20.1 at 512 px, opset 17, static shape and no embedded NMS.
- [Botella plástica con agua](https://commons.wikimedia.org/wiki/File:Botella_pl%C3%A1stica_con_agua.jpg) by Rjcastillo, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The bundled PNG is resized and stripped of camera metadata. The displayed tinted version is an adaptation under the same terms.
