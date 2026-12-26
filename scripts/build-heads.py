"""Packs the human heads' raw material: the head of MakeHuman's base mesh and the shape and expression targets we use.
MakeHuman's assets are CC0 1.0 (public domain): github.com/makehumancommunity/makehuman, LICENSE.md part C.
Usage: python3 scripts/build-heads.py <makehuman checkout>/makehuman/data src/client/three/humans/heads.bin names.txt <system assets>/data
Only the targets in names.txt (one per line) are kept. The system assets (skins, hair, eyebrows, eyes) are CC0 too:
static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html. They go to src/client/three/humans/looks/."""
import json, os, struct, sys, glob
import numpy as np
from PIL import Image, ImageFilter

D, OUT = sys.argv[1], sys.argv[2]
KEEP = set(open(sys.argv[3]).read().split()) if len(sys.argv) > 3 else None
CUT = 5.62  # decimetres: everything of the body above this height (head and neck)
V, T, F, g = [], [], [], ''
for l in open(D + '/3dobjs/base.obj'):
    p = l.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'vt': T.append([float(x) for x in p[1:3]])
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f': F.append((g, [tuple(int(a or 0) for a in q.split('/'))[:2] for q in p[1:]]))
V = np.array(V)
PARTS = [('skin', lambda g: g == 'body'), ('lashes', lambda g: 'eyelashes' in g), ('teeth', lambda g: 'teeth' in g), ('tongue', lambda g: g == 'helper-tongue'),
         ('eyeL', lambda g: g == 'helper-l-eye'), ('eyeR', lambda g: g == 'helper-r-eye')]
new, order, uv, index, parts = {}, [], [], [], {}
for name, ok in PARTS:
    a = len(index)
    v0 = len(order)
    for g, f in F:
        if not ok(g): continue
        if name == 'skin' and min(V[i - 1, 1] for i, _ in f) < CUT: continue
        q = []
        for i, t in f:
            k = (i, t if name == 'lashes' else 0)
            if k not in new:
                new[k] = len(order); order.append(i - 1); uv.append(T[t - 1] if t else [0, 0])
            q.append(new[k])
        index += [q[0], q[1], q[2]] + ([q[0], q[2], q[3]] if len(q) == 4 else [])
    parts[name] = {'index': [a, len(index) - a], 'verts': [v0, len(order) - v0]}

# hair: every point hangs on three points of the base mesh; those that are not part of the head yet come along as 'refs'
A = sys.argv[4] if len(sys.argv) > 4 else None
OUTD = os.path.join(os.path.dirname(OUT), 'looks')
def garment(kind, n):
    d = f'{A}/{kind}/{n}'
    ref, w, off, scale, on = [], [], [], [1, 1, 1], False
    for l in open(f'{d}/{n}.mhclo'):
        p = l.split()
        if not p or p[0][0] == '#': continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'):
            j = 'xyz'.index(p[0][0]); scale[j] = abs(V[int(p[1]), j] - V[int(p[2]), j]) / float(p[3])
        elif p[0] == 'verts': on = True
        elif on:
            if len(p) >= 9: ref.append([int(x) for x in p[:3]]); w.append([float(x) for x in p[3:6]]); off.append([float(x) for x in p[6:9]])
            elif len(p) == 1: ref.append([int(p[0])] * 3); w.append([1, 0, 0]); off.append([0, 0, 0])
            elif p[0] in ('delete_verts', 'weights'): on = False
    z = np.load(f'{d}/{n}.npz')
    ref, w, off = np.array(ref), np.array(w), np.array(off) * scale
    assert len(ref) == len(z['coord']), (n, len(ref), len(z['coord']))
    seen, tri, pick = {}, [], []
    for f, t in zip(z['fvert'].tolist(), z['fuvs'].tolist()):
        q = []
        for k in zip(f, t):
            if k not in seen: seen[k] = len(pick); pick.append(k)
            q.append(seen[k])
        tri += [q[:3]] + ([[q[0], q[2], q[3]]] if q[3] not in (q[0], q[2]) else [])
    pick = np.array(pick)
    return dict(ref=ref[pick[:, 0]], w=w[pick[:, 0]], off=off[pick[:, 0]], uv=z['texco'][pick[:, 1]], tri=np.array(tri), at=np.unique(pick[:, 0], return_inverse=True)[1])
HAIR = ['afro01', 'bob01', 'bob02', 'braid01', 'long01', 'ponytail01', 'short01', 'short02', 'short03', 'short04']
cuts = {n: garment('hair', n) for n in HAIR} if A else {}
have = {i for i, _ in new}
v0 = len(order)
for c in cuts.values():
    for i in np.unique(c['ref']):
        if i + 1 not in have: have.add(int(i) + 1); new[(int(i) + 1, 0)] = len(order); order.append(int(i)); uv.append([0, 0])
parts['refs'] = {'index': [len(index), 0], 'verts': [v0, len(order) - v0]}
order = np.array(order)
back = {}
for k, i in enumerate(order): back.setdefault(int(i), []).append(k)
print({k: v['verts'][1] for k, v in parts.items()}, len(index) // 3, 'triangles')

def load(path):
    d = {}
    for l in open(path):
        if l[0] in '#\n': continue
        p = l.split()
        for k in back.get(int(p[0]), []): d[k] = np.array([float(x) for x in p[1:4]])
    return d
def add(*ds):
    o = {}
    for d in ds:
        for k, v in d.items(): o[k] = o.get(k, 0) + v
    return o
tg = {}
M = D + '/targets/'
for r in ('african', 'asian', 'caucasian'):
    for s in ('female', 'male'): tg[f'{r}-{s}'] = load(f'{M}macrodetails/{r}-{s}-young.target')
for s in ('female', 'male'):
    U = f'{M}macrodetails/universal-{s}-young-'
    tg[f'u-{s}'] = load(U + 'averagemuscle-averageweight.target')
    for k, f in (('fit', 'maxmuscle-averageweight'), ('thin', 'averagemuscle-minweight'), ('full', 'averagemuscle-maxweight')):
        tg[f'u-{s}-{k}'] = add(load(U + f + '.target'), {i: -v for i, v in tg[f'u-{s}'].items()})
    tg[f'ideal-{s}'] = load(f'{M}macrodetails/proportions/{s}-young-averagemuscle-averageweight-idealproportions.target')
for d in ('head', 'cheek', 'chin', 'ears', 'eyebrows', 'eyes', 'forehead', 'mouth', 'neck', 'nose'):
    for f in sorted(glob.glob(f'{M}{d}/*.target')):
        n = os.path.basename(f)[:-7]
        if n[:2] == 'r-': continue
        tg[n[2:] if n[:2] == 'l-' else n] = add(load(f), load(f.replace('/l-', '/r-'))) if n[:2] == 'l-' else load(f)
for r in ('african', 'asian', 'caucasian'):
    for f in sorted(glob.glob(f'{M}expression/units/{r}/*.target')):
        tg['x-' + r + '-' + os.path.basename(f)[:-7]] = load(f)
if KEEP: tg = {k: v for k, v in tg.items() if k in KEEP}

# outlines on the base mesh, right half, from the middle to the corner: the upper lip's edge, then two rows around the lower lip's
MARKS = {'lipU': [466, 7222, 7220, 7212, 11954, 7208, 7173, 7172, 7184], 'lipA': [496, 7245, 7235, 7130, 7131, 7133, 11941, 7184],
         'lipB': [492, 7241, 11939, 7161, 7160, 7159, 10369, 7184]}
blob = bytearray()
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
P = V[order]
head = {'n': len(order), 'parts': parts, 'base': put(P.astype('<f4')), 'uv': put(np.array(uv).astype('<f4')), 'index': [put(np.array(index).astype('<u2')), len(index)], 'targets': {}, 'marks': {k: [back[i][0] for i in v] for k, v in MARKS.items()}}
for k, d in tg.items():
    d = {i: v for i, v in d.items() if np.abs(v).max() > 0.0015}
    if not d: continue
    ix = np.array(sorted(d)); dv = np.array([d[i] for i in ix])
    s = float(np.abs(dv).max()) / 32000
    if s < 1e-9: continue
    head['targets'][k] = [put(ix.astype('<u2')), put(np.round(dv / s).astype('<i2')), len(ix), s]
j = json.dumps(head, separators=(',', ':')).encode()
j += b' ' * (-(len(j) + 4) % 4)
open(OUT, 'wb').write(struct.pack('<I', len(j)) + j + blob)
print(len(head['targets']), 'targets', os.path.getsize(OUT) // 1024, 'KB')

if not A: sys.exit()
os.makedirs(OUTD, exist_ok=True)
# hair meshes
blob = bytearray(); info = {}
for n, c in cuts.items():
    o = float(np.abs(c['off']).max()) / 32000
    ref = np.array([[back[int(i)][0] for i in r] for r in c['ref']])
    info[n] = {'n': len(ref), 't': len(c['tri']), 'k': o, 'ref': put(ref.astype('<u2')), 'w': put(np.round(np.clip(c['w'], -3.9, 3.9) * 8000).astype('<i2')), 'off': put(np.round(c['off'] / o).astype('<i2')),
               'uv': put(np.round(np.clip(c['uv'], 0, 1) * 65535).astype('<u2')), 'at': put(c['at'].astype('<u2')), 'tri': put(c['tri'].astype('<u2'))}
j = json.dumps(info, separators=(',', ':')).encode(); j += b' ' * (-(len(j) + 4) % 4)
open(f'{OUTD}/hair.bin', 'wb').write(struct.pack('<I', len(j)) + j + blob)
# hair pictures: grey, all equally bright; the colour is given in the app
def lin(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
for n in HAIR:
    f = [x for x in glob.glob(f'{A}/hair/{n}/*.png') if 'normal' not in x][0]
    im = np.asarray(Image.open(f).convert('RGBA')).astype(float) / 255
    y = im[..., :3] @ [0.35, 0.45, 0.2]; a = im[..., 3]
    solid = a > 0.6
    lo, mid, hi = np.percentile(y[solid], [3, 50, 98])
    g = np.where(y < mid, 0.5 * np.clip((y - lo) / max(mid - lo, 1e-3), 0, 1) ** 0.8, 0.5 + 0.5 * np.clip((y - mid) / max(hi - mid, 1e-3), 0, 1))
    # the colour of the strands runs on under the clear parts, so that no dark rim shows
    G = Image.fromarray((g * a * 255).astype('u1')); B = Image.fromarray((a * 255).astype('u1'))
    s = np.asarray(G.filter(ImageFilter.GaussianBlur(9))).astype(float); b = np.asarray(B.filter(ImageFilter.GaussianBlur(9))).astype(float)
    far = np.where(b > 3, s / np.maximum(b, 1), 0.45)
    g = np.clip(np.where(a > 0.35, g, far), 0, 1)
    px = np.stack([g * 255, a * 255, g * 0], -1).astype('u1')  # red = shade, green = cover
    Image.fromarray(px).resize((1024, 1024), Image.LANCZOS).save(f'{OUTD}/hair-{n}.webp', quality=82, method=6)
# skins: from MakeHuman's layout to the app's flat map of the face
W, SIDE, Y0, Y1, AXIS = 1024, 1.75, 6.1, 8.42, 0.35
def flat(p): return np.stack([(0.5 + np.clip(np.arctan2(p[:, 0], p[:, 2] - AXIS) / SIDE, -1, 1) / 2) * W, (1 - np.clip((p[:, 1] - Y0) / (Y1 - Y0), 0, 1)) * W], -1)
def bake(pos, st, tris, size=W):
    """for every point of the flat map: where to look in the source picture"""
    F2 = flat(pos); near = np.hypot(pos[:, 0], pos[:, 2] - AXIS); M = np.full((size, size, 2), -1.0); Z = np.full((size, size), -9.0)
    for a, b, c in tris:
        A2, B2, C2 = F2[a[0]], F2[b[0]], F2[c[0]]
        x0, x1 = int(min(A2[0], B2[0], C2[0])), int(max(A2[0], B2[0], C2[0])) + 1; y0, y1 = int(min(A2[1], B2[1], C2[1])), int(max(A2[1], B2[1], C2[1])) + 1
        if x1 - x0 > size / 3: continue
        x1, y1 = min(x1, size - 1), min(y1, size - 1)
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        den = (B2[1] - C2[1]) * (A2[0] - C2[0]) + (C2[0] - B2[0]) * (A2[1] - C2[1])
        if abs(den) < 1e-6: continue
        u = ((B2[1] - C2[1]) * (gx - C2[0]) + (C2[0] - B2[0]) * (gy - C2[1])) / den; v = ((C2[1] - A2[1]) * (gx - C2[0]) + (A2[0] - C2[0]) * (gy - C2[1])) / den; w = 1 - u - v
        r = u * near[a[0]] + v * near[b[0]] + w * near[c[0]]
        ok = (u > -0.02) & (v > -0.02) & (w > -0.02) & (r > Z[y0:y1 + 1, x0:x1 + 1])
        Z[y0:y1 + 1, x0:x1 + 1][ok] = r[ok]
        M[y0:y1 + 1, x0:x1 + 1][ok] = (u[..., None] * st[a[1]] + v[..., None] * st[b[1]] + w[..., None] * st[c[1]])[ok]
    return M
def look(M, im):
    h, w = im.shape[:2]; x = np.clip(M[..., 0] * w - 0.5, 0, w - 1.001); y = np.clip((1 - M[..., 1]) * h - 0.5, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int); fx, fy = (x - i)[..., None], (y - j)[..., None]
    return (im[j, i] * (1 - fx) + im[j, i + 1] * fx) * (1 - fy) + (im[j + 1, i] * (1 - fx) + im[j + 1, i + 1] * fx) * fy
T = np.array(T); tris = []
for g, f in F:
    if g != 'body' or min(V[i - 1, 1] for i, _ in f) < CUT: continue
    q = [(i - 1, t - 1) for i, t in f]; tris += [q[:3]] + ([[q[0], q[2], q[3]]] if len(q) == 4 else [])
M = bake(V, T, tris); hole = M[..., 0] < 0
def fill(im, hole):
    im = im.copy(); im[hole] = 0
    for r in (2, 5, 12, 30, 80, 200):
        if not hole.any(): break
        k = Image.fromarray(((~hole) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(r)); k = np.asarray(k).astype(float)
        b = np.stack([np.asarray(Image.fromarray((im[..., c] * ~hole).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype(float) for c in range(im.shape[2])], -1)
        can = hole & (k > 24); im[can] = np.clip(b[can] / k[can][:, None] * 255, 0, 255); hole = hole & ~can
    return im
SKINS = {'her1': 'young_lightskinned_female_diffuse', 'her2': 'young_lightskinned_female_diffuse2', 'her3': 'young_lightskinned_female_diffuse3', 'him1': 'young_lightskinned_male_diffuse', 'him2': 'young_lightskinned_male_diffuse2',
         'him3': 'young_lightskinned_male_diffuse3', 'herD': 'young_darkskinned_female_diffuse', 'himD': 'young_darkskinned_male_diffuse'}
for k, n in SKINS.items():
    im = np.asarray(Image.open(f'{A}/skins/textures/{n}.png').convert('RGB')).astype(float)
    Image.fromarray(fill(look(M, im), hole).astype('u1')).save(f'{OUTD}/skin-{k}.webp', quality=88, method=6)
# eyebrows, in the same map: right half only, a strip each
BX, BY, BW, BH = 512, 390, 256, 128
sheet = np.zeros((BH * 6, BW * 2))
for b in range(12):
    n = f'eyebrow{b + 1:03d}'; c = garment('eyebrows', n)
    pos = sum(V[c['ref'][:, j]] * c['w'][:, j:j + 1] for j in range(3)) + c['off']
    Mb = bake(pos, c['uv'], [[(i, i) for i in t] for t in c['tri']])
    a = look(Mb, np.asarray(Image.open(f'{A}/eyebrows/{n}/{n}.png').convert('RGBA')).astype(float)[..., 3:])[..., 0] * (Mb[..., 0] >= 0)
    ys, xs = np.nonzero(a[:, 512:] > 20); print(n, 'x', xs.min(), xs.max(), 'y', ys.min(), ys.max())
    sheet[(b // 2) * BH:(b // 2 + 1) * BH, (b % 2) * BW:(b % 2 + 1) * BW] = a[BY:BY + BH, BX:BX + BW]
Image.fromarray(sheet.astype('u1')).save(f'{OUTD}/brows.webp', quality=85, method=6)
# one iris, unrolled and grey
im = np.asarray(Image.open(f'{A}/eyes/materials/brownlight_eye.png').convert('RGB')).astype(float)
t, r = np.meshgrid((np.arange(512) + 0.5) / 512 * 2 * np.pi, (np.arange(96) + 0.5) / 96 * 1.04 * 117)
i = look(np.stack([(301 + r * np.cos(t)) / 1024, 1 - (719 + r * np.sin(t)) / 1024], -1), im) @ [0.4, 0.45, 0.15]
Image.fromarray(np.clip(i, 0, 255).astype('u1')).save(f'{OUTD}/iris.webp', quality=85)
print(sum(os.path.getsize(x) for x in glob.glob(OUTD + '/*')) // 1024, 'KB of looks')
