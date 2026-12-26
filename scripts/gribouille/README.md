# What the robots of Gribouille know

Makes `public/ink/brain.bin` (a small network that recognises a drawing), `public/ink/sketches.json` (the drawings robots make) and
`src/games/gribouille/people.test.json` (drawings the network has never seen, for the tests).

Drawings: [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) by Google, CC BY 4.0. Only drawings Google marked as recognised are used.

In this folder (about 1 GB of downloads, 30 minutes on 4 cores; the working files are not kept in git):

    pip install jax optax numpy
    gcc -O3 -shared -fPIC -o ras.so ras.c -lm
    python 1-fetch.py && python 2-pictures.py && python 3-train.py 2 && python 4-export.py

`bad.json` lists drawings to leave out (they have the word written on them); look at the chosen ones again after each export.
The picture the network sees is drawn the same way by `raster` in `ras.c` and by `look` in `src/games/gribouille/robots.ts`: change both or none.
