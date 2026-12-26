"""The net of the film-style heads: points on a ball, dense around the eyes and the mouth, with a hole for each of the three.
Shapes and expressions are computed in the app (src/client/three/film/head.ts); this file only decides who is joined to whom.
Usage: python3 scripts/build-film-head.py   (writes src/client/three/film/net.bin)"""
import os, struct
import numpy as np
from scipy.spatial import Delaunay

# keep in step with FEATURES in head.ts: centre on the face, half width, half height, reach of the rings (sides, up, down)
O = np.array([0, -0.1, -0.05])
FEAT = [dict(c=(0.47, 0.07), z=0.95, a=0.215, b=0.2, out=(0.22, 0.3, 0.24), n=52, rings=13),
        dict(c=(-0.47, 0.07), z=0.95, a=0.215, b=0.2, out=(0.22, 0.3, 0.24), n=52, rings=13),
        dict(c=(0.0, -0.8), z=0.95, a=0.42, b=0.09, out=(0.27, 0.27, 0.5), n=72, rings=14)]
def direction(x, y, z):
    d = np.stack([x - O[0], y - O[1], np.full_like(x, z - O[2])], -1)
    return d / np.linalg.norm(d, axis=-1, keepdims=True)
flat = lambda d: d[..., :2] / (1 + d[..., 2:3])
dirs, tag, outer, inner = [], [], [], []
for f, F in enumerate(FEAT):
    th = np.arange(F['n']) / F['n'] * 2 * np.pi
    c, s = np.cos(th), np.sin(th)
    for j in range(F['rings']):
        k = (j / (F['rings'] - 1)) ** 1.35
        x = F['c'][0] + c * (F['a'] + F['out'][0] * k)
        y = F['c'][1] + s * (F['b'] + np.where(s > 0, F['out'][1], F['out'][2]) * k)
        d = direction(x, y, F['z'])
        if j == 0: inner.append(flat(d))
        if j == F['rings'] - 1: outer.append(flat(d))
        dirs += list(d); tag += [(f, i, j) for i in range(F['n'])]
def inside(p, poly, grow=1.0):
    c = poly.mean(0); q = c + (poly - c) * grow
    x, y = p[:, 0], p[:, 1]; r = np.zeros(len(p), bool)
    for a, b in zip(q, np.roll(q, -1, 0)):
        hit = (a[1] > y) != (b[1] > y)
        with np.errstate(divide='ignore', invalid='ignore'): r ^= hit & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
    return r
# the rest of the ball, evenly, a little denser in front
N = 7000
i = np.arange(N) + 0.5
z = 1 - 2 * i / N; a = np.pi * (1 + 5 ** 0.5) * i; r = np.sqrt(1 - z * z)
B = np.stack([r * np.cos(a), r * np.sin(a), z], -1)
B = B[(B[:, 2] > -0.3) | (np.arange(N) % 3 == 0)]
B = B[B[:, 2] > -0.9985]
p = flat(B)
keep = np.ones(len(p), bool)
for o in outer: keep &= ~inside(p, o, 1.06)
B = B[keep]
# the two halves mirror each other
B = B[B[:, 0] > 0.012]; mid = [np.array([0, np.sin(t), np.cos(t)]) for t in np.linspace(-np.pi * 0.985, np.pi * 0.985, 190)]
mid = np.array(mid); mid = mid[~np.any([inside(flat(mid), o, 1.05) for o in outer], 0)]
B = np.concatenate([B, B * [-1, 1, 1], mid])
dirs = np.concatenate([np.array(dirs), B]); tag += [(255, 0, 0)] * len(B)
P = flat(dirs)
T = Delaunay(P).simplices
c = P[T].mean(1)
hole = np.any([inside(c, o) for o in inner], 0)
T = T[~hole]
e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
flip = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0] < 0
T[flip] = T[flip][:, ::-1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/client/three/film/net.bin')
with open(out, 'wb') as f:
    f.write(struct.pack('<II', len(dirs), len(T)))
    f.write((dirs * 32767).round().astype('<i2').tobytes())
    f.write(np.array(tag, 'u1').tobytes()); f.write(b'\0' * (-(8 + len(dirs) * 9) % 4))
    f.write(T.astype('<u2').tobytes())
print(len(dirs), 'points', len(T), 'triangles', os.path.getsize(out) // 1024, 'KB')
