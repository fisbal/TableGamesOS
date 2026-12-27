"""Builds the players' bodies: a man and a woman, their clothes, shoes and hands, on one skeleton.
Everything comes from MakeHuman's assets (base mesh, targets, clothes, rig weights), CC0 1.0: github.com/makehumancommunity/makehuman, LICENSE.md part C.
Usage: python3 scripts/build-body.py <makehuman checkout>/makehuman/data <makehuman-data>/data src/client/three/body
(the second folder is /usr/share/makehuman/data of Ubuntu's makehuman-data package, for clothes and rigs)"""
import json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter

D, A, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)
V, F, g = [], [], ''
for l in open(D + '/3dobjs/base.obj'):
    p = l.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f' and g == 'body': F.append([int(q.split('/')[0]) - 1 for q in p[1:]])
V = np.array(V)

def target(v, f, k):
    for l in open(f'{D}/targets/{f}.target'):
        p = l.split()
        if p and p[0][0] != '#': v[int(p[0])] += k * np.array([float(x) for x in p[1:4]])
def person(sex, extra):
    v = V.copy(); m = 'macrodetails'
    target(v, f'{m}/caucasian-{sex}-young', 1)
    target(v, f'{m}/universal-{sex}-young-averagemuscle-averageweight', 1)
    target(v, f'{m}/proportions/{sex}-young-averagemuscle-averageweight-idealproportions', .6)
    for f, k in extra: target(v, f, k)
    return v
BODY = {'him': person('male', []), 'her': person('female', [])}
# film proportions: a man's shoulders must not dwarf the large painted head
BODY['him'] = BODY['him'] * .55 + BODY['her'] * .45

# ---- skeleton: MakeHuman's game rig, with the names the show uses
G = json.load(open(A + '/rigs/game_engine.mhskel')); DEF = json.load(open(A + '/rigs/default.mhskel')); WT = json.load(open(A + '/rigs/default_weights.mhw'))['weights']
NAME = {'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2', 'neck_01': 'Neck', 'head': 'Head'}
for s, S in (('l', 'Left'), ('r', 'Right')):
    NAME.update({f'clavicle_{s}': S + 'Shoulder', f'upperarm_{s}': S + 'Arm', f'lowerarm_{s}': S + 'ForeArm', f'hand_{s}': S + 'Hand', f'thigh_{s}': S + 'UpLeg', f'calf_{s}': S + 'Leg', f'foot_{s}': S + 'Foot', f'ball_{s}': S + 'Toe'})
    for a, B in (('index', 'Index'), ('middle', 'Middle'), ('ring', 'Ring'), ('pinky', 'Pinky'), ('thumb', 'Thumb')):
        for i in (1, 2, 3): NAME[f'{a}_0{i}_{s}'] = f'{S}Hand{B}{i}'
order = []
def add(n):
    if n in order or n not in NAME: return
    p = G['bones'][n]['parent']
    if p in NAME: add(p)
    order.append(n)
for n in G['bones']: add(n)
BONES = [NAME[n] for n in order]
PARENT = [order.index(G['bones'][n]['parent']) if G['bones'][n]['parent'] in NAME else -1 for n in order]
W = np.zeros((len(V), len(order)))
owner = {}
for i, n in enumerate(order):
    b = G['bones'][n]
    for r in b.get('weights_reference') or b['reference'] or []: owner[r] = i
def find(n):
    while n and n not in owner: n = DEF['bones'][n]['parent']
    return owner[n] if n else order.index('pelvis')
for n, ws in WT.items():
    i = find(n)
    for v, w in ws: W[v, i] += w
print('points without weight', (W.sum(1) < .01).sum())
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

HAND = [i for i, n in enumerate(BONES) if 'Hand' in n]
def scale_hands(v):
    """hands of an animated film: a little larger"""
    for s in ('Left', 'Right'):
        ids = [i for i, n in enumerate(BONES) if n.startswith(s + 'Hand')]; w = W[:, ids].sum(1)[:, None]
        c = v[G['joints'][f"hand_{s[0].lower()}____head"]].mean(0); v += (v - c) * .16 * w
    return v
for v in BODY.values(): scale_hands(v)

# ---- clothes hang on three points of the body each
def slim(v):
    y0 = v[G['joints']['spine_02____head']].mean(0)[1]; y1 = v[G['joints']['upperarm_l____head']].mean(0)[1]
    k = np.clip((v[:, 1] - y0) / (y1 - y0), 0, 1); k = k * k * (3 - 2 * k); arm = np.clip(np.abs(v[:, 0]) / 1.6, 0, 1)
    v[:, 0] -= np.sign(v[:, 0]) * .13 * k * arm * 1.6 * .9
slim(BODY['him'])
def garment(path, v):
    ref, w, off, on, sc = [], [], [], False, {}
    for l in open(f'{A}/clothes/{path}.mhclo'):
        p = l.split()
        if not p or p[0][0] == '#': continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'): sc['xyz'.index(p[0][0])] = (int(p[1]), int(p[2]), float(p[3]))
        elif p[0] == 'verts': on = True
        elif on:
            if len(p) >= 9: ref.append([int(x) for x in p[:3]]); w.append([float(x) for x in p[3:6]]); off.append([float(x) for x in p[6:9]])
            elif len(p) == 1 and p[0].isdigit(): ref.append([int(p[0])] * 3); w.append([1, 0, 0]); off.append([0, 0, 0])
            elif p[0] == 'delete_verts': on = False
    k = np.array([abs(v[sc[j][0], j] - v[sc[j][1], j]) / sc[j][2] if j in sc else 1 for j in range(3)])
    ref, w, off = np.array(ref), np.array(w), np.array(off)
    return (v[ref] * w[..., None]).sum(1) + off * k, (W[ref] * np.abs(w)[..., None]).sum(1)
def pieces(n, faces):
    par = list(range(n))
    def f(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for q in faces:
        for b in q[1:]: par[f(b)] = f(q[0])
    return np.array([f(i) for i in range(n)])
def normals(p, faces):
    n = np.zeros_like(p)
    for q in faces:
        a = np.cross(p[q[1]] - p[q[0]], p[q[2]] - p[q[0]]) + (np.cross(p[q[2]] - p[q[0]], p[q[3]] - p[q[0]]) if len(q) == 4 else 0)
        for i in q: n[i] += a
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

PARTS = []
def emit(name, pos, w, faces, uvs=None):
    """pos: {him, her}; faces index pos; uvs: one (u,v) per corner"""
    nor = {k: normals(p, faces) for k, p in pos.items()}
    seen, src, uv, idx = {}, [], [], []
    for f, q in enumerate(faces):
        c = []
        for j, i in enumerate(q):
            t = tuple(np.round(uvs[f][j], 5)) if uvs is not None else (0, 0)
            if (i, t) not in seen: seen[i, t] = len(src); src.append(i); uv.append(t)
            c.append(seen[i, t])
        idx += [c[0], c[1], c[2]] + ([c[0], c[2], c[3]] if len(c) == 4 else [])
    ww = w[src]; top = np.argsort(-ww, 1)[:, :4]; tw = np.take_along_axis(ww, top, 1); tw /= tw.sum(1, keepdims=True)
    PARTS.append(dict(name=name, pos={k: p[src] for k, p in pos.items()}, nor={k: n[src] for k, n in nor.items()}, uv=np.array(uv), idx=idx, si=top, sw=tw))
    print(name, len(src), 'points', len(idx) // 3, 'triangles')
def quads(z): return [[*q[:3]] if q[3] == q[0] else list(q) for q in z['fvert'].tolist()]
def cloth(path, names):
    z = np.load(f'{A}/clothes/{path}.npz'); faces = quads(z); fit = {k: garment(path, v) for k, v in BODY.items()}; pos = {k: f[0] for k, f in fit.items()}; w = fit['him'][1]
    # the bottom of a sweater or a shirt hangs from the hips; it follows the thighs only a little, and stays outside the trousers
    legs = [BONES.index(s + 'UpLeg') for s in ('Left', 'Right')]
    tops = np.zeros(len(w)); cc = pieces(len(w), faces)
    for c in set(cc):
        if names(pos['him'][cc == c]) in ('sweater', 'shirt', 'blouse'): tops[cc == c] = 1
    move = w[:, legs] * (.6 * tops)[:, None]; out = move.sum(1)
    w[:, legs] -= move; w[:, BONES.index('Hips')] += out
    for q in pos.values(): q[:, [0, 2]] *= (1 + .12 * out)[:, None]
    comp = pieces(len(w), faces); tex = z['texco']; fuv = z['fuvs']
    kinds = {}
    for c in set(comp):
        ids = np.where(comp == c)[0]; p = pos['him'][ids]; kinds[c] = names(p)
        if len(ids) > 40: print('  ', path, len(ids), 'y', p[:, 1].min().round(2), p[:, 1].max().round(2), kinds[c])
    for name in sorted(set(kinds.values()) - {None}):
        sel = [i for i, q in enumerate(faces) if kinds[comp[q[0]]] == name]
        emit(name, pos, w, [faces[i] for i in sel], [[tex[t] for t in fuv[i][:len(faces[i])]] for i in sel])
hips = V[G['joints']['pelvis____head']].mean(0)[1]
cloth('male_casualsuit02/male_casualsuit02', lambda p: 'sweater' if p[:, 1].max() > hips + 2 else 'jeans')
cloth('male_casualsuit03/male_casualsuit03', lambda p: 'shirt' if p[:, 1].min() > -3 else None)
cloth('female_elegantsuit01/female_elegantsuit01', lambda p: 'blouse' if p[:, 1].max() > hips + 2 else 'skirt')
cloth('shoes05/shoes05', lambda p: 'sneakers')
cloth('shoes01/shoes01', lambda p: 'shoes')
# hands and neck of the body itself; legs for the skirt
def skin(name, ok): emit(name, BODY, W, [q for q in F if ok(q)])
hw = W[:, HAND].sum(1); low = {k: v[G['joints']['lowerarm_l____head']].mean(0) for k, v in BODY.items()}
fore = W[:, [BONES.index('LeftForeArm'), BONES.index('RightForeArm')]].sum(1)
wr = [V[G['joints'][f'hand_{s}____head']].mean(0) for s in 'lr']; near = np.minimum(*[np.linalg.norm(V - c, axis=1) for c in wr])
skin('hands', lambda q: max(hw[q]) > .3 or (max(fore[q]) > .5 and max(near[q]) < 1.3))
chin = V[G['joints']['head____head']].mean(0)[1]; nk = W[:, [BONES.index('Neck'), BONES.index('Spine2')]].sum(1); top3 = V[G['joints']['neck_01____head']].mean(0)[1]
skin('neck', lambda q: min(nk[q]) > .4 and min(V[q, 1]) > top3 - .75 and max(V[q, 1]) < chin + .1 and max(abs(V[q, 0])) < 1.1)
leg = W[:, [i for i, n in enumerate(BONES) if n.endswith('Leg')]].sum(1)
skin('legs', lambda q: min(leg[q]) > .5 and max(V[q, 1]) < hips - 2)

# ---- one file: header, then plain arrays
foot = {k: min(P['pos'][k][:, 1].min() for P in PARTS if P['name'] == 'sneakers') for k in BODY}
def met(k, p): return (np.asarray(p) - [0, foot[k], 0]) * .1
blob = b''
def put(a):
    global blob
    blob += b'\0' * (-len(blob) % 4); o = len(blob); blob += a.tobytes(); return [o, a.size]
head = {'bones': BONES, 'parents': PARENT, 'at': {k: [[round(float(x), 5) for x in met(k, v[G['joints'][n + '____head']].mean(0))] for n in order] for k, v in BODY.items()}, 'tips': {k: {NAME[n]: [round(float(x), 5) for x in met(k, v[G['joints'][n + '____tail']].mean(0))] for n in order if n[:-1].endswith('03_') or n in ('head',)} for k, v in BODY.items()}, 'parts': {}}
for P in PARTS:
    h = {'pos': {}, 'nor': {}}
    for k in BODY: h['pos'][k] = put(np.round(met(k, P['pos'][k]) * 16000).astype('<i2')); h['nor'][k] = put(np.round(P['nor'][k] * 127).astype('i1'))
    if P['uv'].any(): h['uv'] = put(np.round(np.clip(P['uv'], 0, 1) * 65535).astype('<u2'))
    h['skin'] = put(P['si'].astype('u1')); sw = np.round(P['sw'] * 255).astype(int); sw[:, 0] += 255 - sw.sum(1); h['weight'] = put(sw.astype('u1')); h['index'] = put(np.array(P['idx']).astype('<u2')); head['parts'][P['name']] = h
j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
open(OUT + '/people.bin', 'wb').write(struct.pack('<I', len(j)) + j + blob); print('people.bin', (4 + len(j) + len(blob)) // 1024, 'KB')
for k in BODY: print(k, 'neck', head['at'][k][BONES.index('Neck')], 'head', head['at'][k][BONES.index('Head')], head['tips'][k]['Head'])
# folds of the cloth (normal map) and its soft shadows (ao, in red)
for n, src, s in (('casual', 'male_casualsuit02/male_casualsuit02', 1024), ('shirt', 'male_casualsuit03/male_casualsuit03', 1024), ('elegant', 'female_elegantsuit01/female_elegantsuit01', 1024)):
    Image.open(f'{A}/clothes/{src}_normal.png').convert('RGB').resize((s, s), Image.LANCZOS).save(f'{OUT}/{n}-folds.webp', quality=80, method=6)
    d = Image.open(f'{A}/clothes/{src}_ao.png').convert('L').resize((512, 512), Image.LANCZOS).point(lambda x: int(120 + x * .53)); d.save(f'{OUT}/{n}-soft.webp', quality=80, method=6)
