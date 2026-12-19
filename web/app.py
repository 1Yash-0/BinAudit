"""CPU-only hosting proof for a fixed, pretrained YOLO11n-seg export."""

import argparse
from pathlib import Path
from time import perf_counter

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parent
CONFIDENCE = 0.35
MODEL = ROOT / "yolo11n-seg.onnx"
SAMPLE = ROOT / "sample.png"


def candidates(prediction):
    """Decode YOLO rows and suppress overlapping candidates within each class."""
    rows = prediction[0].T
    scores = rows[:, 4:84]
    classes = scores.argmax(axis=1)
    confidence = scores[np.arange(len(rows)), classes]
    boxes = np.concatenate((rows[:, :2] - rows[:, 2:4] / 2, rows[:, :2] + rows[:, 2:4] / 2), axis=1)
    area = rows[:, 2] * rows[:, 3]
    pending = np.flatnonzero(confidence >= CONFIDENCE)
    pending = pending[np.argsort(-confidence[pending])]
    keep = []
    while pending.size and len(keep) < 20:
        current = pending[0]
        keep.append(current)
        remaining = pending[1:]
        corner_min = np.maximum(boxes[current, :2], boxes[remaining, :2])
        corner_max = np.minimum(boxes[current, 2:], boxes[remaining, 2:])
        intersection = np.maximum(corner_max - corner_min, 0).prod(axis=1)
        union = np.maximum(area[current] + area[remaining] - intersection, 1e-6)
        pending = remaining[(classes[remaining] != classes[current]) | (intersection / union <= 0.45)]
    return boxes, rows[:, 84:], keep


class OverlayProbe:
    def __init__(self, model=MODEL, sample=SAMPLE):
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(str(model), sess_options=options, providers=["CPUExecutionProvider"])
        self.inputs = self.session.get_inputs()[0]
        self.height, self.width = self.inputs.shape[2:]
        with Image.open(sample) as image:
            self.sample = image.convert("RGB")

    def run(self):
        start = perf_counter()
        original_width, original_height = self.sample.size
        scale = min(self.width / original_width, self.height / original_height)
        size = round(original_width * scale), round(original_height * scale)
        left = (self.width - size[0]) // 2
        top = (self.height - size[1]) // 2
        content = (left, top, left + size[0], top + size[1])
        canvas = Image.new("RGB", (self.width, self.height), (114, 114, 114))
        canvas.paste(self.sample.resize(size, Image.Resampling.BILINEAR), (left, top))
        tensor = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
        prediction, prototypes = self.session.run(None, {self.inputs.name: tensor})
        boxes, coefficients, keep = candidates(prediction)
        channel_count, mask_height, mask_width = prototypes.shape[1:]
        flat_prototypes = prototypes[0].reshape(channel_count, -1)
        overlay = self.sample.copy()
        layers = []
        for i in keep:
            logits = (coefficients[i] @ flat_prototypes).reshape(mask_height, mask_width)
            mask = Image.fromarray(logits).resize((self.width, self.height), Image.Resampling.BILINEAR)
            box = boxes[i].clip([0, 0, 0, 0], [self.width, self.height, self.width, self.height])
            x1, y1, x2, y2 = box.round().astype(int)
            if x1 >= x2 or y1 >= y2:
                continue
            cropped_mask = Image.new("L", canvas.size)
            region = np.asarray(mask.crop((x1, y1, x2, y2))) > 0
            cropped_mask.paste(Image.fromarray((region * 115).astype(np.uint8)), (x1, y1))
            restored = cropped_mask.crop(content).resize(self.sample.size, Image.Resampling.NEAREST)
            if restored.getbbox() is None:
                continue
            layers.append(restored)
        fill = Image.new("RGB", self.sample.size, (31, 209, 155))
        for mask in reversed(layers):
            overlay.paste(fill, (0, 0), mask)
        count = len(layers)
        mask_count = f"{count} mask" if count == 1 else f"{count} masks"
        if layers:
            draw = ImageDraw.Draw(overlay)
            draw.rectangle((8, 8, 142, 34), fill=(14, 34, 32))
            draw.text((15, 15), mask_count, fill="white")
        duration = round(1000 * (perf_counter() - start))
        provider = self.session.get_providers()[0]
        return overlay, f"{provider} | {mask_count} | {duration} ms", count


def launch(probe):
    import os

    import gradio as gr

    def render():
        image, status, _ = probe.run()
        return image, status

    with gr.Blocks(title="BinAudit · Hosting check", analytics_enabled=False) as demo:
        gr.Markdown(
            "# BinAudit hosting check\n"
            "Run a pretrained instance segmentation model on the bundled sample. "
            "This page verifies CPU inference before waste-model training."
        )
        gr.Image(value=probe.sample, label="Bundled sample", interactive=False)
        run = gr.Button("Run CPU overlay", variant="primary")
        output = gr.Image(label="Model overlay", format="png", interactive=False)
        status = gr.Textbox(label="Inference result", interactive=False)
        run.click(render, outputs=[output, status], api_name="overlay")
    bind_host = "0.0.0.0" if os.getenv("SPACE_ID") else "127.0.0.1"
    demo.queue(default_concurrency_limit=1).launch(
        server_name=os.getenv("GRADIO_SERVER_NAME", bind_host),
        server_port=int(os.getenv("PORT", "7860")),
        show_error=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", type=Path, help="Save one local overlay and exit.")
    args = parser.parse_args()
    probe = OverlayProbe()
    if args.check:
        output, status, count = probe.run()
        if count <= 0:
            raise SystemExit(f"Hosting probe returned no foreground masks: {status}")
        output.save(args.check)
        print(status)
    else:
        launch(probe)
