"""lays each shape on its portrait: turns and size that give the same outline. fit.py ids -> fit/<id>.json and a picture"""
import sys, json, os, numpy as np; from PIL import Image; from scipy.optimize import minimize; from scipy import ndimage as nd
PEOPLE = os.path.dirname(os.path.abspath(__file__)) + '/../../src/client/ui/people/'
def turn(r):
    (a, b, c) = r; ca, sa, cb, sb, cc, sc = np.cos(a), np.sin(a), np.cos(b), np.sin(b), np.cos(c), np.sin(c)
    return np.array([[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]]) @ np.array([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]])
def place(v, p):
    """picture place (0..1, y down) and depth, in parts of the picture's width. p: pitch, yaw, roll, size, x, y, perspective"""
    w = v @ turn(p[:3]).T; k = p[3] / (1 - p[6] * w[:, 2]); return np.stack([p[4] + w[:, 0] * k, p[5] - w[:, 1] * k, w[:, 2] * p[3]], 1)
def outline(q, s):
    m = np.zeros((s, s)); x = (q[:, 0] * s).astype(int); y = (q[:, 1] * s).astype(int); ok = (x >= 0) & (y >= 0) & (x < s) & (y < s); m[y[ok], x[ok]] = 1; return nd.binary_fill_holes(nd.binary_closing(np.pad(m, 3), iterations=2))[3:-3, 3:-3]
def fit(i):
    z = np.load(f'out/{i}.npz'); v = z['v'].astype(float); l, t, s = z['box'] / 640.; S = 128
    al = np.asarray(Image.open(PEOPLE + i + '.webp').convert('RGBA').resize((S, S), Image.LANCZOS))[..., 3] / 255. > .5; soft = nd.gaussian_filter(al.astype(float), 1.2)
    sub = v[np.random.RandomState(0).permutation(len(v))[:30000]]
    ys, xs = np.where(al); size = (ys.max() - ys.min() + 1) / S / (v[:, 1].max() - v[:, 1].min()); x0 = np.array([0, 0, 0, size, (xs.min() + xs.max() + 1) / 2 / S, (ys.min() + ys.max() + 1) / 2 / S, .15])
    u = np.array([.08, .1, .05, size * .05, .02, .02, .12])
    cost = lambda d: ((nd.gaussian_filter(outline(place(sub, x0 + d * u), S).astype(float), 1.2) - soft) ** 2).mean() + 2e-5 * (d ** 2).sum()
    best = min((minimize(cost, g, method='Nelder-Mead', options=dict(maxfev=260, initial_simplex=np.vstack([g, g + np.eye(7)]))) for g in (np.zeros(7), np.array([1.5, 0, 0, 0, 0, 0, 0]), np.array([0, 1.5, 0, 0, 0, 0, 0]))), key=lambda r: r.fun)
    p = x0 + best.x * u; m = outline(place(v, p), S); os.makedirs('fit', exist_ok=True); json.dump(list(p), open(f'fit/{i}.json', 'w')); print(i, 'cost', round(best.fun, 5), 'same', round((m & al).sum() / (m | al).sum(), 3), np.round(p, 3)); return p
def over(i, p, s=480):
    z = np.load(f'out/{i}.npz'); v, f = z['v'].astype(float), z['f']; q = place(v, p); n = np.cross(q[f][:, 1] - q[f][:, 0], q[f][:, 2] - q[f][:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    c = q[f].reshape(-1, 3); nn = np.repeat(n, 3, 0); o = np.argsort(c[:, 2]); x = (c[:, 0] * s).astype(int).clip(0, s - 1); y = (c[:, 1] * s).astype(int).clip(0, s - 1); im = np.zeros((s, s)); im[y[o], x[o]] = np.abs(nn[o] @ np.array([.4, -.5, .77]))
    a = np.asarray(Image.open(PEOPLE + i + '.webp').convert('RGBA').resize((s, s))).astype(float); b = a[..., :3] * a[..., 3:] / 255; e = np.hypot(nd.sobel(im, 0), nd.sobel(im, 1)) > 1.1; r = b.copy(); r[e] = (0, 255, 80); return np.hstack([b, r, np.dstack([im * 230] * 3)])
if __name__ == '__main__': Image.fromarray(np.vstack([over(i, fit(i)) for i in sys.argv[1:]]).astype('uint8')).save('c.png')
