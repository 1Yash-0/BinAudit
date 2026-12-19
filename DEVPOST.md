# BinAudit: Devpost text (paste section by section)

**Tagline:** One photo per bin tells a hostel warden which floor is putting wrappers in the wet bin.

## The waste problem and how success is measured

In Indian hostels, food scraps from the wet bin are meant for composting, but wrappers, packets and cups end up mixed in. Every wrapper in the wet bin has to be picked out by hand, or it contaminates the compost, and the warden has no way to tell which floor or wing it came from. India's Solid Waste Management Rules 2026 make hostels and universities bulk waste generators that must segregate at source, so this is now a compliance problem as well as a compost one. BinAudit measures the share of visible waste in each wet bin that belongs in the dry bin, per floor and wing, every week. Success would be measured in a six-week pilot in two hostel blocks: two weeks of photos without reminders as a baseline, then four weeks of weekly reminders on half the floors. The pilot succeeds if the misplaced share on reminded floors falls by at least a third from baseline and by more than on the other floors, if fewer wrappers are pulled out at the compost pit each week, and if a 24-bin round takes the warden under 10 minutes to review.

## Inspiration

I live in a college hostel. The wet and dry bins sit side by side on every floor, and the wet bin still fills with chip packets. Posters and general WhatsApp messages don't work because nobody thinks it's their floor. I wanted the warden to be able to say "East wing, this week, about 16% of your wet bin was wrappers" and then see next week whether it changed.

## What it does

- The cleaner takes one photo per bin during the normal round. Each bin has a printed QR label, so the photo knows its hostel, block, floor, wing and bin type.
- The warden opens the day's folder in BinAudit. A segmentation model marks every visible patch of waste as in the right bin (green) or wrong bin (orange) and gives the misplaced share of visible area.
- The warden compares each marking with the original photo, fixes mistakes with a brush, and saves. Only checked photos count.
- A weekly floor report groups results by wing and compares with the previous week. For the worst wing, BinAudit drafts a short reminder with that wing's own number, in English or Hindi, which the warden can copy or open in WhatsApp. It never sends anything on its own.

## How I built it

- **Model:** EfficientNet-B0 feature-pyramid segmentation network in PyTorch, trained on the TU Wien wet-bin dataset (CC BY 4.0) with a date-based train/dev/test split. Three classes at 80 × 80: background, correct organic, misplaced dry. At inference the photo and its mirror image are both run and their logits summed.
- **Empty-bin gate:** a presence output plus a small occupancy classifier, so an empty or unclear photo is paused for the warden instead of being scored 0%.
- **In the browser:** ONNX Runtime Web (WASM). Model files are packed, gzip-compressed, verified by SHA-256 and cached, so the first load is about 20 MB and later rounds work from cache. No server and no upload: photos never leave the device.
- **Labels and reports:** self-describing QR codes generated and read in the browser (jsQR), local storage for reviewed results, printable reports, plain HTML/CSS/JS.

## Accuracy, honestly

On photos the model never saw in training, the visible-area estimate is off by 3.6 points on average on 24 recent photos and 4.5 points on 47 earlier ones. All of these come from one household and one camera, so they are not a hostel benchmark. The model sometimes marks clean food as wrappers, which is why the human check is built into every save. I also tried more data sources, bigger backbones, extra views and boundary refinements; none beat the shipped model on the held-out photos, so I kept it.

## Challenges

- There is no public dataset of real mixed bins with food and packaging both labelled in the same photo. Most "waste" datasets show single items on a table.
- Keeping evaluation honest: the test photos were locked before training, and every candidate model had to beat the baseline on the same split.
- Making it fast on a slow hostel connection without a server.
- Turning a percentage into something a warden can act on: by floor, by wing, week on week.

## What I learned

The model is only half the product. The review step, the bin labels and the weekly report are what make the number usable, and a wrong number that someone checks is better than a confident one that nobody does.

## What's next

- Run the six-week pilot in my hostel and label 24 real hostel photos to measure accuracy there.
- Add the dry bin and the other two streams in the 2026 rules (sanitary and special care).
- Let wardens share a floor's report with the hostel committee.

## Built with

pytorch, efficientnet, onnx, onnxruntime-web, webassembly, javascript, html, css, python, opencv, jsqr, hugging-face

## Links

- Live app: https://huggingface.co/spaces/Neur0n1/binaudit-hosting
- Code: _add GitHub link_
- Video: _add YouTube link_
