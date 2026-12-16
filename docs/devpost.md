# BinAudit

## Inspiration

A hostel warden can put up four bin labels in an afternoon. Finding out which mistake keeps happening on the second floor takes repeated checks. India’s Solid Waste Management Rules, in force since April 2026, require wet, dry, sanitary and special care waste to be separated at source. [CPCB](https://swm.cpcb.gov.in/)

## What it does

Choose the block, floor and intended stream. Scan a sample or upload a photo. The browser outlines the detected waste with coloured masks and suggests where each misplaced item belongs. Uploaded photos open in manual review. Paint missed areas or erase incorrect predictions before saving. Wet bins have a second, experimental model. A floor report turns the last seven days of saved scans into one printable reminder.

## How I built it

I trained two YOLO11n segmentation models on the same CPU budget, exported the selected checkpoint to ONNX and moved inference into the browser. Photos stay on the user’s device. A static Hugging Face Space serves the app and model files.

## Challenges and results

The Gallery shows every win and failure across 77 photos. On 24 previously unused images, the latest EfficientNet model reduced average error from 6.61 to 3.81 percentage points. The images come from one household. On independent Remondis truck footage, the strongest contamination prediction landed inside a labelled bag box on only 28.7% of eligible frames. This prototype needs human review before use in a new setting.

The general scanner missed all 12 contaminated photos in a real wet-bin check. I built a separate wet-only model using 22 training dates and six development dates from [TU Wien](https://doi.org/10.48436/27k90-dvw73). On eight new dates it flagged all four affected bins and one clean bin. Mean error was 3.9 percentage points versus 16.8 for the general scanner and 4.5 for always predicting zero. Its contaminant masks had just 18.3% intersection over union. The benchmark page shows the April 19 miss beside the human mask. One household and a fixed camera limit what this tells us about hostels.

I added 36 real mixed captures from training dates and fine-tuned the wet model. Mean error fell from 14.18 to 4.99 percentage points on 47 nonempty photos. Both models falsely scored all six empty controls. The same household supplied all these photos.

On 19 additional contaminated dates the earlier wet model flagged 18 bins but its mean error rose to 27.3 percentage points. That finding is why uploaded photos open in manual review. A separate single-item classifier trained on Open Images distinguished food from dry material on 1,166 of 1,292 Australian RealWaste photos. This exploratory check covered food, glass and cardboard only.

The public data covered few sanitary and special-care objects, so I generated pad and battery shapes. Across 120 synthetic scenes with held-out source assets, adding composites reduced mean absolute contamination error from 41.5 to 2.4 percentage points. On real Open Images photos, dry-item mask AP50 moved from 0.513 to 0.522. That small comparison covers just 11 annotated dry instances. The mixed model incorrectly scored all 24 synthetic empty controls. Operators must skip empty bins and reject unreliable masks. Real hostel performance remains unknown.

## Waste problem and measurement

Food and other misplaced waste in dry hostel bins complicate recycling. BinAudit helps residents see a recurring mistake each week. The prototype estimates the share of detected surface area in the wrong stream. In a four-week pilot, I would audit the same dry bins at fixed times for two baseline weeks and two weeks with report cards. I would compare independently weighed wrong-stream waste as a share of total dry-bin waste, alongside a comparison floor where possible.

## What comes next

A new check paused seven empty photos, but also paused nine occupied bins. I chose its threshold after reviewing those examples. In a separate experiment, adding DWSD images reduced organic recall on ReciclAI, so I kept the previous segmentation model.

Validate empty-bin rejection and real-world item recognition before a campus rollout. Shared records across housekeeping devices would require a campus-managed store.

Built with Python, Ultralytics YOLO11, Open Images, ONNX Runtime Web, JavaScript, Canvas and Hugging Face Spaces.
