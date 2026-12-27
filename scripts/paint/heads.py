"""Measures the painted people for the 3D scenes: place of the mouth, colour of the skin and of the clothes (src/client/three/body/heads.json).
The heads themselves are made by scripts/heads3d, which also writes the place of the neck. Usage (from this folder, after pack.py): python heads.py"""
import json
import numpy as np
from PIL import Image
from faces import D
P = '../../src/client/ui/people/'; OUT = '../../src/client/three/body/heads.json'
IDS = 'luna coco ruby maya kira jade nova regina stella pixel rex ace milo ziggy kenzo gusto duke marin turbo bolt'.split()
# where the colour of the clothes is read, in 1/400 of the picture
C = dict(luna=(250, 385), coco=(110, 370), ruby=(185, 385), maya=(110, 390), kira=(110, 385), jade=(130, 390), nova=(130, 385), regina=(110, 370), stella=(110, 370), pixel=(140, 385),
 rex=(60, 385), ace=(80, 388), milo=(90, 388), ziggy=(100, 392), kenzo=(100, 390), gusto=(110, 385), duke=(100, 385), marin=(100, 370), turbo=(120, 392), bolt=(90, 375))
S = 512
def main():
    out = json.load(open(OUT))
    for n, i in enumerate(IDS, 1):
        a = np.asarray(Image.open(P + i + '.webp').convert('RGBA').resize((S, S), Image.LANCZOS)).astype(float); k = S / 400
        def at(x, y, r=5): x, y, r = int(x * k), int(y * k), int(r * k); b = a[max(0, y - r):y + r, x - r:x + r]; b = b[b[..., 3] > 200]; return np.median(b[:, :3], 0)
        cloth = at(*C[i]); g = lambda x, y: ((198 + x * 1.25) / 896 * 400, (170 + y * 1.25) / 896 * 400); e1, e2 = D[n][:2]
        ex, ey = g((e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2); mx, my = g(*D[n][2][:2])
        fy, fx = np.mgrid[0:S, 0:S] / k; f = np.hypot((fx - ex) / 46, (fy - (ey + my) / 2) / 44) < 1; f = a[f][:, :3]; w = f.max(1) - f.min(1); f = f[(w > 25) & (f[:, 0] > f[:, 2] + 12)]; skin = np.percentile(f, 62, axis=0)
        hx = lambda c: '#%02x%02x%02x' % tuple(int(v) for v in c)
        out.setdefault(i, {}).update(mouth=[round(mx / 400, 4), round(my / 400, 4)], skin=hx(skin), cloth=hx(cloth))
    json.dump(out, open(OUT, 'w'), indent=0)
if __name__ == '__main__': main()
