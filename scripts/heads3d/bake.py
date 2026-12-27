"""the painting on its shape, without clothes, light enough for a phone. bake.py ids -> bake/<id>.npz (pos, nor, uv, tri)"""
import sys, json, os, numpy as np, fast_simplification as fs; from PIL import Image; from scipy import ndimage as nd; from scipy.spatial import cKDTree; from scipy.sparse import coo_matrix, diags; from scipy.sparse.linalg import cg; from skimage.measure import marching_cubes; import xatlas; from scipy.sparse.csgraph import connected_components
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
RING = dict(maya=[(.700, .612, -.02, -.5), (.290, .665, -.02, .5)])   # gold rings: where they hang (x and y in the picture, depth from the middle of the head), how far they are turned
WIPE = dict(maya=[(.034, .085, .338, .69, 1.), (.05, .09, .690, .53, 1.), (.026, .05, .345, .745, 1.), (.017, .035, .371, .738, 1.), (.026, .085, .243, .37, -1.), (.036, .13, .640, .63, 1.), (.05, .035, .55, .748, 1.)], kira=[(.03, .08, .205, .64, -1.)],
 ace=[(.022, .045, .672, .40, 1.)], ziggy=[(.026, .15, .322, .44, -1.)], gusto=[(.025, .07, .745, .40, -1.)], luna=[(.05, .09, .665, .51, 1.), (.025, .1, .205, .6, -1.)],
 ruby=[(.03, .07, .23, .66, -1.), (.025, .06, .70, .66, -1.), (.11, .26, .27, .68, (172, 118, 114))], coco=[(.026, .07, .70, .545, 1.)], stella=[(.06, .06, .64, .68, 1.), (.04, .06, .29, .41, 1.)], rex=[(.035, .06, .705, .53, 1.), (.03, .05, .75, .49, 1.)])   # spots of the portrait that are not used: half width, half height, x, y, painted as skin (1), as hair (-1), or its skin in this colour
SKIN = dict(maya=(140, 76, 51))   # the side of the face, where the middle of the cheeks is too red or too light for it
COLD = ('ziggy', 'ace', 'gusto', 'coco')
NECK = .064   # how much neck shows under the chin at most, whatever the portrait shows
SQUARE = dict(ace=.55, milo=.65)   # a square jaw: how much of the usual curve
FRAME = dict(rex=(46, 36, 40), ace=(38, 32, 36), milo=(44, 38, 40))   # glasses, where the picture does not show them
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
    skin = np.array(SKIN.get(i, skin), float)
    chroma = lambda c: c / (c.sum(-1, keepdims=True) + 40); far = lambda c: np.linalg.norm(chroma(rgb) - chroma(c), axis=-1) * 4 + .3 * np.abs(np.log((rgb.sum(-1) + 40) / (c.sum() + 40)))
    u = np.clip(np.abs(xx - fx) / (fw * 1.02), 0, 1); jaw = my + (chin - my) * np.sqrt(1 - u ** 2.4) + 4; under = (yy > jaw) & (yy > my + 6); L = np.zeros((S, S), int); L[under] = 3; L[under & (np.abs(xx - nx) < nw + 5) & (yy < cut)] = 1
    if i in LONG: h = under & (far(dark) < far(skin)) & (far(dark) < .75); h = nd.binary_closing(nd.binary_opening(h, iterations=2), iterations=4) & under; L[h] = 2
    if i in RING:   # the gold comes out of the picture: the rings are made in 3D, and what they hid is filled from around them
        r_, g_, b_ = np.moveaxis(rgb, -1, 0); gold = (r_ > 95) & (g_ > .52 * r_) & (b_ < .62 * g_) & (r_ - b_ > 45) & (np.abs(xx - fx) > fw * .78) & (yy > ey + 12) & (yy < chin + 6); gold = nd.binary_dilation(gold, iterations=4); L[gold] = 4; q = nd.distance_transform_edt(gold | (al < .95), return_indices=True)[1]; rgb = np.where(gold[..., None], rgb[tuple(q)], rgb); a[..., :3] = rgb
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
    Lb, rgb, al, dark, skin = labels(i); long = i in LONG
    my0 = spots[0][0][1]; ey0 = (spots[1][0][1] + spots[2][0][1]) / 2; U = lambda x: np.abs(x - fx) / (fw * 1.02); sq = SQUARE.get(i, 1); up = lambda x, k: np.where(U(x) > 1.04, .06, (chin - my0) * k * sq * (1 - np.sqrt(1 - np.clip(U(x), 0, .97) ** 2.4)))   # how much higher the jaw is beside the chin
    # ---- the solid: head without clothes, a clean neck grown out of it, all one skin
    Dh = kept(i, lambda: solid(v, f, n)); X, Y, Z = [LO[k] + np.arange(N[k]) * H for k in range(3)]; Yd = 1 - Y; row = lambda y: int(round((1 - y - LO[1]) / H)); col = int(round((nx - LO[0]) / H))
    rows = [Z[Dh[col - 3:col + 4, row(y)].min(0) < 0] for y in np.linspace(chin + .015, max(cut - .004, chin + .03), 8)]; zs = min((z for z in rows if len(z)), key=lambda z: z.max()); zf = zs.max(); R0 = .092 if HER[i] else .108; R1 = np.clip(nw, R0 * .92, R0 * 1.03)
    cz = zf - R1 - .012; back = min(zs.min(), cz - R1) if not long else cz - R1
    XX, ZZ = np.meshgrid(X, Z, indexing='ij'); rise = 1 - sm(cz - R1 * 1.2, cz + R1 * .5, ZZ); slope = 1 - sm(cz + R1 * .8, cz + R1 + .15, ZZ); lim = chin + .006 - .055 * slope - (.04 * rise if not long else 0) - up(XX, 1.15)   # under the jaw, up to the nape
    G = np.empty_like(Dh)
    for j, y in enumerate(Yd): G[:, j] = y - lim
    body = -smin(-Dh, -G * .8, .012)
    if i in RING:   # the thin rings of the found shape go; clean ones are added at the end
        fat = nd.distance_transform_edt(nd.distance_transform_edt(Dh < 0) * H < .013) * H; zone = (np.abs(X - fx) > fw * .8)[:, None, None] & ((Yd > ey0 + .03) & (Yd < chin + .03))[None, :, None]; body = np.where(zone, np.maximum(body, fat - .013), body)
    if i == 'kira': fat = nd.distance_transform_edt(nd.distance_transform_edt(Dh < 0) * H < .02) * H; body = np.where(Yd[None, :, None] < .24, np.maximum(body, fat - .02), body)   # a loose tip on the crown
    if long:   # the hair hangs on beside the neck, straight down from where the clothes would begin
        yh = min(cut - .012, chin + .045); end = .945; hair = Dh.copy(); base = Dh[:, row(yh) - 1:row(yh) + 2].mean(1); ax = np.hypot(XX - nx, (ZZ - cz)) - R1 * 1.12; ax = np.where((ZZ > cz) & (np.abs(XX - nx) < R1 * 1.9), np.minimum(ax, 0) - .02, ax)
        for j, y in enumerate(Yd):
            if y > yh: hair[:, j] = base + .22 * (y - yh) + .9 * np.clip(y - yh - .02, 0, 1) ** 1.6
            hair[:, j] = -smin(-hair[:, j], -np.full_like(ax, y - end), .025); hair[:, j] = -smin(-hair[:, j], ax, .012)
        body = np.minimum(body, np.where(Yd[None, :, None] > chin - .17, hair, 9))
    B = np.array([nx, 1 - cut - .07, cz - .012]); T = np.array([nx, 1 - chin + .075, cz - .004]); ab = T - B; P = np.stack(np.meshgrid(X, Y, Z, indexing='ij'), -1); h = np.clip(((P - B) @ ab) / (ab @ ab), 0, 1); Dn = np.linalg.norm(P - B - h[..., None] * ab, axis=-1) - (R0 + (R1 * .96 - R0) * h); del P
    Dn = np.maximum(Dn, LO[1] - 1); D_ = smin(body, Dn, .03); share = np.clip(.5 + .5 * (body - Dn) / .03, 0, 1) * sm(chin - .03, chin + .012, Yd)[None, :, None]   # 1 = neck
    D_[:, 0] = np.maximum(D_[:, 0], H); D_[:, -1] = np.maximum(D_[:, -1], H); p, t, _, _ = marching_cubes(D_, 0, spacing=(H,) * 3); idx = p / H; v = p + LO; f = t.astype(np.int64); on = nd.map_coordinates(share, idx.T, order=1)
    k, cc = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (len(v),) * 2)); big = np.bincount(cc); keep = big[cc] > 1200; m = np.full(len(v), -1); m[keep] = np.arange(keep.sum()); f = m[f[keep[f].all(1)]]; v, on = v[keep], on[keep]
    v = smooth(v, f, v, 2); n = normals(v, f); n = -n if (n[:, 2] * (v[:, 2] > np.quantile(v[:, 2], .9))).sum() < 0 else n; on = smooth(v, f, on, 6)
    if long: on = np.maximum(on, (1 - sm(R1 * 1.03 + .004, R1 * 1.1 + .006, np.hypot(v[:, 0] - nx, v[:, 2] - cz))) * sm(chin + .012, chin + .03, 1 - v[:, 1]) * (v[:, 2] > cz))
    thin = nd.map_coordinates((nd.distance_transform_edt(nd.distance_transform_edt(D_ < 0) * H < .016) * H > .027).astype(float), ((v - LO) / H).T, order=1) > .3 if i in FRAME else None
    # ---- what the picture shows of it
    Y = 1 - v[:, 1]; Yj = Y + np.where(U(v[:, 0]) > 1.04, -.1, up(v[:, 0], 1.1)); low = Y > yh if long else np.zeros(len(v), bool); Ys = np.where(low, yh - (Y - yh) * .8, Y) if long else Y; c = np.stack([Ys * S, v[:, 0] * S], 0) - .5; get = lambda m, o=1: nd.map_coordinates(m, c, order=o, mode='nearest')
    E = get(nd.distance_transform_edt(np.pad(al, ((0, 30), (0, 0)), mode='edge') > .97)[:S]); inside = sm(2, 8, E); C = np.stack([get(rgb[..., k]) for k in range(3)], 1)
    R = 240; px, py = (v[:, 0] * R).astype(int).clip(0, R - 1), ((1 - v[:, 1]) * R).astype(int).clip(0, R - 1); buf = np.full((R, R), -9.); np.maximum.at(buf, (py, px), v[:, 2]); buf = nd.maximum_filter(buf, 3); depth = v[:, 2] - buf[py, px]
    seen = np.clip(smooth(v, f, (depth > -.022).astype(float), 3) * 1.6 - .6, 0, 1); w = seen * sm(.38, .7, n[:, 2]) * inside
    ex_, ey_ = (spots[1][0][0] + spots[2][0][0]) / 2, (spots[1][0][1] + spots[2][0][1]) / 2; mx_, my_ = spots[0][0]; zc = np.median(v[on < .1][:, 2])
    inface = np.hypot((v[:, 0] - (fx * .6 + (ex_ + mx_) / 2 * .4)) / (fw * .84), (Y - (ey_ + chin) / 2 - .01) / ((chin - ey_) * .74)) / (1.22 if i == 'kira' else 1); w = np.maximum(w, (1 - sm(.7, .92, inface)) * (depth > (-.2 if i == 'kira' else -.13)) * (v[:, 2] > zc - (.08 if i == 'kira' else 0))); w *= (1 - sm(.05, .4, on)) * ~low
    if i in RING: w = w * (1 - np.clip(1.5 * get(nd.gaussian_filter((Lb == 4) * 1., 1.5)), 0, 1))
    w *= 1 - sm(chin + .002, chin + .016, Yj) * (np.abs(v[:, 0] - nx) < R1 * 1.5) if long else 1 - sm(chin + .002, chin + .016, Yj)
    # ---- skin or hair, and the colours of what it does not show: skin and hair each flow on over the surface from where they are seen
    FD = lambda c: np.linalg.norm(C / (C.sum(1, keepdims=True) + 40) - c / (c.sum() + 40), axis=1) * 4 + .25 * np.abs(np.log((C.sum(1) + 40) / (c.sum() + 40)))
    lit = C.sum(1) / skin.sum(); sure = (w > .6) & (on < .05); pf_ = lambda c: np.linalg.norm(rgb / (rgb.sum(-1, keepdims=True) + 40) - c / (c.sum() + 40), axis=-1) * 4 + .25 * np.abs(np.log((rgb.sum(-1) + 40) / (c.sum() + 40)))
    im = (pf_(dark) >= pf_(skin)) & (al > .95); im = nd.binary_opening(im, iterations=3); lb, k = nd.label(im); im = (np.bincount(lb.ravel())[lb] > 260) & im; ish = get(im * 1.) < .5; ish |= long & (U(v[:, 0]) > 1.12)
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2).tocsr(); A = ((A + A.T) > 0).astype(float); lap = diags(np.asarray(A.sum(1)).ravel()) - A
    def flow(src, val, rest, hold=3e-4):
        M = lap + diags(src * 1. + hold); return np.stack([cg(M, src * val[:, k] + hold * rest[k], x0=np.full(len(v), float(rest[k])), rtol=1e-4, maxiter=500, M=diags(1 / M.diagonal()))[0] for k in range(val.shape[1])], 1)
    Sk = flow(sure & ~ish & (FD(skin) < .32) & (lit > .84) & (lit < 1.03) & (inface > .7), C, skin); hs = sure & ish & ((Y < ey_ - .04) | long) & (np.abs(np.log((C.sum(1) + 40) / (dark.sum() + 40))) < .55); eyes = np.max([1 - sm(.9, 1.3, np.hypot((v[:, 0] - x) / .1, (Y - y + .015) / .08)) for (x, y), _, _ in spots[1:]], 0) * (depth > -.05) * (v[:, 2] > zc) * (1 - sm(.8, .95, U(v[:, 0]))); brow = get(nd.gaussian_filter(im * 1., 2)); brow = sm(.5, .8, brow) * (1 - sm(.82, .95, U(v[:, 0]))) * (depth > -.07) * (v[:, 2] > zc) * (Y < ey_ + .04); w = np.maximum(w, np.maximum(eyes, brow)); Hr = .6 * flow(hs, C, dark) + .4 * dark if hs.sum() > 50 else np.tile(dark, (len(v), 1))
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
    if i in SKIN: skin = skin * .87; Sk = .25 * Sk + .75 * skin   # a turned head catches more light on its side
    lamp = np.array([-.35, .62, .7]) * [-1, 1, 1]; lum = n @ lamp; fine = lum - smooth(v, f, lum, 25); shade = np.clip(1 + .10 * n[:, 1] + (.95 * hair + .22 * (1 - hair)) * fine - .01 * (1 - hair), .6, 1.35)
    # the neck: skin in the shadow of the jaw, lighter going down
    if i in SKIN: shade = np.where(hair > .5, shade, np.minimum(shade, .97))
    under = np.interp(Y, [chin - .02, chin + .03, cut + .02], [.74, .80, .94]); Nk = skin * (under * (.93 + .10 * n[:, 2] - .04 * n[:, 0]))[:, None]; soft = Sk * (1 - hair)[:, None] + Hr * hair[:, None]; V = soft * shade[:, None]
    # small things the picture shows a little from the side (ears, rings, hair): softly, never the light round the edge
    near = seen * sm(.12, .4, n[:, 2]) * sm(3, 8, E) * (1 - np.where((hair > .5) | long, sm(1.1, 1.4, C.sum(1) / (soft.sum(1) + 1)), sm(1.0, 1.14, C.sum(1) / (soft.sum(1) + 1)))) * (on < .05); near = smooth(v, f, near, 3)
    if i in RING: near = near * (1 - np.clip(2 * get(nd.gaussian_filter((Lb == 4) * 1., 2)), 0, 1))
    near = near * (1 - np.clip(1.4 * np.abs(smooth(v, f, ish * 1., 2) - hair), 0, 1)); near = np.where(low, .75 * hair, near * (1 - sm(chin - .004, chin + .008, Yj) * (0 if long else 1)))[:, None]; V = V * (1 - near) + C * near; t_ = sm(.12, .75, on)[:, None]; jaw = (sm(chin - .01, chin + .016, Yj) * (1 - hair) * (~low))[:, None]; side = smooth(v, f, ((not long) & (np.hypot(v[:, 0] - nx, v[:, 2] - cz) < R1 * 1.22) & (Y > chin - .065) & (v[:, 2] < cz + .62 * R1)) * 1., 5)[:, None]; t_ = np.maximum(np.maximum(t_, jaw), side); w = w * (1 - side[:, 0]); t_ = np.maximum(t_ * 0, smooth(v, f, t_, 14 if long else 90)); V = np.clip(V * (1 - t_) + Nk * t_, 0, 255)
    if i == 'maya':   # the cold light painted along the edge of the cheek on the far side
        eye_ = np.hypot((v[:, 0] - min(spots[1][0][0], spots[2][0][0])) / .062, (Y - ey_) / .04) < 1; g_ = np.clip(3 * smooth(v, f, ((C[:, 2] > 1.35 * Sk[:, 2]) & (C.sum(1) > 1.05 * Sk.sum(1)) & (v[:, 0] < .354) & ~eye_) * 1., 5), 0, 1); w = w * (1 - g_); V = V * (1 - g_)[:, None] + (soft * shade[:, None]) * g_[:, None]
    if i in COLD:   # the same light on others, on both sides
        no_ = np.minimum.reduce([np.hypot((v[:, 0] - x) / .085, (Y - y) / .06) for (x, y), _, _ in spots[1:]] + [np.hypot((v[:, 0] - mx_) / .13, (Y - my_) / .07)]) < 1; base = soft * shade[:, None]; g_ = np.clip(2.5 * smooth(v, f, ((C[:, 2] > 1.18 * base[:, 2]) & (C.sum(1) > 1.06 * base.sum(1)) & (U(v[:, 0]) > .7) & ~no_ & (on < .3)) * 1., 8), 0, 1); w = w * (1 - g_); V = V * (1 - g_)[:, None] + base * g_[:, None]
    for a_, b_, x, y, m_ in WIPE.get(i, ()): g_ = (1 - sm(.7, 1.1, np.hypot((v[:, 0] - x) / a_, (Y - y) / b_))) * (v[:, 2] > zc - .1); tint = isinstance(m_, tuple); g_ = g_ * (1 - hair) * (1 - w) if tint else g_; w = w * (1 - g_); V = V * (1 - g_)[:, None] + ((np.array(m_) if tint else Sk if m_ > 0 else Hr) * shade[:, None]) * g_[:, None]; hair = hair if tint else hair * (1 - g_) + g_ * (m_ < 0)
    if long:   # the white shine of the painted hair stays where it is when the head turns: keep only a little of it
        lum_ = C.sum(1) / (Hr.sum(1) + 1); hot = hair * sm(1.25, 1.8, lum_) * (1 - np.maximum(eyes, brow)); hot = smooth(v, f, hot, 3); w = w * (1 - hot); V = V * (1 - hot)[:, None] + (Hr * (shade * (1 + .28 * np.clip(lum_ - 1, 0, 1.6)))[:, None]) * hot[:, None]
    if long:   # the inside of the hair behind the neck is in the dark
        g_ = smooth(v, f, ((v[:, 2] < cz + .02) & (n[:, 2] > .1) & (np.abs(v[:, 0] - nx) < .27) & (Y > chin - .14) & (hair > .5)) * 1., 5); V = V * (1 - .68 * g_)[:, None]; w = w * (1 - g_)
    # no seam: where the portrait ends, the colours beside it take its tone, and lose it slowly further on
    rim = (w > .25) & (w < .97) & (on < .05) & (np.abs(smooth(v, f, hair, 4) - np.round(hair)) < .02); kind = np.round(hair) > .5; good = rim & np.where(kind, FD(dark) < .5, FD(skin) < .45); Vs = smooth(v, f, V, 3); good &= (i not in SKIN) | (C.sum(1) < 1.12 * Vs.sum(1)); lr = np.clip(np.log((C + 12) / (Vs + 12)), -.7, .7); same = coo_matrix(A); keep_ = kind[same.row] == kind[same.col]; A2 = coo_matrix((same.data[keep_], (same.row[keep_], same.col[keep_])), A.shape).tocsr(); L2 = diags(np.asarray(A2.sum(1)).ravel()) - A2; M = L2 + diags(good * 6 + (6e-3 if i in SKIN else 1.2e-3))
    tone = np.stack([cg(M, good * 6. * lr[:, k], rtol=1e-4, maxiter=500, M=diags(1 / M.diagonal()))[0] for k in range(3)], 1); V = np.clip((V + 12) * np.exp(tone * (1 - sm(.3, .8, on))[:, None]) - 12, 0, 255)
    if i in FRAME: bump = ((v - smooth(v, f, v, 40)) * n).sum(1) > .0022; arm = bump & (np.abs(Y - ey_ + .012) < .032) & (U(v[:, 0]) > .72) & (v[:, 2] > zc - .03)
    if i == 'rex': d_ = v[:, 0] - (ex_ + mx_) / 2; e_ = np.abs(Y - ey_) < .09   # not his ears
    if i in FRAME: g_ = smooth(v, f, (arm | (thin & (U(v[:, 0]) > .5) & (U(v[:, 0]) < .97) & (np.abs(Y - ey_) < .1) & (v[:, 2] > zc - .02))) * 1., 1)[:, None]; g_ = np.clip(g_ * 1.7, 0, 1)
    if i == 'rex': g_ = g_ * (~e_ | ((d_ < .77 * d_[e_].max()) & (d_ > .78 * d_[e_].min())))[:, None]
    if i in FRAME: w = w * (1 - g_[:, 0]); V = V * (1 - g_) + np.array(FRAME[i]) * (.9 + .5 * lum)[:, None] * g_; V = V.clip(0, 255)
    # ---- light enough for a phone
    pv, pf = fs.simplify(v.astype('f4'), f.astype('i4'), target_count=faces, agg=3); tree = cKDTree(v); nr = tree.query(pv)[1]; pf = wind(pv, n[nr], pf)
    # its colours go in a picture of their own (w under them), wound round the head: far finer than the triangles
    at = xatlas.Atlas(); at.add_mesh(pv, pf.astype('u4'), n[nr].astype('f4')); co, po = xatlas.ChartOptions(), xatlas.PackOptions(); co.max_iterations = 2; po.resolution = TEX; po.padding = 10; po.bilinear = True; at.generate(co, po); m, t, uv = at[0]; t = t.astype(int); p, no = pv[m], n[nr][m]; print('charts', at.chart_count, 'atlas', at.width, at.height, flush=True)
    uv = uv * [at.width, at.height] / max(at.width, at.height); own = np.zeros((TEX, TEX, 4)); hit = np.zeros((TEX, TEX), bool); T = uv[t] * TEX - .5; lo, hi = np.floor(T.min(1)).astype(int), np.ceil(T.max(1)).astype(int); xy, P = [], []
    for k in range(len(t)):
        gx, gy = np.meshgrid(np.arange(lo[k, 0], hi[k, 0] + 1), np.arange(lo[k, 1], hi[k, 1] + 1)); g = np.stack([gx.ravel(), gy.ravel()], 1); a_, b_, c_ = T[k]; M = np.array([b_ - a_, c_ - a_]).T; de = np.linalg.det(M)
        if abs(de) < 1e-9: continue
        h = (g - a_) @ np.linalg.inv(M).T; h = np.c_[1 - h.sum(1), h]; ok = (h > -.02).all(1) & ((g >= 0) & (g < TEX)).all(1); xy.append(g[ok]); P.append(h[ok] @ p[t[k]])
    xy, P = np.vstack(xy), np.vstack(P); d, k = tree.query(P, k=6, workers=-1); ww = 1 / (d + .0008) ** 2; ww /= ww.sum(1, keepdims=True); own[xy[:, 1], xy[:, 0]] = (np.c_[V, w * 255][k] * ww[..., None]).sum(1); hit[xy[:, 1], xy[:, 0]] = True; o = nd.distance_transform_edt(~hit, return_indices=True)[1]; own = own[tuple(o)]
    if i in RING:   # a real ring in each ear, in one gold corner of the picture
        free = nd.distance_transform_edt(np.pad(~hit, 1))[1:-1, 1:-1]; 
        for x, y, zr, turn in RING[i]: p, no, uv, t, own = ring(p, no, uv, t, own, free, np.array([x, 1 - y, zc + zr]), turn)
    own = own.round().clip(0, 255).astype('u1'); os.makedirs(OUT, exist_ok=True); Image.fromarray(np.vstack([own[..., :3], np.repeat(own[..., 3:], 3, 2)])).save(OUT + i + '.webp', quality=88, method=6)
    os.makedirs('bake', exist_ok=True); np.savez(f'bake/{i}.npz', pos=p, nor=no, uv=uv, tri=t); json.dump(dict(neck=[float(nx), float(1 - min(cut, chin + NECK)), float(cz - .012)], wide=float(nw)), open(f'bake/{i}.json', 'w')); save(i); print(i, len(p), len(t), 'R1', round(R1, 3), 'cz', round(cz, 3), flush=True)
OUT = HERE + '/../../src/client/three/body/heads/'; TEX = 512
def ring(p, no, uv, t, own, free, c, turn, A=.050, B=.078, r=.0068, m=30, k=8):
    """an oval gold ring hanging from c; its own colours: a strip of the picture that no triangle uses"""
    if ring.at is None or ring.at[0] is not free: y0, x0 = np.unravel_index(np.argmax(free), free.shape); ring.at = (free, x0, y0, free[y0, x0]); print('free', ring.at[1:], flush=True)
    _, x0, y0, room = ring.at; h = max(int(room) - 3, 1); yy = np.linspace(-1, 1, 2 * h + 1)[:, None, None]; gold = np.clip(np.array([214, 158, 52]) * (1 - .38 * yy) + np.array([60, 62, 60]) * np.exp(-((yy + .45) / .16) ** 2), 0, 255); own[y0 - h:y0 + h + 1, x0 - h:x0 + h + 1] = np.concatenate([np.broadcast_to(gold, (2 * h + 1, 2 * h + 1, 3)), np.zeros((2 * h + 1, 2 * h + 1, 1))], 2)
    u, q = np.meshgrid(np.arange(m) / m * 2 * np.pi, np.arange(k) / k * 2 * np.pi, indexing='ij'); u, q = u.ravel(), q.ravel(); out = np.stack([np.sin(u) / A, np.cos(u) / B, 0 * u], 1); out /= np.linalg.norm(out, axis=1, keepdims=True); nn = out * np.cos(q)[:, None] + np.array([0, 0, 1.]) * np.sin(q)[:, None]; pp = np.stack([np.sin(u) * A, np.cos(u) * B - B, 0 * u], 1) + nn * r
    ca, sa = np.cos(turn), np.sin(turn); Ry = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]]); pp, nn = pp @ Ry.T + c, nn @ Ry.T; a, b = np.meshgrid(np.arange(m), np.arange(k), indexing='ij'); g = lambda a, b: ((a % m) * k + b % k).ravel(); tt = np.vstack([np.stack([g(a, b), g(a + 1, b), g(a + 1, b + 1)], 1), np.stack([g(a, b), g(a + 1, b + 1), g(a, b + 1)], 1)]); tt = wind(pp, nn, tt)
    return np.vstack([p, pp]), np.vstack([no, nn]), np.vstack([uv, np.stack([np.full(len(pp), x0 + .5), y0 + .5 - nn[:, 1] * (h - 1.5)], 1) / TEX]), np.vstack([t, tt + len(p)]), own
ring.at = None
def wind(p, n, t):
    a = p[t]; return t if (np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]) * n[t].mean(1)).sum() > 0 else t[:, ::-1]
def save(i):
    b = np.load(f'bake/{i}.npz'); p, t = b['pos'], b['tri']
    open(OUT + i + '.bin', 'wb').write(np.array([len(p), len(t)], '<u4').tobytes() + np.round(p * 20000).clip(-32767, 32767).astype('<i2').tobytes() + np.round(b['uv'] * 65535).clip(0, 65535).astype('<u2').tobytes() + np.round(b['nor'] * 127).astype('i1').tobytes() + b'\0' * (len(p) % 2) + t.astype('<u2').tobytes())
if __name__ == '__main__':
    from multiprocessing import Pool
    ids = sys.argv[1:] or IDS; Pool(3).map(bake, ids); f = HERE + '/../../src/client/three/body/heads.json'; J = json.load(open(f))
    for i in ids: m = json.load(open(f'bake/{i}.json')); J[i]['neck'] = [round(x, 4) for x in m['neck']]
    json.dump(J, open(f, 'w'), indent=0)
