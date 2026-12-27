# How the twenty painted people were made

Everything runs on a plain computer (4 processors, 16 GB), without a paid service. Run from this folder; the work goes to `f/` (not kept in the repository).

1. `paint.py jobs.txt` paints pictures: SDXL base 1.0 with the 8-step SDXL-Lightning network (CreativeML Open RAIL++-M licence) in `m/sdxl`.
   One line per picture: `start picture|result|strength|seed|size|steps|words`. The words of the twenty portraits: `art/painted/jobs.txt`; the start pictures were our own 3D heads (`guide.py`, git history).
   The portraits Martin chose are in `art/painted/01.webp` to `20.webp`.
2. `cut.py` cuts them out of the grey background (BiRefNet, MIT licence: `mat/b.onnx`, from the releases of danielgatis/rembg).
3. `faces.py guides` closes the eyes and draws puckered lips over each portrait; `sad.py` does the sad faces. The places of the eyes and the mouth are in `faces.py`.
   Then `paint.py` again with `jobs-faces.txt` and `jobs-sad.txt` (strength 0.4) makes the mouths look painted. Closed eyes are good without it.
   Marin (18): `marin.py` closes his smile under the moustache, because the general guides leave a smear.
4. `pack.py` writes the pictures of the app in `src/client/ui/people` and a sheet to look at, `k.png`.
5. `heads.py` takes the shoulders off (`<id>.head.webp`), and measures the neck, the skin and the colour of the clothes for the full bodies (`src/client/three/body/heads.json`).
   The android body comes from `../build-android.py`; its skeleton, and the dressed human bodies we used before, from `../build-body.py` (MakeHuman's assets, CC0), kept in `art/body`.
