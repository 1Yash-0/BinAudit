"""Create the local captioned pitch from captured browser screens and script results."""

import json
import subprocess
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

work = Path("runs/video")
work.mkdir(exist_ok=True)
metrics = json.loads(Path("results/benchmark.json").read_text())
real = metrics["real"]
mixed = metrics["mixed"]
wet = json.loads(Path("results/specialist.json").read_text())
m = wet["summary"]["specialist"]
slides = [
    (
        "Check the packaging",
        "landing",
        "Look at the packaging beside these eggshells. A warden can flag it for removal, then check what the model missed.",
    ),
    (
        "A weekly question",
        "before",
        "Imagine managing a college hostel. You have labels on every bin. How do you find out which mistakes residents keep making?",
    ),
    (
        "Four streams",
        "before",
        "India’s waste rules require four streams at source. Select dry, wet, sanitary or special care, then choose a block and floor.",
    ),
    (
        "One phone photo",
        "before",
        "Frame the opening tightly. You can use a photo from your device or try this generated example. Your browser runs the model locally.",
    ),
    (
        "Visible area",
        "after",
        "Each coloured mask covers a detected item. We divide the misplaced pixels by all detected waste pixels. An overlapping pixel counts once.",
    ),
    (
        "Check the masks",
        "after",
        "The estimate describes the visible surface. A light wrapper can cover something heavier. Paint missed waste and erase incorrect areas before saving.",
    ),
    (
        "One floor at a time",
        "report",
        "Here is the sample history. The report compares the last seven days with the previous week. Each saved scan has equal weight.",
    ),
    (
        "A printable reminder",
        "card",
        "Download the weekly image for the notice board. The reminder names the most frequent mistake and shows where that item belongs.",
    ),
    (
        "Where the data came from",
        "sample0",
        "Photographic cutouts come from Open Images. I generated sanitary pads and batteries to cover missing classes. These shapes are simplified.",
    ),
    (
        "The experiment",
        "sample1",
        "I trained two small segmentation models with equal numbers of training steps. In the second run, composites replaced half the real photo draws.",
    ),
    (
        "Synthetic test",
        "sample2",
        f"On {mixed['scenes']} generated scenes, average error fell from {real['mae']:.1f} to {mixed['mae']:.1f} percentage points. The scenes share a layout and use held out assets.",
    ),
    (
        "A real bin test",
        "gallery-live",
        "Explore seventy seven photos in the gallery. Filter for failures and compare both models with human masks.",
    ),
    (
        "Same photos, new model",
        "comparison",
        "On twenty four unseen photos, average error fell from six point six to three point eight percentage points. All six earlier empty bins still failed.",
    ),
    (
        "A four week pilot",
        "card",
        "Weigh misplaced waste as a share of dry bin waste. Compare two baseline weeks with two feedback weeks at the same collection times.",
    ),
    (
        "Try BinAudit",
        "after",
        "Open the public demo, scan the sample, and download the report. What would you ask your floor to change this week?",
    ),
]
for i, (_, _, caption) in enumerate(slides):
    (work / f"{i}.txt").write_text(caption, encoding="utf8")
subprocess.run(
    [
        "powershell.exe",
        "-NoProfile",
        "-Command",
        """
$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
$speaker.Rate = 1
foreach ($i in 0..14) {
    $speaker.SetOutputToWaveFile((Join-Path (Get-Location) "runs/video/$i.wav"))
    $speaker.Speak((Get-Content "runs/video/$i.txt" -Encoding UTF8 -Raw))
    $speaker.SetOutputToNull()
}
$speaker.Dispose()
""",
    ],
    check=True,
)


def font(size):
    return ImageFont.truetype("arial.ttf", size)


for i, (title, source, caption) in enumerate(slides):
    canvas = Image.new("RGB", (1920, 1080), "#103e33")
    draw = ImageDraw.Draw(canvas)
    draw.text(
        (90, 80), "BinAudit    /    Hostel waste audits", font=font(36), fill="#a4e9c3"
    )
    draw.multiline_text(
        (90, 240), textwrap.fill(title, 19), font=font(72), fill="white", spacing=12
    )
    draw.multiline_text(
        (90, 530), textwrap.fill(caption, 34), font=font(40), fill="#e5f5ea", spacing=15
    )
    path = Path("runs") / (source + ".png")
    if source == "comparison":
        path = Path("results/comparison.png")
    if source.startswith("sample"):
        path = Path("runs/release") / (source + ".jpg")
    if source == "empty":
        path = Path("runs/audit/test/images/empty0.jpg")
    photo = Image.open(path).convert("RGB")
    photo = photo.resize(
        (
            round(photo.width * min(960 / photo.width, 900 / photo.height)),
            round(photo.height * min(960 / photo.width, 900 / photo.height)),
        )
    )
    canvas.paste(photo, (1360 - photo.width // 2, 540 - photo.height // 2))
    if i == 14:
        draw.text(
            (90, 965),
            "neur0n1-binaudit-hosting.static.hf.space",
            font=font(35),
            fill="#a4e9c3",
        )
    elif source in ("comparison", "landing", "gallery-live"):
        draw.text(
            (90, 965),
            "Wolling & Pal · CC BY 4.0 · cropped overlays · doi.org/10.48436/27k90-dvw73",
            font=font(21),
            fill="#a4e9c3",
        )
    elif source.startswith("sample"):
        draw.text(
            (90, 965),
            "Synthetic illustration  /  Open Images credits in Space files",
            font=font(26),
            fill="#a4e9c3",
        )
    canvas.save(work / f"{i}.png")
    audio = work / f"{i}.wav"
    duration = float(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "csv=p=0",
                str(audio),
            ]
        )
    )
    speed = max(1, duration / 10.5)
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-loop",
            "1",
            "-framerate",
            "12",
            "-i",
            str(work / f"{i}.png"),
            "-i",
            str(audio),
            "-af",
            f"atempo={speed},apad",
            "-t",
            "11",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-tune",
            "stillimage",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(work / f"{i}.mp4"),
        ],
        check=True,
    )
(work / "clips.txt").write_text(
    "".join(f"file '{i}.mp4'\n" for i in range(len(slides)))
)
subprocess.run(
    [
        "ffmpeg",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "concat",
        "-i",
        str(work / "clips.txt"),
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        "runs/BinAudit.mp4",
    ],
    check=True,
)
