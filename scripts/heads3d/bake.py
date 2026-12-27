"""the painting on its shape, without clothes, light enough for a phone. bake.py ids -> bake/<id>.npz (pos, nor, rgb, w, tri)"""
import sys, json, os, numpy as np, fast_simplification as fs; from PIL import Image; from scipy import ndimage as nd; from scipy.spatial import cKDTree; from scipy.sparse import coo_matrix, diags; from scipy.sparse.linalg import cg; from skimage.measure import marching_cubes; from scipy.sparse.csgraph import connected_components
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE + '/../paint')
from fit import place, PEOPLE
from faces import D
from heads import IDS
# in 1/400 of the picture: middle and half width of the face at the eyes, chin, middle and half width of the neck, where the clothes start
F = dict(luna=(170,77,310,194,34,332), coco=(197,72,290,205,30,318), ruby=(182,85,335,186,42,350), maya=(183,82,322,198,36,345), kira=(170,84,320,206,36,372),
 jade=(175,87,322,205,40,372), nova=(183,87,322,203,38,348), regina=(202,82,284,197,34,304), stella=(219,81,292,218,32,310), pixel=(181,84,318,203,32,345),
 rex=(213,88,320,205,40,352), ace=(203,92,342,206,48,362), milo=(222,88,338,214,46,358), ziggy=(210,85,340,212,40,358), kenzo=(215,90,325,205,48,366),
 gusto=(211,89,340,208,46,358), duke=(216,89,342,212,46,362), marin=(202,73,283,200,36,300), turbo=(217,92,338,222,50,360), bolt=(195,85,315,200,40,322))
LONG = ('luna', 'ruby', 'kira', 'jade', 'nova', 'pixel')
RING = dict(maya=(222, 168, 62))   # gold rings
FRAME = dict(rex=(40, 34, 38), ace=(38, 32, 36), milo=(44, 38, 40))   # glasses, where the picture does not show them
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
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
H = .0034; LO = np.array([-.02, -.12, -.46]); N = np.array([306, 330, 280])   # the box in which the solid is cut
def solid(v, f, n):
    """distance to the skin, negative inside, on the grid"""
    r = np.random.RandomState(0); pts = [v]; big = f[np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-6]
    for b in r.dirichlet((1, 1, 1), 5): pts.append(np.einsum('j,tjc->tc', b, v[big]))
    g = np.round((np.vstack(pts) - LO) / H).astype(int); g = g[((g >= 0) & (g < N)).all(1)]; wall = np.zeros(N, bool); wall[tuple(g.T)] = True
    j0 = int((np.quantile(v[:, 1], .001) + .03 - LO[1]) / H); inside = np.zeros(N, bool)
    for g in (1, 2, 4, 7):   # the bust is open underneath, and may have small holes
        fat = nd.binary_dilation(wall[:, j0:], iterations=g); lab, _ = nd.label(~fat); hole = ~fat & (lab != lab[0, -1, 0])
        if hole.mean() > .01: inside[:, j0:] = nd.binary_dilation(hole, iterations=g + 1, mask=~wall[:, j0:]); break
    print('full', g, inside.mean().round(3), 'bottom', j0, flush=True)
    D = np.where(inside, -nd.distance_transform_edt(inside | wall), nd.distance_transform_edt(~(inside | wall))) * H
    band = np.argwhere(np.abs(D) < 2.6 * H); p = band * H + LO; d, k = cKDTree(v).query(p, k=4, workers=-1); u = p[:, None] - v[k]; ww = 1 / (d + H * .3) ** 2; D[tuple(band.T)] = ((u * n[k]).sum(-1) * ww).sum(1) / ww.sum(1)
    return D
def kept(i, make):
    """the slow part is kept until the shape or its fit changes"""
    p = f'bake/{i}.solid.npy'; os.makedirs('bake', exist_ok=True)
    if not os.path.exists(p) or os.path.getmtime(p) < max(os.path.getmtime(f'out/{i}.npz'), os.path.getmtime(f'fit/{i}.json')): np.save(p, make().astype('f4'))
    return np.load(p)
def bake(i, faces=11000):
    z = np.load(f'out/{i}.npz'); q = place(z['v'].astype(float), json.load(open(f'fit/{i}.json'))); f = z['f']; v = q * [1, -1, 1] + [0, 1, 0]   # y up, picture's bottom = 0
    k_ = IDS.index(i) + 1; g_ = lambda x, y: ((198 + x * 1.25) / 896, (170 + y * 1.25) / 896); front = sm(.0, .06, v[:, 2] - np.quantile(v[:, 2], .6))
    spots = [(g_(*D[k_][2][:2]), .115, .085)] + [(g_(*D[k_][j][:2]), .085, .095) for j in (0, 1)]
    calm = np.max([1 - sm(.7, 1.25, np.hypot((v[:, 0] - x) / a, (1 - v[:, 1] - y) / b)) for (x, y), a, b in spots], 0) * front
    v = v + (smooth(v, f, v, 260) - v) * calm[:, None]; fx, fw, chin, nx, nw, cut = np.array(F[i]) / 400; calm = (1 - sm(.75, 1.05, np.hypot((v[:, 0] - fx) / fw, (1 - v[:, 1] - (spots[1][0][1] + chin) / 2 + .03) / ((chin - spots[1][0][1]) * .85)))) * front; v = v + (smooth(v, f, v, 40) - v) * calm[:, None]
    n = normals(v, f); n = -n if (n[:, 2] * (v[:, 2] > np.quantile(v[:, 2], .9))).sum() < 0 else n
    _, rgb, al, dark, skin = labels(i); long = i in LONG
    my0 = spots[0][0][1]; U = lambda x: np.abs(x - fx) / (fw * 1.02); up = lambda x, k: np.where(U(x) > 1.04, .06, (chin - my0) * k * (1 - np.sqrt(1 - np.clip(U(x), 0, .97) ** 2.4)))   # how much higher the jaw is beside the chin
    # ---- the solid: head without clothes, a clean neck grown out of it, all one skin
    Dh = kept(i, lambda: solid(v, f, n)); X, Y, Z = [LO[k] + np.arange(N[k]) * H for k in range(3)]; Yd = 1 - Y; row = lambda y: int(round((1 - y - LO[1]) / H)); col = int(round((nx - LO[0]) / H))
    rows = [Z[Dh[col - 3:col + 4, row(y)].min(0) < 0] for y in np.linspace(chin + .015, max(cut - .004, chin + .03), 8)]; zs = min((z for z in rows if len(z)), key=lambda z: z.max()); zf = zs.max(); R0 = .092 if HER[i] else .108; R1 = np.clip(nw, R0 * .92, R0 * 1.03)
    cz = zf - R1 - .012; back = min(zs.min(), cz - R1) if not long else cz - R1
    XX, ZZ = np.meshgrid(X, Z, indexing='ij'); rise = 1 - sm(cz - R1 * 1.2, cz + R1 * .5, ZZ); slope = 1 - sm(cz + R1 * .8, cz + R1 + .15, ZZ); lim = chin + .006 - .055 * slope - (.04 * rise if not long else 0) - up(XX, 1.15)   # under the jaw, up to the nape
    G = np.empty_like(Dh)
    for j, y in enumerate(Yd): G[:, j] = y - lim
    body = -smin(-Dh, -G * .8, .012)
    if long:   # the hair hangs on beside the neck, straight down from where the clothes would begin
        yh = min(cut - .012, chin + .045); end = .945; hair = Dh.copy(); base = Dh[:, row(yh) - 1:row(yh) + 2].mean(1); ax = np.hypot(XX - nx, (ZZ - cz)) - R1 * 1.12; ax = np.where((ZZ > cz) & (np.abs(XX - nx) < R1 * 1.9), np.minimum(ax, 0) - .02, ax)
        for j, y in enumerate(Yd):
            if y > yh: hair[:, j] = base + .22 * (y - yh) + .9 * np.clip(y - yh - .02, 0, 1) ** 1.6
            hair[:, j] = -smin(-hair[:, j], -np.full_like(ax, y - end), .025); hair[:, j] = -smin(-hair[:, j], ax, .012)
        body = np.minimum(body, np.where(Yd[None, :, None] > chin - .17, hair, 9))
    B = np.array([nx, 1 - cut - .02, cz - .012]); T = np.array([nx, 1 - chin + .075, cz - .004]); ab = T - B; P = np.stack(np.meshgrid(X, Y, Z, indexing='ij'), -1); h = np.clip(((P - B) @ ab) / (ab @ ab), 0, 1); Dn = np.linalg.norm(P - B - h[..., None] * ab, axis=-1) - (R0 + (R1 * .96 - R0) * h); del P
    Dn = np.maximum(Dn, LO[1] - 1); D_ = smin(body, Dn, .03); share = np.clip(.5 + .5 * (body - Dn) / .03, 0, 1) * sm(chin - .03, chin + .012, Yd)[None, :, None]   # 1 = neck
    D_[:, 0] = np.maximum(D_[:, 0], H); D_[:, -1] = np.maximum(D_[:, -1], H); p, t, _, _ = marching_cubes(D_, 0, spacing=(H,) * 3); idx = p / H; v = p + LO; f = t.astype(np.int64); on = nd.map_coordinates(share, idx.T, order=1)
    k, cc = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (len(v),) * 2)); big = np.bincount(cc); keep = big[cc] > 1200; m = np.full(len(v), -1); m[keep] = np.arange(keep.sum()); f = m[f[keep[f].all(1)]]; v, on = v[keep], on[keep]
    v = smooth(v, f, v, 2); n = normals(v, f); n = -n if (n[:, 2] * (v[:, 2] > np.quantile(v[:, 2], .9))).sum() < 0 else n; on = smooth(v, f, on, 6)
    thin = nd.map_coordinates((nd.distance_transform_edt(nd.distance_transform_edt(D_ < 0) * H < .016) * H > .027).astype(float), ((v - LO) / H).T, order=1) > .3 if i in RING or i in FRAME else None
    # ---- what the picture shows of it
    Y = 1 - v[:, 1]; Yj = Y + np.where(U(v[:, 0]) > 1.04, -.1, up(v[:, 0], 1.1)); low = Y > yh if long else np.zeros(len(v), bool); Ys = np.where(low, yh - (Y - yh) * .8, Y) if long else Y; c = np.stack([Ys * S, v[:, 0] * S], 0) - .5; get = lambda m, o=1: nd.map_coordinates(m, c, order=o, mode='nearest')
    E = get(nd.distance_transform_edt(np.pad(al, ((0, 30), (0, 0)), mode='edge') > .97)[:S]); inside = sm(2, 8, E); C = np.stack([get(rgb[..., k]) for k in range(3)], 1)
    R = 240; px, py = (v[:, 0] * R).astype(int).clip(0, R - 1), ((1 - v[:, 1]) * R).astype(int).clip(0, R - 1); buf = np.full((R, R), -9.); np.maximum.at(buf, (py, px), v[:, 2]); buf = nd.maximum_filter(buf, 3); depth = v[:, 2] - buf[py, px]
    seen = np.clip(smooth(v, f, (depth > -.022).astype(float), 3) * 1.6 - .6, 0, 1); w = seen * sm(.38, .7, n[:, 2]) * inside
    ex_, ey_ = (spots[1][0][0] + spots[2][0][0]) / 2, (spots[1][0][1] + spots[2][0][1]) / 2; mx_, my_ = spots[0][0]; zc = np.median(v[on < .1][:, 2])
    inface = np.hypot((v[:, 0] - (fx * .6 + (ex_ + mx_) / 2 * .4)) / (fw * .84), (Y - (ey_ + chin) / 2 - .01) / ((chin - ey_) * .74)) / (1.22 if i == 'kira' else 1); w = np.maximum(w, (1 - sm(.7, .92, inface)) * (depth > (-.2 if i == 'kira' else -.13)) * (v[:, 2] > zc - (.08 if i == 'kira' else 0))); w *= (1 - sm(.05, .4, on)) * ~low
    w *= 1 - sm(chin + .002, chin + .016, Yj) * (np.abs(v[:, 0] - nx) < R1 * 1.5) if long else 1 - sm(chin + .002, chin + .016, Yj)
    # ---- skin or hair, and the colours of what it does not show: skin and hair each flow on over the surface from where they are seen
    FD = lambda c: np.linalg.norm(C / (C.sum(1, keepdims=True) + 40) - c / (c.sum() + 40), axis=1) * 4 + .25 * np.abs(np.log((C.sum(1) + 40) / (c.sum() + 40)))
    lit = C.sum(1) / skin.sum(); sure = (w > .6) & (on < .05); pf_ = lambda c: np.linalg.norm(rgb / (rgb.sum(-1, keepdims=True) + 40) - c / (c.sum() + 40), axis=-1) * 4 + .25 * np.abs(np.log((rgb.sum(-1) + 40) / (c.sum() + 40)))
    im = (pf_(dark) >= pf_(skin)) & (al > .95); im = nd.binary_opening(im, iterations=3); lb, k = nd.label(im); im = (np.bincount(lb.ravel())[lb] > 260) & im; ish = get(im * 1.) < .5; ish |= long & (U(v[:, 0]) > 1.12)
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2).tocsr(); A = ((A + A.T) > 0).astype(float); lap = diags(np.asarray(A.sum(1)).ravel()) - A
    def flow(src, val, rest, hold=3e-4):
        M = lap + diags(src * 1. + hold); return np.stack([cg(M, src * val[:, k] + hold * rest[k], x0=np.full(len(v), float(rest[k])), rtol=1e-4, maxiter=500, M=diags(1 / M.diagonal()))[0] for k in range(val.shape[1])], 1)
    Sk = flow(sure & ~ish & (FD(skin) < .32) & (lit > .84) & (lit < 1.03) & (inface > .7), C, skin); hs = sure & ish & ((Y < ey_ - .04) | long) & (np.abs(np.log((C.sum(1) + 40) / (dark.sum() + 40))) < .55); glare = (not long) * np.maximum(sm(1.04, 1.22, C.sum(1) / (Sk.sum(1) + 1)), sm(1.12, 1.4, C[:, 2] / (Sk[:, 2] + 1))) * sm(.62, .8, inface) * np.maximum(sm(ey_ + .05, ey_ + .08, Y), sm(.78, .88, U(v[:, 0])) * sm(ey_ - .1, ey_ - .06, Y)) * sm(.55, .8, np.hypot((v[:, 0] - mx_) / .15, (Y - my_) / .09)) * (~ish); w = w * (1 - smooth(v, f, glare, 5)); eyes = np.max([1 - sm(.9, 1.3, np.hypot((v[:, 0] - x) / .1, (Y - y + .015) / .08)) for (x, y), _, _ in spots[1:]], 0) * (depth > -.05) * (v[:, 2] > zc) * (1 - sm(.8, .95, U(v[:, 0]))); odd = (inface > .72) & (eyes < .1) & ((Y > ey_ + .07) | (U(v[:, 0]) > .86) | ((U(v[:, 0]) > .68) & (Y < ey_ - .06) & (i not in ('marin', 'regina')))) & (U(v[:, 0]) < 1.02) & (((FD(skin) > .42) & (FD(dark) > .42)) | ((Y < ey_ - .03) & (not long) & (i not in ('marin', 'regina')) & (FD(skin) > .2) & (C.sum(1) > dark.sum() * 1.55 + 40) & (C.sum(1) < skin.sum() * .95))) & (np.hypot((v[:, 0] - mx_) / .13, (Y - my_) / .07) > 1); w = w * (1 - np.clip(2 * smooth(v, f, odd * 1., 3), 0, 1)); brow = get(nd.gaussian_filter(im * 1., 2)); brow = sm(.5, .8, brow) * (1 - sm(.82, .95, U(v[:, 0]))) * (depth > -.07) * (v[:, 2] > zc) * (Y < ey_ + .04); w = np.maximum(w, np.maximum(eyes, brow)); Hr = .6 * flow(hs, C, dark) + .4 * dark if hs.sum() > 50 else np.tile(dark, (len(v), 1))
    if i == 'bolt': hair = np.zeros(len(v))
    else:
        nape = chin + (.2 if long else -.075); zz = zc - v[:, 2]; rear = np.maximum(sm(-.03, .02, zz), sm(-.10, -.05, zz) * (1 - sm(ey_ - .05, ey_, Y))) * (1 - sm(nape - .01, nape + .01, Y)); top = 1 - sm(ey_ - .12, ey_ - .09, Y)
        known = sure | ((E > 5) & (depth > -.022) & (n[:, 2] > .12) & (on < .05)); _, kn = cKDTree(v[known]).query(v, k=25, workers=-1); guess = np.maximum(np.maximum(rear, top), sm(.4, .6, ish[known][kn].mean(1))); hair = np.where(known, ish * 1., guess); ear = (np.abs(v[:, 0] - fx) > fw * .86) & (Y > ey_ - .07) & (Y < my_) & ~ish & (E > 3) & (depth > -.10); hair[ear & (not long)] = 0
        if long: hair = np.where(low | ((np.abs(v[:, 0] - nx) > R1 * 1.25) & (Y > chin - .05) & ((U(v[:, 0]) > 1.04) | (Yj > chin - .005))) | ((v[:, 2] < cz - .02) & (on < .5)), 1., hair)
        else: hair = hair * np.where((Y > nape) & ~sure, 1 - sm(chin - .03, chin - .01, Yj), 1)
        # one clean line between the two: only what is seen well decides, the rest follows; no islands
        well = np.where(known & (n[:, 2] > .4) & (w > .5), .3, .004) if not long else np.where(known, .3, .02); M = lap + diags(well); hair = cg(M, well * hair, x0=hair, rtol=1e-4, maxiter=400, M=diags(1 / M.diagonal()))[0] > .5
        for kind, least in ((True, 5000), (False, 2500)):
            z_ = np.where(hair == kind)[0]; k, cc = connected_components(A[z_][:, z_]); size = np.bincount(cc); hair[z_[size[cc] < least]] = not kind
        hair = smooth(v, f, hair * 1., 6); hair = sm(.3, .7, hair) * (1 - sm(.3, .7, on)) * (1 if long else (1 - sm(chin - .015, chin, Yj) * (Y > nape)) * (1 - sm(nape - .005, nape + .01, Y) * (np.hypot(v[:, 0] - nx, v[:, 2] - cz) < R1 * (1.8 if i == 'stella' else 1.2)) * ((Yj > chin - .03) | (v[:, 2] < cz + .02))))
        if i == 'stella': hair = hair * (1 - smooth(v, f, ((v[:, 0] < fx - fw * .95) & (Y > ey_ - .045) & (Y < my_) & (v[:, 2] > zc - .12)) * 1., 3))
    if i == 'ruby':   # the side of the cheek, seen only when the head turns, is skin and not the lock of hair painted in front of it
        g_ = np.clip(1.5 * smooth(v, f, ((Yj < chin - .012) & (U(v[:, 0]) < .86) & (Y > ey_ + .03) & (v[:, 2] > zc - .05) & (on < .5) & (hair > .3) & (n[:, 2] < .42)) * 1., 4), 0, 1); hair = hair * (1 - g_); w = w * (1 - g_)
    lamp = np.array([-.35, .62, .7]) * [-1, 1, 1]; lum = n @ lamp; fine = lum - smooth(v, f, lum, 25); shade = np.clip(1 + .10 * n[:, 1] + (.95 * hair + .22 * (1 - hair)) * fine - .01 * (1 - hair), .6, 1.35)
    # the neck: skin in the shadow of the jaw, lighter going down
    under = np.interp(Y, [chin - .02, chin + .03, cut + .02], [.66, .74, .92]); Nk = skin * (under * (.93 + .10 * n[:, 2] - .04 * n[:, 0]))[:, None]; soft = Sk * (1 - hair)[:, None] + Hr * hair[:, None]; V = soft * shade[:, None]
    # small things the picture shows a little from the side (ears, rings, hair): softly, never the light round the edge
    near = seen * sm(.12, .4, n[:, 2]) * sm(3, 8, E) * (1 - np.where((hair > .5) | long, sm(1.1, 1.4, C.sum(1) / (soft.sum(1) + 1)), sm(1.0, 1.14, C.sum(1) / (soft.sum(1) + 1)))) * (on < .05); near = smooth(v, f, near, 3)
    near = near * (1 - np.clip(2 * smooth(v, f, odd * 1., 3), 0, 1)) * (1 - np.clip(1.4 * np.abs(smooth(v, f, ish * 1., 2) - hair), 0, 1)); near = np.where(low, .75 * hair, near * (1 - sm(chin - .004, chin + .008, Yj) * (0 if long else 1)))[:, None]; V = V * (1 - near) + C * near; t_ = sm(.12, .75, on)[:, None]; jaw = (sm(chin - .01, chin + .016, Yj) * (1 - hair) * (~low))[:, None]; side = smooth(v, f, ((not long) & (np.hypot(v[:, 0] - nx, v[:, 2] - cz) < R1 * 1.22) & (Y > chin - .065) & (v[:, 2] < cz + .62 * R1)) * 1., 5)[:, None]; t_ = np.maximum(np.maximum(t_, jaw), side); w = w * (1 - side[:, 0]); V = np.clip(V * (1 - t_) + Nk * t_, 0, 255)
    if i in FRAME: bump = ((v - smooth(v, f, v, 40)) * n).sum(1) > .0022; arm = bump & (np.abs(Y - ey_ + .012) < .032) & (U(v[:, 0]) > .72) & (v[:, 2] > zc - .03) & (i != 'rex'); g_ = smooth(v, f, (arm | (thin & (U(v[:, 0]) > .5) & (U(v[:, 0]) < (.86 if i == 'rex' else .97)) & (np.abs(Y - ey_) < .1) & (v[:, 2] > zc - .02))) * 1., 1)[:, None]; g_ = np.clip(g_ * 1.7, 0, 1); w = w * (1 - g_[:, 0]); V = V * (1 - g_) + np.array(FRAME[i]) * (.9 + .5 * lum)[:, None] * g_; V = V.clip(0, 255)
    if i in RING: thin = thin & (U(v[:, 0]) > .8) & (Y > ey_ + .02) & (Y < chin); g_ = smooth(v, f, thin * 1., 1)[:, None]; V = V * (1 - g_) + np.array(RING[i]) * (.95 + .35 * lum)[:, None] * g_; w = w * (1 - g_[:, 0]); V = V.clip(0, 255)
    # ---- light enough for a phone
    pv, pf = fs.simplify(v.astype('f4'), f.astype('i4'), target_count=faces, agg=3); _, nr = cKDTree(v).query(pv); used = nr
    os.makedirs('bake', exist_ok=True); np.savez(f'bake/{i}.npz', pos=pv, nor=n[used], rgb=V[used], w=w[used], tri=wind(pv, n[used], pf)); json.dump(dict(neck=[float(nx), float(1 - cut), float(cz - .012)], wide=float(nw)), open(f'bake/{i}.json', 'w')); save(i); print(i, len(pv), len(pf), 'R1', round(R1, 3), 'cz', round(cz, 3), flush=True)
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
