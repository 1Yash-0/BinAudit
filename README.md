# BinAudit

**Find the hostel floors where dry waste is landing in the wet bin, from one photo per bin, in the browser.**

A wrapper in the wet bin can spoil a whole batch of compost. Hostel wardens hear about it only when the compost pit or the collector complains, and by then nobody knows which corridor it came from. BinAudit turns the cleaner's daily round into a weekly, floor-by-floor sorting report, so the warden knows exactly where to remind people.

- **Live app:** https://huggingface.co/spaces/Neur0n1/binaudit-hosting
- **Demo video:** _add link_
- **Shipped app source:** [`web/`](web/)

## How a round works

1. **One photo per bin.** Each bin has a printed QR label (make them on the Tools page). The cleaner photographs the bin from above with the label at the edge.
2. **Scan the day's folder.** The warden opens the folder in BinAudit. The label tells it the hostel, block, floor, wing and bin type, so nobody types locations.
3. **Check before saving.** Orange marks waste that looks like it is in the wrong bin; green is in the right one. The warden compares with the original photo, fixes the marking with a brush if needed, and saves. Only checked photos count.
4. **Weekly floor report.** Saved photos roll up by floor and wing, with the change from the previous week. The worst wing gets a one-tap reminder draft (English or Hindi) that the warden can copy or open in WhatsApp. BinAudit never sends anything itself.

The number is the **share of visible waste area that is in the wrong bin**. It is not weight, and it cannot see waste buried under the top layer.

## Why it is practical

- **No server, no sign-up, no cost.** Photos are analysed in the browser with ONNX Runtime Web. They never leave the device.
- **Works on a slow connection.** Models download once (about 20 MB for the wet-bin path), are verified by SHA-256 and cached. A 24-photo round took about 71 s cold at a simulated 3 Mbps.
- **Fits the rules hostels already follow.** India's Solid Waste Management Rules 2026 (in force from 1 April 2026) treat universities and hostels as bulk waste generators that must segregate at source. BinAudit shows where that segregation is slipping.

## How it works

- **Wet-bin segmentation:** EfficientNet-B0 feature-pyramid network, 320 × 320 input, 80 × 80 mask with three classes (background, correct organic, misplaced dry). Two passes (original and mirrored) with summed logits.
- **Empty-bin gate:** a presence head and a small occupancy classifier pause empty or unclear photos instead of scoring them 0%.
- **Bin labels:** self-describing QR codes (block, floor, wing, stream) generated and read in the browser.
- **Storage:** reviewed results stay in the browser's local storage; reports can be printed or downloaded.

## How accurate is it

Trained on the public TU Wien wet-bin dataset (Wolling & Pal, CC BY 4.0), one household and one camera.

| Test set (not used for training) | Visible-area error |
|---|---:|
| 24 unseen photos | 3.6 points |
| 47 earlier photos | 4.5 points |

These are research photos from one household, not a hostel benchmark. The model can mark clean food as wrappers, which is why every photo is checked by a person before it counts. Model details, rejected experiments and reproduction steps are in [docs/TECHNICAL-NOTES.md](docs/TECHNICAL-NOTES.md) and [web/BinAudit-Technical-Brief.html](web/BinAudit-Technical-Brief.html).

## How success would be measured

Pilot in two hostel blocks for six weeks. Weeks 1 and 2: photos only, no reminders (baseline). Weeks 3 to 6: weekly reminders to the worst wing on half the floors; the other floors are the comparison.

- **Primary:** weekly misplaced visible-area share per floor, from reviewed photos. Success is a drop of at least a third from baseline on reminded floors, larger than on comparison floors.
- **Outside check:** wrappers pulled out at the compost pit each week (weighed), which should fall with it.
- **Effort:** a 24-bin round reviewed in under 10 minutes.
- **Accuracy:** 24 hostel photos labelled by hand, aiming for under 5 points of error before trusting the floor numbers.

## Run it locally

```bash
python -m http.server 8765 --bind 127.0.0.1 --directory web
```

Then open http://127.0.0.1:8765/index.html. Opening the HTML file directly is not supported.

## Credits and licence

Waste photos: Florian Wolling and Gabor Pal, TU Wien, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cropped and marked. ONNX Runtime Web: Microsoft, MIT. Font: Instrument Sans, SIL OFL. Code: AGPL-3.0 (see [LICENSE](LICENSE)). Third-party notices are in [web/ThirdPartyNotices.txt](web/ThirdPartyNotices.txt).
