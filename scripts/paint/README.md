# How the twenty painted people were made

Everything runs on a plain computer (4 processors, 16 GB), without a paid service. Run from this folder; the work goes to `f/` (not kept in the repository).

1. `paint.py jobs.txt` paints pictures: SDXL base 1.0 with the 8-step SDXL-Lightning network (CreativeML Open RAIL++-M licence) in `m/sdxl`.
   One line per picture: `start picture|result|strength|seed|size|steps|words`. The words of the twenty portraits: `art/painted/jobs.txt`; the start pictures were our own 3D heads (`guide.py`, git history).
   The portraits Martin chose are in `art/painted/01.webp` to `20.webp`.
2. `cut.py` cuts them out of the grey background (BiRefNet, MIT licence: `mat/b.onnx`, from the releases of danielgatis/rembg).
3. `faces.py guides` closes the eyes; then `paint.py` with `jobs-faces.txt` (strength 0.36) makes the lids look painted (`f/NN-shutp.png`).
   The places of the eyes and the mouth are in `faces.py`, with two corrections of the portraits (`whole`: noses too red, a hard shade on a jaw).
   `low.py` makes the sad face and the kiss (Martin, 2026-12-27: the painted ones looked crumpled in the game): the whole smile goes, folds of the cheeks too
   (skin flows over it, hair, beard and nose stay), then a mouth with real lips is drawn between nose and chin (Martin, 2026-12-28: a thin line under the nose looked wrong).
   Moustaches curl up over a smile, so they are put back with their ends down (`TASH`). Sad people keep their eyes open and lift the inner ends of their eyebrows. No painting step.
4. `pack.py` writes the pictures of the app in `src/client/ui/people` and a sheet to look at, `k.png`.
5. `heads.py` measures the mouth, the skin and the colour of the clothes for the full bodies (`src/client/three/body/heads.json`). The 3D heads come from `scripts/heads3d`.
   The android body comes from `../build-android.py`; its skeleton, and the dressed human bodies we used before, from `../build-body.py` (MakeHuman's assets, CC0), kept in `art/body`.
