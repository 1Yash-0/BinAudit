"""Generate per-cut neural narration locally with cached Kokoro weights."""

import json
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

out = Path("runs/film")
out.mkdir(exist_ok=True)
cache = Path.home() / ".cache/kokoro"
voice = Kokoro(str(cache / "kokoro-v1.0.onnx"), str(cache / "voices-v1.0.bin"))
lines = [
    "Look between the eggshells. That bright wrapper is headed for compost. Would you spot it before the bin was collected?",
    "For a hostel warden, spotting one wrapper is easy. Finding the same mistake across floors, week after week, takes a record.",
    "This is Bin Audit. Choose the floor and the intended stream. A phone photo stays in the browser, even while the model runs.",
    "Watch the orange mask. It follows the packaging. Green marks organic waste. Drag the slider to compare the prediction with the original photograph.",
    "Here the model estimates thirty three percent contamination. The human annotation is thirty two and a half. Both describe visible area. Neither tells you the weight.",
    "An empty liner used to get a score too. Now a separate check pauses uncertain scans. The operator can skip an empty bin or paint a missed region.",
    "For this generated dry bin, the model suggests two corrections. A battery goes to special care. The other misplaced item belongs in sanitary waste.",
    "Check the outlines before saving. If a mask spills onto the liner, erase it. The estimate updates as you draw.",
    "One reviewed scan joins the floor report. Sample history stays separate from your own records. Download the weekly reminder for the notice board.",
    "One good example proves very little. Open the gallery and pick any of seventy seven photos. You can compare three generations of the model with the human annotations.",
    "Start with the failures. Filter for worse results. Enlarge the masks. Even a small false alarm can make a clean bin look contaminated.",
    "On twenty four unseen photos from one household, average error fell from six point six to three point eight percentage points. Eighteen estimates improved. Five got worse.",
    "Changing locations is harder. In collection truck footage, our strongest prediction landed inside a marked bag in just twenty nine percent of eligible frames. Human review matters.",
    "The next test belongs on campus. Weigh misplaced waste for two weeks, post the reminders, then repeat. The result that matters is less waste in the wrong bin.",
]
dur = []
for i, line in enumerate(lines):
    audio, rate = voice.create(line, voice="af_heart", speed=1.02, lang="en-us")
    sf.write(out / f"{i}.wav", audio, rate)
    dur.append(len(audio) / rate)
    print(i, round(dur[-1], 1), flush=True)
(out / "script.json").write_text(json.dumps(dict(lines=lines, durations=dur), indent=2))
