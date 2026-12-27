"""Cuts the painted heads for the bodies: head, hair, neck and collar stay, the painted shoulders fade out over the body's own clothes.
Also reads the colours of the skin and of the clothes. Usage (from this folder, after pack.py): python heads.py"""
import json, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from faces import D
P = '../../src/client/ui/people/'; OUT = '../../src/client/three/body/heads.json'
IDS = 'luna coco ruby maya kira jade nova regina stella pixel rex ace milo ziggy kenzo gusto duke marin turbo bolt'.split()
# middle of the collar, in 1/400 of the picture; the clothes' colour is read at the second point; third: how far the collar is kept (half width, half height)
C = dict(luna=((190,345),(250,385),(85,45)), coco=((208,330),(110,370),(70,60)), ruby=((185,365),(185,385),(95,40)), maya=((205,350),(110,390),(75,45)), kira=((180,385),(110,385),(80,40)),
 jade=((200,385),(130,390),(80,40)), nova=((205,365),(130,385),(90,35)), regina=((200,320),(110,370),(65,75)), stella=((215,325),(110,370),(70,60)), pixel=((203,345),(140,385),(70,50)),
 rex=((200,375),(60,385),(110,60)), ace=((205,365),(80,388),(95,38)), milo=((215,370),(90,388),(85,35)), ziggy=((212,370),(100,392),(85,45)), kenzo=((200,385),(100,390),(110,45)),
 gusto=((205,365),(110,385),(90,45)), duke=((210,365),(100,385),(85,35)), marin=((200,320),(100,370),(60,60)), turbo=((226,368),(120,392),(95,45)), bolt=((200,340),(90,375),(65,45)))
# sweaters with an open neck: the painting stops at a clean round edge. Half width and depth under the collar's middle
CREW = dict(rex=(62, 14), milo=(52, 12), ziggy=(56, 16), kenzo=(62, 6), gusto=(58, 14), duke=(56, 14), turbo=(66, 14))
LONG = ('luna', 'ruby', 'kira', 'jade', 'nova', 'pixel')
out = {}
S = 512
def main(todo):
    for n, i in enumerate(IDS, 1):
        im = Image.open(P + i + '.webp').convert('RGBA').resize((S, S), Image.LANCZOS); a = np.asarray(im).astype(float).copy(); k = S / 400
        (cx, cy), (sx, sy), (rw, rh) = C[i]
        def at(x, y, r=5): x, y, r = int(x * k), int(y * k), int(r * k); b = a[max(0, y - r):y + r, x - r:x + r]; b = b[b[..., 3] > 200]; return np.median(b[:, :3], 0)
        cloth = at(sx, sy)
        e1, e2 = D[n][:2]; g = lambda x, y: ((198 + x * 1.25) / 896 * 400, (170 + y * 1.25) / 896 * 400)
        ex, ey = g((e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2); mx, my = g(*D[n][2][:2])
        fy, fx = np.mgrid[0:S, 0:S] / k; f = np.hypot((fx - ex) / 46, (fy - (ey + my) / 2) / 44) < 1; f = a[f][:, :3]; w = f.max(1) - f.min(1); f = f[(w > 25) & (f[:, 0] > f[:, 2] + 12)]; skin = np.percentile(f, 62, axis=0)
        yy, xx = np.mgrid[0:S, 0:S] / k
        # the painted shoulders: colours of the clothes, under the chin, away from the collar
        rgb = a[..., :3]; lum = lambda c: c.sum(-1, keepdims=True) + 30
        d = np.linalg.norm(rgb / lum(rgb) - cloth / lum(cloth), axis=-1) * 3 + .25 * np.abs(np.log(lum(rgb)[..., 0] / lum(cloth)[0]))
        same = np.clip((.62 - d) / .2, 0, 1) if i != 'kira' else np.zeros_like(d)
        away = np.clip((np.hypot((xx - cx) / rw, (yy - cy) / rh) - .82) / .36, 0, 1)
        side = np.clip((np.abs(xx - cx) - rw * 1.02) / 8, 0, 1) * np.clip((yy - cy + rh * .9) / 10, 0, 1)
        m = np.where(yy > cy - rh * (.45 if i in LONG else .95), same * away, 0)
        m = np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.MedianFilter(5)))
        m = np.asarray(Image.fromarray(m).filter(ImageFilter.MaxFilter(3 if i in LONG else 9)).filter(ImageFilter.GaussianBlur(1.6))) / 255. * np.clip((yy - cy + rh) / 10, 0, 1)
        # what the wider brush took from the neck and the white collars
        m = m * np.where((d > .95) & (np.abs(xx - cx) < rw), 0, 1)
        # nothing ends in a straight line at the bottom: locks of hair and cloth end in points
        rs = np.random.RandomState(n); wave = np.interp(np.arange(S), np.linspace(0, S, 60), rs.rand(60)) * 26
        inside = np.clip((rw * 1.0 - np.abs(xx - cx)) / 14, 0, 1)
        tip = np.clip((396 - wave[None, :] - yy) / 12, 0, 1)
        tip = tip * (1 - inside) + np.clip((392 - yy) / 34, 0, 1) * inside
        if i in CREW:
            hw, dp = CREW[i]; u = np.clip(np.abs(xx - cx) / hw, 0, 1); edge = cy + dp * np.sqrt(1 - u ** 2) - 24 * u ** 3
            below = np.clip((yy - edge) * k + .5, 0, 1); outside = np.clip((np.abs(xx - cx) - hw) * k + .5, 0, 1) * np.clip((yy - (cy - 30)) / 3, 0, 1)
            band = np.clip(1 - np.abs(yy - edge + 3.2) / 3.2, 0, 1) * (np.abs(xx - cx) < hw)  # the ribbed edge of the sweater
            a[..., :3] = a[..., :3] * (1 - band[..., None]) + cloth * .8 * band[..., None]
            m = np.maximum(below, outside); tip = 1
        a[..., 3] *= (1 - m) * tip
        o = Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA')
        if not todo or i in todo: o.save(P + i + '.head.webp', quality=86, method=6)
        hx = lambda c: '#%02x%02x%02x' % tuple(int(v) for v in c)
        out[i] = dict(neck=[round(cx / 400, 4), round(cy / 400, 4)], mouth=[round(mx / 400, 4), round(my / 400, 4)], skin=hx(skin), cloth=hx(cloth))
    json.dump(out, open(OUT, 'w'), indent=0)
    s = Image.new('RGB', (2000, 1600), (120, 90, 140))
    for n, i in enumerate(IDS):
        v = Image.open(P + i + '.head.webp').convert('RGBA').resize((400, 400)); x, y = 400 * (n % 5), 400 * (n // 5); s.paste(v, (x, y), v); d = ImageDraw.Draw(s)
        d.rectangle([x, y, x + 30, y + 30], fill=out[i]['skin']); d.rectangle([x + 30, y, x + 60, y + 30], fill=out[i]['cloth'])
    s.save('c.png')
main(sys.argv[1:])
