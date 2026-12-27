"""
Our own android body, drawn here with formulas (signed distances), on the skeleton of art/body/people.bin (scripts/build-body.py): src/client/three/body/android.bin
Run (numpy, scipy, scikit-image, fast-simplification): python scripts/build-android.py art/body src/client/three/body
Only the middle and the left side are designed; the right side is the mirror. Every piece hangs on one bone, as in a real machine.
Materials: shell (the colour of the person's clothes), white, core (dark joints), glow (small lights).
"""
import json, struct, sys
import numpy as np
from scipy.interpolate import PchipInterpolator
import fast_simplification
from skimage.measure import marching_cubes
IN, OUT = sys.argv[1:3]; STEP = .003; KEEP = float(sys.argv[3]) if len(sys.argv) > 3 else .042
raw = open(IN + '/people.bin', 'rb').read(); n = struct.unpack('<I', raw[:4])[0]; H = json.loads(raw[4:4 + n]); BONES = H['bones']
nz = lambda v: np.asarray(v, float) / np.linalg.norm(v)
def smax(a, b, k): h = np.clip(.5 + .5 * (a - b) / k, 0, 1); return b + (a - b) * h + k * h * (1 - h)
def smin(a, b, k): return -smax(-a, -b, k)

class Sdf:
    """keeps a function of points (…,3) and the box it lives in"""
    def __init__(s, f, lo, hi): s.f, s.lo, s.hi = f, np.array(lo, float), np.array(hi, float)
    def __or__(s, o): return Sdf(lambda p: np.minimum(s.f(p), o.f(p)), np.minimum(s.lo, o.lo), np.maximum(s.hi, o.hi))
    def join(s, o, k): return Sdf(lambda p: smin(s.f(p), o.f(p), k), np.minimum(s.lo, o.lo) - k / 4, np.maximum(s.hi, o.hi) + k / 4)
    def cut(s, o, k=.004): return Sdf(lambda p: smax(s.f(p), -o.f(p), k), s.lo, s.hi)
    def both(s, o, k=.004): return Sdf(lambda p: smax(s.f(p), o.f(p), k), np.maximum(s.lo, o.lo), np.minimum(s.hi, o.hi))
    def grow(s, r): return Sdf(lambda p: s.f(p) - r, s.lo - r, s.hi + r)
    def seam(s, g, w=.0022, deep=.005):
        """a thin line in the surface where g (a function) is zero"""
        return Sdf(lambda p: (lambda d: smax(d, -np.maximum(np.abs(g(p)) - w, -(d + deep)), .002))(s.f(p)), s.lo, s.hi)
def ball(c, r):
    c = np.array(c, float); r = np.ones(3) * r
    return Sdf(lambda p: (np.linalg.norm((p - c) / r, axis=-1) - 1) * r.min(), c - r, c + r)
def frame(a, b, front=(0, 0, 1)):
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); u = (b - a) / L; f = np.array(front, float); f = nz(f - u * (f @ u)); return a, u, f, np.cross(u, f), L
def loft(a, b, prof, front=(0, 0, 1), power=2.3, r=.012):
    """a rounded limb from a to b: rows of (t, half width, front, back)"""
    a, u, f, s, L = frame(a, b, front); P = np.array(prof, float); t0, t1 = P[0, 0], P[-1, 0]; W, F, B = (PchipInterpolator(P[:, 0], P[:, i]) for i in (1, 2, 3)); R = P[:, 1:].max() + .01
    def g(p):
        q = p - a; t = q @ u / L; tc = np.clip(t, t0, t1); x = q @ s; z = q @ f; w = W(tc); fr = F(tc); bk = B(tc); d = np.where(z > 0, fr, bk)
        e = ((np.abs(x) / w) ** power + (np.abs(z) / d) ** power) ** (1 / power); side = (e - 1) * np.minimum(w, d)
        return smax(side, np.maximum(t0 - t, t - t1) * L, r)
    ends = np.stack([a + u * L * t0, a + u * L * t1]); return Sdf(g, ends.min(0) - R, ends.max(0) + R)
def rod(a, b, ra, rb=None):
    a, b = np.array(a, float), np.array(b, float); rb = ra if rb is None else rb; R = max(ra, rb)
    def g(p): h = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(p - a - h[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * h)
    return Sdf(g, np.minimum(a, b) - R, np.maximum(a, b) + R)
def disc(c, axis, r, h, k=.004):
    c, ax = np.array(c, float), nz(axis)
    def g(p): q = p - c; t = q @ ax; return smax(np.linalg.norm(q - t[..., None] * ax, axis=-1) - r, np.abs(t) - h, k)
    return Sdf(g, c - r - h, c + r + h)
def ring(c, axis, r, w):
    c, ax = np.array(c, float), nz(axis)
    def g(p): q = p - c; t = q @ ax; return np.hypot(np.linalg.norm(q - t[..., None] * ax, axis=-1) - r, t) - w
    return Sdf(g, c - r - w, c + r + w)
def half(c, axis): c, ax = np.array(c, float), nz(axis); return Sdf(lambda p: (p - c) @ ax, [-9] * 3, [9] * 3)

def design(sex):
    at = {b: np.array(p) for b, p in zip(BONES, H['at'][sex])}; tip = {k: np.array(v) for k, v in H['tips'][sex].items()}; she = sex == 'her'
    k = 1.0 if not she else .93; out = []
    J = lambda n: at.get('Left' + n, at.get(n))
    def put(bone, mat, sdf, side, step=None, to=None):
        """to = (bone, a, b): the piece stretches from this bone to that one, like a telescope"""
        out.append((bone, mat, sdf, side, step or STEP, to))
    C, L = 0, 1
    # ---- chest: broad at the top, a waist, a coloured front with a round light
    y0, y1 = J('Spine2')[1] - .02, J('Arm')[1] + .045; sh = J('Arm')[0]
    w = sh - .018 if not she else sh - .028; chest = loft((0, y0, .0), (0, y1, -.008), [
        (0, w * .70, .083 * k, .082 * k), (.22, w * .80, .1 * k, .094 * k), (.52, w * .97, (.122 if not she else .128) * k, .108 * k), (.74, w * 1.0, .112 * k, .108 * k), (.92, w * .84, .078 * k, .088 * k), (1.0, w * .64, .055 * k, .07 * k)], power=2.5, r=.035)
    socket = ball(J('Arm') + [.022, -.022, 0], .076 * k); chest = chest.cut(socket, .008)
    ye = y0 + (y1 - y0) * .47; emblem = np.array([0, ye, .2]); hole = disc(emblem, (0, 0, 1), .029, .2)
    # the lower flanks are white, the rest is coloured
    line = lambda p: (p[..., 1] - (y0 + .062) - np.abs(p[..., 0]) * .55) * .87
    low = Sdf(line, [-9] * 3, [9] * 3); up = Sdf(lambda p: -line(p) + .003, [-9] * 3, [9] * 3)
    mid = lambda p: np.where(p[..., 2] < 0, p[..., 0], 1.)
    yoke = lambda p: np.where(p[..., 2] > 0, (np.abs(p[..., 0]) * .55 + (p[..., 1] - y0) - (.25 if not she else .24)) * .87, 1.)
    face = chest.grow(.004).both(up, .003).seam(mid).seam(yoke); put('Spine2', 'shell', Sdf(face.f, chest.lo - .01, chest.hi + .01).cut(hole, .003), C)
    put('Spine2', 'white', Sdf(chest.both(low, .003).f, chest.lo, [chest.hi[0], y0 + .2, chest.hi[2]]), C)
    # inside the hole: a dark plate with the light
    zf = .098 * k if not she else .1 * k
    zs = np.linspace(.04, .16, 400); zf = zs[np.argmin(np.abs(chest.f(np.stack([0 * zs, 0 * zs + ye, zs], -1))))]
    put('Spine2', 'core', disc((0, ye, zf - .012), (0, 0, 1), .032, .012), C); put('Spine2', 'glow', ball((0, ye, zf - .002), (.0205, .0205, .008)), C, .003)
    put('LeftShoulder', 'core', ball(J('Arm'), .052 * k) | rod(J('Arm'), J('Arm') - [.07, .01, 0], .036 * k), L)
    # collar
    put('Spine2', 'core', loft((0, y1 - .03, -.005), (0, y1 + .035, .0), [(0, .075 * k, .066 * k, .066 * k), (1, .056 * k, .054 * k, .056 * k)], power=2, r=.01), C)
    # ---- belly: dark, three soft rings
    hy = J('Hips')[1]; bw = (.098 if not she else .083); by0, by1 = hy + .035, y0 + .03
    def belly(a, b, g=1.): return loft((0, a, -.006), (0, b, -.004), [(0, bw * g, .074 * k * g, .072 * k * g), (.5, bw * g * 1.05, .08 * k * g, .078 * k * g), (1, bw * g, .074 * k * g, .072 * k * g)], power=2.2, r=.012)
    third = (by1 - by0) / 3
    for i, b in enumerate(('Spine', 'Spine', 'Spine1')): put(b, 'core', belly(by0 + third * i - .004, by0 + third * (i + 1) + .001, 1 + .03 * (1 - i)), C)
    # ---- hips
    hip = J('UpLeg'); pw = hip[0] + (.03 if not she else .043); pelvis = loft((0, hy + .062, -.004), (0, hy - .105, .0), [
        (0, bw * 1.13, .087 * k, .088 * k), (.3, pw * .97, .096 * k, .104 * k), (.6, pw, .094 * k, .114 * k), (.86, pw * .62, .076 * k, .098 * k), (1, pw * .34, .055 * k, .07 * k)], power=2.4, r=.02)
    leghole = rod(hip + [.012, -.03, .003], hip + [.045, -.2, .01], .077 * k); pelvis = pelvis.cut(leghole, .008)
    belt = lambda p: (p[..., 1] - hy - .024 + .25 * np.abs(p[..., 0]) * (p[..., 2] > 0)) * .97
    put('Hips', 'core', pelvis.both(Sdf(lambda p: belt(p) + .002, [-9] * 3, [9] * 3), .003), C); put('Hips', 'shell', pelvis.grow(.003).both(Sdf(lambda p: -belt(p), [-9] * 3, [9] * 3), .003), C)
    put('Hips', 'core', ball(hip + [.004, -.022, .002], .066 * k), L)
    # ---- arm
    A, F, W = J('Arm'), J('ForeArm'), J('Hand'); g = 1. if not she else .84
    u = nz(F - A); inner = np.array([-.84, -.54, 0])
    cap = ball(A + .006 * u - inner * .004, np.array([.071, .071, .068]) * k).both(half(A + inner * .022, inner), .008).both(half(A + u * .042, u), .01)
    put('LeftArm', 'shell', cap.seam(lambda p: (p - A) @ u - .018), L)
    put('LeftArm', 'core', rod(A, F, .031 * g), L, to=('LeftForeArm', A, F))
    put('LeftArm', 'white', loft(A, F, [(.2, .042 * g, .043 * g, .042 * g), (.42, .051 * g, .054 * g, .051 * g), (.66, .047 * g, .049 * g, .047 * g), (.86, .035 * g, .036 * g, .036 * g)], r=.01).seam(lambda p: (p - A) @ u - np.linalg.norm(F - A) * .73), L)
    fu = nz(W - F); axis = nz(np.cross(u, fu)); put('LeftForeArm', 'core', ball(F, .0375 * g), L); put('LeftForeArm', 'shell', disc(F, axis, .021 * g, .0385 * g, .005), L)
    fl = np.linalg.norm(W - F); fore = loft(F, W, [(.17, .034 * g, .035 * g, .034 * g), (.36, .045 * g, .046 * g, .044 * g), (.62, .04 * g, .04 * g, .039 * g), (.86, .031 * g, .031 * g, .031 * g)], front=axis, r=.01)
    ringat = lambda p: (p - F) @ fu - fl * .70
    put('LeftForeArm', 'white', fore.both(Sdf(lambda p: ringat(p) + .001, [-9] * 3, [9] * 3), .003), L); put('LeftForeArm', 'shell', fore.grow(.0035).both(Sdf(lambda p: -ringat(p) + .006, [-9] * 3, [9] * 3), .003), L)
    put('LeftForeArm', 'glow', disc(F + fu * fl * .705, fu, .0375 * g, .0025, .002), L, .003); put('LeftForeArm', 'core', rod(F, W, .021 * g), L, to=('LeftHand', F, W))
    # ---- hand: a dark hand with white plates
    fingers = ('Index', 'Middle', 'Ring', 'Pinky'); roots = [J('Hand' + f + '1') for f in fingers]; across = nz(roots[0] - roots[3]); along = nz(np.mean(roots, 0) - W); back = nz(np.cross(across, along)); back = back if back[0] > 0 else -back
    palm = None
    for r in roots:
        o = rod(W + (r - W) * .22, r - along * .004, .018 * g, .0155 * g); palm = o if palm is None else palm.join(o, .012)
    palm = palm.join(rod(W + (J('HandThumb1') - W) * .4, J('HandThumb1'), .013 * g), .012); put('LeftHand', 'core', palm | ball(W, .023 * g), L, .0035)
    mid_ = np.mean(roots, 0); plate = loft(W + along * .016 + back * .009, mid_ + back * .0075 - along * .006, [(0, .02 * g, .008, .008), (.6, .034 * g, .0085, .008), (1, .036 * g, .007, .007)], front=back, power=3, r=.005); put('LeftHand', 'white', plate, L, .0035)
    for f in fingers + ('Thumb',):
        js = [J(f'Hand{f}{i}') for i in (1, 2, 3)] + [tip[f'LeftHand{f}3']]; r0 = {'Pinky': .0108, 'Thumb': .0138}.get(f, .0125) * (1 if not she else .9)
        for i in range(3):
            a_, b_ = js[i], js[i + 1]; r1 = r0 * (1 - .07 * i); b = f'LeftHand{f}{i + 1}'; put(b, 'core', ball(a_, r1 * .98) | rod(a_, b_, r1 * .7), L, .003)
            v = b_ - a_; put(b, 'white', rod(a_ + v * .24, b_ - v * (.22 if i < 2 else .08), r1 * 1.04, r1 * .97), L, .003)
    # ---- leg
    K, T = J('Leg'), J('Foot'); h = 1. if not she else .95; tu = nz(K - hip)
    thigh = loft(hip, K, [(.13, .062 * h, .066 * h, .066 * h), (.3, .076 * h, .078 * h, .076 * h), (.55, .067 * h, .071 * h, .066 * h), (.78, .054 * h, .058 * h, .053 * h), (.905, .047 * h, .049 * h, .046 * h)], r=.016)
    stripe = lambda p: np.where(p[..., 0] > (hip + (K - hip) * .5)[0] + .0, np.abs(p[..., 2] - .012 * 1 - (p[..., 1] - K[1]) * -.03) - .016, 1.)
    put('LeftUpLeg', 'white', thigh.seam(lambda p: (p - hip) @ tu - np.linalg.norm(K - hip) * .74), L); put('LeftUpLeg', 'shell', Sdf(lambda p: smax(thigh.f(p) - .0028, stripe(p), .003), thigh.lo, thigh.hi).both(half(hip + tu * .27, tu), .004).both(half(hip + tu * .09, -tu), .004), L)
    put('LeftUpLeg', 'core', rod(hip, K, .04 * h), L); put('LeftLeg', 'core', ball(K, .047 * h), L)
    put('LeftLeg', 'shell', loft(K + [0, .048, .012], K + [0, -.052, .012], [(0, .028 * h, .042, .01), (.5, .04 * h, .05, .01), (1, .029 * h, .043, .01)], r=.012), L)
    su = nz(T - K); sl = np.linalg.norm(T - K); shin = loft(K, T, [(.12, .044 * h, .044 * h, .05 * h), (.3, .056 * h, .048 * h, .069 * h), (.55, .048 * h, .043 * h, .058 * h), (.8, .036 * h, .035 * h, .04 * h), (.93, .034 * h, .034 * h, .036 * h)], r=.012)
    cut_ = lambda p: (p - K) @ su - sl * .76
    put('LeftLeg', 'white', shin.both(Sdf(lambda p: cut_(p) + .001, [-9] * 3, [9] * 3), .003).seam(lambda p: np.where(p[..., 2] < K[2], p[..., 0] - (K[0] + (p[..., 1] - K[1]) * (T[0] - K[0]) / (T[1] - K[1])), 1.)), L)
    put('LeftLeg', 'shell', shin.grow(.0035).both(Sdf(lambda p: -cut_(p) + .006, [-9] * 3, [9] * 3), .003), L); put('LeftLeg', 'glow', disc(K + su * sl * .764, su, .0405 * h, .0025, .002), L, .003); put('LeftLeg', 'core', rod(K, T, .027 * h), L)
    # ---- foot: a trainer in two parts
    toe = J('Toe'); d = nz([(toe - T)[0], 0, (toe - T)[2]]); sx = np.array([d[2], 0, -d[0]]); heel = np.array([T[0], 0, T[2]]) - d * .062; front = np.array([toe[0], 0, toe[2]]) + d * .098 * (1 if not she else .92)
    ln = np.linalg.norm(front - heel); cx = (toe[2] - T[2]) / d[2] + .062
    foot = loft(heel, front, [(0, .034, .062, .06), (.12, .04, .088, .06), (.3, .043, .092, .06), (.52, .046, .066, .06), (.78, .05, .046, .06), (1, .037, .031, .06)], front=(0, 1, 0), power=2.4, r=.02).both(half((0, .001, 0), (0, -1, 0)), .006)
    sole = Sdf(lambda p: p[..., 1] - .021, [-9] * 3, [9] * 3); over = Sdf(lambda p: -p[..., 1] + .0215, [-9] * 3, [9] * 3)
    ball_at = np.array([toe[0], 0, toe[2]]); fwd = half(ball_at + d * .002, d); aft = half(ball_at - d * .001, -d)
    ankle = ball(T + [0, .012, 0], .044)
    for bone, part in (('LeftFoot', fwd), ('LeftToe', aft)):
        put(bone, 'white', foot.both(over).both(part, .003).cut(ankle, .004) if bone == 'LeftFoot' else foot.both(over).both(part, .003), L); put(bone, 'shell', foot.grow(.004).both(half((0, .0005, 0), (0, -1, 0)), .003).both(sole).both(part, .003), L)
    put('LeftFoot', 'core', ball(T + [0, .006, 0], .036), L)
    # neck
    put('Neck', 'core', rod(J('Neck') - [0, .06, 0], J('Neck') - [0, .032, 0], .075 * k, .0715 * k).both(half(J('Neck') + [0, .008, 0], (0, 1, 0)), .02), C, .005)  # flat on top, so that the neck of the painted head comes out of it in a clean ring
    return out

MATS = ('shell', 'white', 'core', 'glow'); made = {}
def mesh(sdf, step, name):
    lo, hi = sdf.lo - 2 * step, sdf.hi + 2 * step; N = np.ceil((hi - lo) / step).astype(int) + 1; ax = [lo[i] + np.arange(N[i]) * step for i in range(3)]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1); v = sdf.f(P)
    if v.min() >= 0: return None
    p, f, _, _ = marching_cubes(v, 0, spacing=(step,) * 3, allow_degenerate=True); p = p + lo; e = step * .4
    q, f = fast_simplification.simplify(p.astype('f4'), f.astype('i4'), target_count=max(120 if 'Hand' in name and name != 'LeftHand' else 340, int(len(f) * KEEP)), agg=4); p = q.astype(float)
    # back onto the exact surface
    grad = lambda p: (lambda G: G / np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-9))(np.stack([sdf.f(p + e * np.eye(3)[i]) - sdf.f(p - e * np.eye(3)[i]) for i in range(3)], -1))
    snap = lambda p: p - np.clip(sdf.f(p), -.001, .001)[:, None] * grad(p); p = snap(p)
    # a triangle folded over its neighbour would be a pinhole: spread its corners
    E_ = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]], f[:, [1, 0]], f[:, [2, 1]], f[:, [0, 2]]])
    for _ in range(12):
        c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); g = grad(p); out = np.sign((c * g[f[:, 0]]).sum(1).sum())
        bad = np.unique(f[((c * (g[f[:, 0]] + g[f[:, 1]] + g[f[:, 2]])).sum(1) * out <= 0)])
        if not len(bad): break
        mean = np.zeros_like(p); np.add.at(mean, E_[:, 0], p[E_[:, 1]]); mean /= np.maximum(np.bincount(E_[:, 0], minlength=len(p)), 1)[:, None]
        m = mean.copy(); q = p.copy(); q[bad] = .4 * p[bad] + .6 * m[bad]; p = np.where(np.isin(np.arange(len(p)), bad)[:, None], snap(q), p)
    G = np.stack([sdf.f(p + e * np.eye(3)[i]) - sdf.f(p - e * np.eye(3)[i]) for i in range(3)], -1); G /= np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-9)
    # triangles must look outwards
    c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); f = f[:, ::-1] if (c * G[f[:, 0]]).sum() < 0 else f
    return p, G, f
for sex in ('him', 'her'):
    acc = {m: ([], [], [], [], []) for m in MATS}; count = dict.fromkeys(MATS, 0)
    for bone, mat, sdf, side, step, to in design(sex):
        r = mesh(sdf, step, bone)
        if r is None: print('empty', bone, mat); continue
        p, G, f = r
        if not side: assert bone in BONES
        for s in ((1, -1) if side else (1,)):
            b = bone.replace('Left', 'Right') if s < 0 else bone; q = p * [s, 1, 1]; g = G * [s, 1, 1]; ff = f if s > 0 else f[:, ::-1]
            a = acc[mat]; a[0].append(q); a[1].append(g); a[2].append(ff + count[mat]); b2 = to[0].replace('Left', 'Right') if to and s < 0 else to[0] if to else b
            a[3].append(np.tile([BONES.index(b), BONES.index(b2)], (len(q), 1))); a[4].append(np.clip((p - to[1]) @ (to[2] - to[1]) / ((to[2] - to[1]) @ (to[2] - to[1])) * 12 - 11, 0, 1) if to else np.zeros(len(q))); count[mat] += len(q)
    assert max(count.values()) < 65536; made[sex] = {m: [np.concatenate(x) for x in a] for m, a in acc.items()}; print(sex, count, 'triangles', sum(len(a[2]) for a in made[sex].values()))
blob = b''
def put(a):
    global blob
    blob += b'\0' * (-len(blob) % 4); o = len(blob); blob += a.tobytes(); return [o, a.size]
head = {sex: {m: {'pos': put(np.round(a[0] * 16000).astype('<i2')), 'nor': put(np.round(a[1] * 127).astype('i1')), 'bone': put(a[3].astype('u1')), 'part': put(np.round(a[4] * 255).astype('u1')), 'index': put(a[2].astype('<u2').ravel())} for m, a in made[sex].items()} for sex in made}
head = {'bones': BONES, 'parents': H['parents'], 'at': H['at'], 'tips': H['tips'], 'parts': head}
j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
open(OUT + '/android.bin', 'wb').write(struct.pack('<I', len(j)) + j + blob); print('android.bin', (4 + len(j) + len(blob)) // 1024, 'KB')
