"""the painting on its shape, without clothes, light enough for a phone. bake.py ids -> bake/<id>.npz (pos, nor, rgb, w, tri)"""
import sys, json, os, numpy as np, fast_simplification as fs; from PIL import Image; from scipy import ndimage as nd; from scipy.spatial import cKDTree; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE + '/../paint')
from fit import place, PEOPLE
from faces import D
from heads import IDS
# in 1/400 of the picture: middle and half width of the face at the eyes, chin, middle and half width of the neck, where the clothes start
F = dict(luna=(170,77,310,194,34,332), coco=(197,72,290,205,30,318), ruby=(182,85,335,186,42,350), maya=(183,82,322,198,36,345), kira=(178,86,320,166,42,372),
 jade=(175,87,322,205,40,372), nova=(183,87,322,203,38,348), regina=(202,82,284,197,34,304), stella=(219,81,292,218,32,310), pixel=(181,84,318,203,32,345),
 rex=(213,88,320,205,40,352), ace=(203,92,342,206,48,362), milo=(222,88,338,214,46,358), ziggy=(210,85,340,212,40,358), kenzo=(215,90,325,205,48,366),
 gusto=(211,89,340,208,46,358), duke=(216,89,342,212,46,362), marin=(202,73,283,200,36,300), turbo=(217,92,338,222,50,360), bolt=(195,85,315,200,40,322))
LONG = ('luna', 'ruby', 'kira', 'jade', 'nova', 'pixel')
HER = {k: j < 10 for j, k in enumerate(IDS)}; S = 512; sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def normals(v, f):
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); o = np.stack([np.bincount(f.ravel(), np.repeat(n[:, k], 3), len(v)) for k in range(3)], 1); return o / (np.linalg.norm(o, axis=1, keepdims=True) + 1e-12)
def smooth(v, f, x, times):
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2).tocsr(); A = A + A.T; d = np.asarray(A.sum(1)).ravel(); d[d == 0] = 1
    for _ in range(times): x = .5 * x + .5 * (A @ x) / (d[:, None] if x.ndim > 1 else d)
    return x
def labels(i):
    """0 head, 1 neck, 2 hair low down, 3 clothes; and the picture with its colours run out past the edge"""
    n = IDS.index(i) + 1; a = np.asarray(Image.open(PEOPLE + i + '.webp').convert('RGBA').resize((S, S), Image.LANCZOS)).astype(float); fx, fw, chin, nx, nw, cut = F[i]
    yy, xx = np.mgrid[0:S, 0:S] / S * 400; g = lambda x, y: ((198 + x * 1.25) / 896 * 400, (170 + y * 1.25) / 896 * 400); e1, e2, (mx, my) = g(*D[n][0][:2]), g(*D[n][1][:2]), g(*D[n][2][:2]); ey = (e1[1] + e2[1]) / 2
    rgb, al = a[..., :3], a[..., 3] / 255; dark = np.median(rgb[(yy < ey - 60) & (al > .95) & (np.abs(xx - fx) < fw)], 0); skin = np.median(rgb[np.hypot((xx - mx) / 40, (yy - (my + ey) / 2) / 14) < 1], 0)
    chroma = lambda c: c / (c.sum(-1, keepdims=True) + 40); far = lambda c: np.linalg.norm(chroma(rgb) - chroma(c), axis=-1) * 4 + .3 * np.abs(np.log((rgb.sum(-1) + 40) / (c.sum() + 40)))
    u = np.clip(np.abs(xx - fx) / (fw * 1.02), 0, 1); jaw = my + (chin - my) * np.sqrt(1 - u ** 2.4) + 4; under = (yy > jaw) & (yy > my + 6); L = np.zeros((S, S), int); L[under] = 3; L[under & (np.abs(xx - nx) < nw + 5) & (yy < cut)] = 1
    if i in LONG: h = under & (far(dark) < far(skin)) & (far(dark) < .75); h = nd.binary_closing(nd.binary_opening(h, iterations=2), iterations=4) & under; L[h] = 2
    o = nd.distance_transform_edt(nd.distance_transform_edt(np.pad(al, ((0, 9), (0, 0)), mode='edge') > .97)[:S] < 7, return_indices=True)[1]; return L, rgb[tuple(o)], al, dark, skin
def bake(i, faces=9000):
    z = np.load(f'out/{i}.npz'); q = place(z['v'].astype(float), json.load(open(f'fit/{i}.json'))); f = z['f']; v = q * [1, -1, 1] + [0, 1, 0]   # y up, picture's bottom = 0
    k_ = IDS.index(i) + 1; g_ = lambda x, y: ((198 + x * 1.25) / 896, (170 + y * 1.25) / 896); front = sm(.0, .06, v[:, 2] - np.quantile(v[:, 2], .6))
    spots = [(g_(*D[k_][2][:2]), .115, .085)] + [(g_(*D[k_][j][:2]), .085, .095) for j in (0, 1)]
    calm = np.max([1 - sm(.7, 1.25, np.hypot((v[:, 0] - x) / a, (1 - v[:, 1] - y) / b)) for (x, y), a, b in spots], 0) * front
    v = v + (smooth(v, f, v, 260) - v) * calm[:, None]
    n = normals(v, f); n = -n if (n[:, 2] * (v[:, 2] > np.quantile(v[:, 2], .9))).sum() < 0 else n
    L, rgb, al, dark, skin = labels(i); fx, fw, chin, nx, nw, cut = np.array(F[i]) / 400
    c = np.stack([(1 - v[:, 1]) * S, v[:, 0] * S], 0) - .5; get = lambda m, o=1: nd.map_coordinates(m, c, order=o, mode='nearest')
    DI = nd.distance_transform_edt(np.pad(al, ((0, 30), (0, 0)), mode='edge') > .97)[:S]; inside = sm(1.5, 7, get(nd.distance_transform_edt(np.pad(al, ((0, 9), (0, 0)), mode='edge') > .97)[:S]))
    R = 220; px, py = (v[:, 0] * R).astype(int).clip(0, R - 1), ((1 - v[:, 1]) * R).astype(int).clip(0, R - 1); buf = np.full((R, R), -9.); np.maximum.at(buf, (py, px), v[:, 2]); buf = nd.maximum_filter(buf, 3); seen = v[:, 2] > buf[py, px] - .022
    seen = np.clip(smooth(v, f, seen.astype(float), 3) * 1.6 - .6, 0, 1); w = seen * sm(.22, .55, n[:, 2]) * inside
    # the face itself is always the painting, down to the last fold
    ex_, ey_ = (spots[1][0][0] + spots[2][0][0]) / 2, (spots[1][0][1] + spots[2][0][1]) / 2; mx_, my_ = spots[0][0]; inface = np.hypot((v[:, 0] - (fx * .6 + (ex_ + mx_) / 2 * .4)) / (fw * .84), (1 - v[:, 1] - (ey_ + chin) / 2 - .01) / ((chin - ey_) * .74)); depth = v[:, 2] - buf[py, px]
    w = np.maximum(w, (1 - sm(.85, 1.05, inface)) * (depth > -.09) * (v[:, 2] > np.median(v[:, 2])))
    lab = np.full(len(v), -1); sure = w > .5; lab[sure] = get(L, 0)[sure].astype(int); t = cKDTree(v[sure]); _, nn = t.query(v[~sure], k=9); vote = lab[sure][nn]; lab[~sure] = np.array([(vote == k).sum(1) for k in range(4)]).argmax(0)
    Y = 1 - v[:, 1]; zc0 = np.median(v[:, 2])
    if i in LONG: lab[(w < .5) & (lab == 3) & (Y < .9)] = 2
    gone = (lab == 3) | ((Y > cut - .01) & (lab != 2)); C0_ = np.stack([get(rgb[..., k]) for k in range(3)], 1); odd = np.linalg.norm(C0_ / (C0_.sum(1, keepdims=True) + 40) - skin / (skin.sum() + 40), axis=1) * 4 > .3; gone |= (lab == 1) & ((w > .2) | (Y > chin + .012)); gone |= (Y > chin + .022 - .095 * sm(-.01, .12, zc0 - v[:, 2])) if i not in LONG else (np.abs(v[:, 0] - nx) < nw * 1.3) & (Y > chin + .03) & (v[:, 2] > zc0 - .02); gone &= Y > (chin - .1)
    # behind, under the ears: only what lies near the neck's axis is neck
    dz = v[:, 2] - np.median(v[(lab == 1)][:, 2]) if (lab == 1).any() else v[:, 2] * 0
    rs = np.random.RandomState(1); ang = np.arctan2(v[:, 0] - nx, v[:, 2]); end = .955 - .03 * np.interp(ang, np.linspace(-np.pi, np.pi, 40), rs.rand(40)); gone |= Y > end
    gone = smooth(v, f, gone.astype(float), 14) > .5
    # colours of what the picture does not show: those of the nearest places it does show
    C = np.stack([get(rgb[..., k]) for k in range(3)], 1); FD = lambda c: np.linalg.norm(C / (C.sum(1, keepdims=True) + 40) - c / (c.sum() + 40), axis=1) * 4; rs = np.random.RandomState(2)
    def spread(m, wide, k=48):
        q = np.where(m)[0]; q = rs.permutation(q)[:5000]; dd, nn = cKDTree(v[q]).query(v, k=min(k, len(q))); ww = np.exp(-(dd / (dd[:, :1] + wide)) ** 2 * .7); return (C[q][nn] * ww[..., None]).sum(1) / ww.sum(1, keepdims=True)
    src = (w > .7) & ~gone; soft = spread(src & ((FD(dark) < .3) | ((FD(skin) < .3) & (C.sum(1) < skin.sum() * 1.12))), .05)
    zc = np.median(v[~gone][:, 2])
    if i != 'bolt':
        # the back of the head is hair, and what hangs beside the neck too
        hs = spread(src & (lab != 1) & (FD(dark) < .3) & (np.abs(np.log((C.sum(1) + 40) / (dark.sum() + 40))) < .6) & ((Y < ey_ - .06) | (i in LONG)), .07); hs = .5 * hs + .5 * dark
        nape = chin + (.02 if i in LONG else -.075); behind = np.maximum(sm(-.02, .05, zc - v[:, 2]), sm(-.09, -.02, zc - v[:, 2]) * (1 - sm(-.05, .0, Y - ey_))) * (1 - sm(0, .02, Y - nape) * (i not in LONG))
        if i in LONG: behind = np.maximum(behind, (lab == 2) | ((np.linalg.norm(soft - dark, axis=1) < np.linalg.norm(soft - skin, axis=1)) & (inface > 1.15)))
        behind = smooth(v, f, behind.astype(float), 8); soft = soft * (1 - behind[:, None]) + hs * behind[:, None]
    lamp = np.array([.35, .62, .7]); lum = n @ lamp; fine = lum - smooth(v, f, lum, 25); isskin = 1 - np.clip(np.linalg.norm(soft - skin, axis=1) / (np.linalg.norm(soft - skin, axis=1) + np.linalg.norm(soft - dark, axis=1) + 1), 0, 1); shade = np.clip(1.0 + .16 * n[:, 1] + (1.1 - .8 * isskin) * fine - .08 * isskin, .6, 1.35)
    V = soft * shade[:, None]; deep = np.where((inface < 1.35) & (v[:, 2] > zc) & (Y < ey_), -.15, -.045); rim = sm(1.08, 1.25, C.sum(1) / (soft.sum(1) + 1)) * (1 - sm(.55, .8, n[:, 2])) * (1 - sm(14, 24, get(DI))) * ((i not in LONG) & (Y > ey_ - .1)); rim = np.clip(smooth(v, f, rim, 4) * 1.6, 0, 1); w = w * (1 - rim); near_ = ((1 - rim) * sm(deep, deep / 2, depth) * sm(.1, .35, n[:, 2]) * inside)[:, None]; V = np.clip(V * (1 - near_) + C * near_, 0, 255)
    # lighter: only what stays
    keep = ~gone; g = f[keep[f].all(1)]; k, cc = connected_components(coo_matrix((np.ones(len(g) * 2), (np.r_[g[:, 0], g[:, 1]], np.r_[g[:, 1], g[:, 2]])), (len(v),) * 2)); big = np.bincount(cc[g[:, 0]], minlength=k); g = g[big[cc[g[:, 0]]] > 2500]
    used = np.unique(g); m = np.full(len(v), -1); m[used] = np.arange(len(used)); sv = smooth(v, f, v, 2)[used]; pv, pf = fs.simplify(sv.astype('f4'), m[g].astype('i4'), target_count=faces, agg=4); _, near = cKDTree(v[used]).query(pv); near = used[near]
    nk = v[(lab == 1) & ~gone]; cz = float(np.clip((nk[:, 2].min() + nk[:, 2].max()) / 2, zc - .08, zc + .02))
    K, M = 28, 7; th = np.linspace(0, 2 * np.pi, K, endpoint=False); ys = np.linspace(1 - chin + .1, 1 - cut - .09, M); tilt = (nx - (fx + nx) / 2) * .5
    rr = .078 if HER[i] else .092; R_ = np.interp(ys, [1 - cut - .09, 1 - cut + .03, 1 - chin + .1], [rr, rr * .97, max(rr, nw * .8)]); tp = np.stack([(nx - tilt * np.clip((ys - 1 + cut) / .15, 0, 1))[:, None] + R_[:, None] * np.sin(th), np.repeat(ys[:, None], K, 1), cz + R_[:, None] * .96 * np.cos(th)], -1).reshape(-1, 3)
    tn = np.tile(np.stack([np.sin(th), th * 0, np.cos(th)], 1), (M, 1)); dim = np.interp(tp[:, 1], [1 - cut - .02, 1 - chin + .02], [.93, .66]) * (.9 + .13 * tn[:, 2] - .06 * tn[:, 0]); tc = skin * dim[:, None]
    a0 = (np.arange(M - 1)[:, None] * K + np.arange(K)).ravel(); a1 = (np.arange(M - 1)[:, None] * K + (np.arange(K) + 1) % K).ravel(); tt = np.r_[np.c_[a0, a0 + K, a1], np.c_[a1, a0 + K, a1 + K]]
    q0 = pv; N0, C0, W0 = n[near], V[near], w[near]
    os.makedirs('bake', exist_ok=True); np.savez(f'bake/{i}.npz', pos=np.r_[pv, tp], nor=np.r_[N0, tn], rgb=np.r_[C0, tc].clip(0, 255), w=np.r_[W0, np.zeros(len(tp))], tri=np.r_[wind(pv, N0, pf), wind(tp, tn, tt) + len(pv)]); meta = dict(neck=[float(nx), float(1 - cut), cz], wide=float(nw)); json.dump(meta, open(f'bake/{i}.json', 'w')); save(i); print(i, len(pv), len(pf), 'z', pv[:, 2].min().round(3), pv[:, 2].max().round(3), flush=True)
def wind(p, n, t):
    a = p[t]; return t if (np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]) * n[t].mean(1)).sum() > 0 else t[:, ::-1]
def save(i):
    b = np.load(f'bake/{i}.npz'); p, t = b['pos'], b['tri']
    d = HERE + '/../../src/client/three/body/heads/'; os.makedirs(d, exist_ok=True)
    open(d + i + '.bin', 'wb').write(np.array([len(p), len(t)], '<u4').tobytes() + np.round(p * 20000).clip(-32767, 32767).astype('<i2').tobytes() + np.round(b['nor'] * 127).astype('i1').tobytes() + np.dstack([b['rgb'][None], b['w'][None, :, None] * 255]).round().clip(0, 255).astype('u1').tobytes() + t.astype('<u2').tobytes())
def draw(i, yaws, s=300):
    b = np.load(f'bake/{i}.npz'); pic = labels(i)[1]; p, t, w = b['pos'], b['tri'], b['w']; mid = np.array([F[i][3] / 400, .5, 0.]); out = []
    r = np.random.RandomState(0).dirichlet((1, 1, 1), 60); P = np.einsum('kj,tjc->tkc', r, p[t]).reshape(-1, 3); W = np.einsum('kj,tj->tk', r, w[t]).ravel()[:, None]; V = np.einsum('kj,tjc->tkc', r, b['rgb'][t]).reshape(-1, 3)
    c = np.stack([(1 - P[:, 1]) * S, P[:, 0] * S]) - .5; col = np.stack([nd.map_coordinates(pic[..., k], c, order=1, mode='nearest') for k in range(3)], 1) * W + V * (1 - W)
    for y in yaws: q = P - mid; x = q[:, 0] * np.cos(y) + q[:, 2] * np.sin(y); d = -q[:, 0] * np.sin(y) + q[:, 2] * np.cos(y); o = np.argsort(d); im = np.full((s, s, 3), (78, 118, 100.)); im[((.5 - q[:, 1]) * s).astype(int).clip(0, s - 1)[o], ((x + .5) * s).astype(int).clip(0, s - 1)[o]] = col[o]; out.append(im)
    return np.hstack(out)
if __name__ == '__main__':
    from multiprocessing import Pool
    ids = sys.argv[1:] or IDS; Pool(3).map(bake, ids); f = HERE + '/../../src/client/three/body/heads.json'; J = json.load(open(f))
    for i in ids: m = json.load(open(f'bake/{i}.json')); J[i]['neck'] = [round(x, 4) for x in m['neck']]
    json.dump(J, open(f, 'w'), indent=0); Image.fromarray(np.vstack([draw(i, (0, -.5, .5, 1.0, 1.57, 3.14)) for i in ids]).astype('uint8')).save('c.png')
