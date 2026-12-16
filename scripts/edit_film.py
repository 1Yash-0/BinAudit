"""Edit Chrome footage to Kokoro audio with chapter graphics and captions."""

import json
import subprocess
import textwrap
from pathlib import Path

import cv2
import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFont

r = Path("runs/film")
script = json.loads((r / "script.json").read_text())
cuts = json.loads((r / "cuts.json").read_text())
titles = [
    "Spot the wrapper",
    "Across floors",
    "Choose a bin",
    "Check the mask",
    "Visible area",
    "Pause the scan",
    "Two corrections",
    "Review by hand",
    "A weekly report",
    "Inspect all 77",
    "Find the misses",
    "24 new photos",
    "Beyond the bin",
    "Campus pilot",
]
notes = [
    "19 April 2024",
    "One weekly record",
    "On-device inference",
    "Orange = misplaced",
    "33.3%  /  32.5% human",
    "7 empty photos paused*",
    "Generated example",
    "Erase  /  Undo",
    "PNG export",
    "Three model versions",
    "Filter by outcome",
    "6.61 → 3.81 pp error",
    "28.7%  /  557 frames",
    "Measure by weight",
]
foot = [
    "Wolling & Pal  /  TU Wien  /  CC BY 4.0",
    "Sample history",
    "Block A   /   Floor 3",
    "Wet bin   /   TU Wien",
    "Estimate   /   Annotation",
    "*Retrospective threshold check",
    "Dry bin   /   Synthetic",
    "Operator review",
    "Sample data",
    "One household   /   TU Wien",
    "Human masks at right",
    "18 better   /   5 worse   /   1 tie",
    "Remondis   /   Bag pointing only",
    "Proposed field study",
]


def font(n, b=False):
    return ImageFont.truetype(
        "C:/Windows/Fonts/segoeui" + ("b" if b else "") + ".ttf", n
    )


fps = 25
cam = cv2.VideoCapture(str(r / "screen.webm"))
# Trim the measured delays between browser actions and Chrome video frames.
if abs(cuts[-1] - 48.969) < 0.01:
    cuts = [
        0.5,
        2.9,
        5.2,
        7.6,
        13.65,
        16.15,
        21.1,
        25.4,
        29.8,
        33.7,
        36,
        39.9,
        43.1,
        45.55,
        51.1,
    ]
audio = []
rate = 24000
frames = []
for i in range(14):
    a, s = sf.read(r / f"{i}.wav")
    assert s == rate
    n = round((len(a) / rate + 0.55) * fps)
    frames.append(n)
    audio.append(np.pad(a, (4800, n * 960 - len(a) - 4800)))
mix = np.concatenate(audio)
t = np.arange(len(mix)) / rate
for k, start in enumerate(np.arange(0, t[-1], 0.5)):
    f = [
        146.83,
        220,
        293.66,
        369.99,
        246.94,
        329.63,
        440,
        369.99,
        196,
        293.66,
        392,
        493.88,
        220,
        329.63,
        440,
        277.18,
    ][k % 16]
    j = int(start * rate)
    u = t[j : j + rate * 2] - start
    mix[j : j + len(u)] += (
        0.012 * np.sin(2 * np.pi * f * u) * (1 - np.exp(-60 * u)) * np.exp(-3 * u)
    )
sf.write(r / "mix.wav", np.clip(mix, -0.99, 0.99), rate)
proc = subprocess.Popen(
    [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "-s",
        "1920x1080",
        "-r",
        "25",
        "-i",
        "-",
        "-i",
        str(r / "mix.wav"),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "17",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        "runs/BinAudit.mp4",
    ],
    stdin=subprocess.PIPE,
)
frame = np.zeros((960, 1280, 3), np.uint8)
stamp = -1
for i, n in enumerate(frames):
    print(i, flush=True)
    lines = textwrap.wrap(script["lines"][i], 23, break_long_words=False)
    base = Image.new("RGB", (1920, 1080), "#092b26")
    d = ImageDraw.Draw(base)

    def label(y, s, size, color="white", bold=False):
        d.text((1390, y), s, font=font(size, bold), fill=color)

    label(48, "BinAudit", 42, "#89edbf", True)
    label(190, f"{i + 1:02}   /   14", 25, "#99c6ba")
    label(245, titles[i], 51, "white", True)
    label(330, notes[i], 36, "#ffbb75", True)
    label(953, foot[i], 24, "#bcd6cf")
    d.line((1390, 430, 1860, 430), fill="#40635d", width=2)
    panels = []
    for m in range(len(lines)):
        panel = base.copy()
        d = ImageDraw.Draw(panel)
        for k, line in enumerate(lines):
            label(475 + k * 51, line, 35, "#ffffff" if m == k else "#a3c3bb")
        panels.append(cv2.cvtColor(np.asarray(panel), cv2.COLOR_RGB2BGR))
    for j in range(n):
        q = j / n
        target = cuts[i] + 0.1 + (cuts[i + 1] - cuts[i] - 0.12) * q
        while stamp < target:
            ok, tmp = cam.read()
            if not ok:
                break
            frame = tmp
            stamp = cam.get(cv2.CAP_PROP_POS_MSEC) / 1000
        idx = min(len(lines) - 1, max(0, int((j - 5) / (n - 13) * len(lines))))
        out = panels[idx]
        zoom = 1 + ([0.99, 0, 0, 0, 0.04, 0.04, 0, 0.06, 0, 0, 0, 0.06, 0.09, 0][i]) * (
            0.6 + 0.4 * q
        )
        x, y = (307, 485) if i == 0 else (700, 480)
        w, h = round(1280 / zoom), round(960 / zoom)
        x = max(0, min(x - w // 2, 1280 - w))
        y = max(0, min(y - h // 2, 960 - h))
        out[48:1032, 36:1348] = cv2.resize(frame[y : y + h, x : x + w], (1312, 984))
        cv2.line(
            out, (36, 1056), (36 + int(1824 * (i + q) / 14), 1056), (191, 237, 137), 5
        )
        proc.stdin.write(out.data)
proc.stdin.close()
assert proc.wait() == 0
