/**
 * Film-style heads, all our own: a soft ball of flesh described by a few round shapes, wrapped in a net that is dense around
 * the eyes and the mouth (net.bin, scripts/build-film-head.py). Every expression is the same net, pulled into another shape.
 * Units: half a head's width = 1, x to the figure's left, y up, z forwards, 0 = the middle of the head.
 */
import * as THREE from 'three';
import { canvas, clamp, mix, smooth, texture } from '../podium/kit';
import type { Mood } from '../avatars/face';
import packed from './net.bin?inline';

type V3 = [number, number, number];
export interface Shape {
  /** half widths: skull, cheekbones, jaw, chin */
  skull: number; cheek: number; jaw: number; chin: number;
  /** how far down the chin sits, 1.45 = usual */
  long: number;
  nose: { w: number; h: number; out: number; y: number };
  /** size of the eyes, their distance from the middle, how much the outer corner rises */
  eye: number; apart: number; slant: number;
  lips: number;
  /** width of the mouth, 1 = wide */
  mouth: number;
  /** height of the mouth, -0.8 = usual */
  my: number;
  ear: number;
}
export interface Tones {
  skin: string; blush: number; lips: string; lipstick: number; iris: string; brow: string;
  /** thickness and arch of the brows */
  browThick: number; browArch: number;
  lashes: number; shadow?: string; freckles?: number;
}

interface Net { n: number; dir: Float32Array; tag: Uint8Array; tri: Uint16Array }
let net: Net | null = null;
function readNet(): Net {
  if (net) return net;
  const raw = atob(packed.slice(packed.indexOf(',') + 1)), b = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  const v = new DataView(b.buffer), n = v.getUint32(0, true), t = v.getUint32(4, true), at = 8 + n * 9;
  return (net = { n, dir: Float32Array.from(new Int16Array(b.buffer, 8, n * 3), (x) => x / 32767), tag: b.slice(8 + n * 6, at), tri: new Uint16Array(b.buffer, at + ((4 - (at % 4)) % 4), t * 3) });
}

const O: V3 = [0, -0.1, -0.05];
/** as in build-film-head.py */
const FEATURES = [
  { c: [0.47, 0.07], z: 0.95, a: 0.215, b: 0.2, n: 52, rings: 13 },
  { c: [-0.47, 0.07], z: 0.95, a: 0.215, b: 0.2, n: 52, rings: 13 },
  { c: [0, -0.8], z: 0.95, a: 0.42, b: 0.09, n: 72, rings: 14 },
] as const;

/** What a face can do; every number is an amount. */
interface Pose {
  shutL: number; shutR: number; squint: number;
  /** mouth: half width, height of the corners, of the middle of the upper lip and of the lower lip, how far the lips push out */
  w: number; cy: number; u: number; l: number; pout: number;
  cheeks: number;
  browL: number; browR: number; worry: number;
}
const REST: Pose = { shutL: 0, shutR: 0, squint: 0, w: 0.34, cy: 0.045, u: -0.055, l: -0.065, pout: 0, cheeks: 0.35, browL: 0, browR: 0, worry: 0 };
const MORPHS: Record<string, Partial<Pose>> = {
  blinkL: { shutL: 1 }, blinkR: { shutR: 1 }, squint: { squint: 1 },
  grin: { w: 0.5, cy: 0.13, u: -0.05, l: -0.34, cheeks: 1 },
  open: { w: 0.29, cy: -0.02, u: 0.05, l: -0.3, cheeks: 0.2 },
  kiss: { w: 0.13, cy: 0, u: 0.012, l: -0.024, pout: 1, cheeks: 0.1 },
  sad: { w: 0.29, cy: -0.07, u: 0.05, l: 0.04, cheeks: 0 },
  browL: { browL: 1 }, browR: { browR: 1 }, worry: { worry: 1 },
};
const NAMES = Object.keys(MORPHS);
const MOODS: Record<Mood, Record<string, number>> = {
  smile: { grin: 0.8, browL: 0.35, browR: 0.35 },
  grin: { grin: 1.05, squint: 0.35, browL: 0.7, browR: 0.7 },
  wink: { grin: 0.85, blinkR: 1, browL: 0.6 },
  kiss: { kiss: 1, browL: 0.4, browR: 0.4 },
  sad: { sad: 1, worry: 1 },
  talk: { grin: 0.35, browL: 0.4, browR: 0.4 },
};

const smin = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * h * k * (1 / 6); };
const egg = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k0 = Math.hypot(a, b, c), k1 = Math.hypot(a / rx, b / ry, c / rz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
const seg = (x: number, y: number, z: number, a: V3, b: V3, r0: number, r1: number) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - mix(r0, r1, t);
};

const LID = 0.028;
export class FilmHead {
  mesh = new THREE.Group();
  readonly eye: { c: V3; r: number };
  private morphed: THREE.Mesh[] = [];
  private now: Record<string, number> = Object.fromEntries(NAMES.map((n) => [n, 0]));
  private first = true;
  private junk: { dispose(): void }[] = [];
  private eyes: THREE.Object3D[] = [];

  constructor(readonly s: Shape, readonly t: Tones) {
    this.eye = { c: [s.apart, 0.07, 0.56], r: 0.35 * s.eye };
    this.build();
    this.draw('smile', 0, 0);
  }

  /** Distance to the skin (negative inside). */
  field(x: number, y: number, z: number, lids = true) {
    const s = this.s, ax = Math.abs(x), chinY = -s.long;
    let d = egg(x, y, z, 0, 0.27, -0.14, s.skull, 0.98, 1.08);
    d = smin(d, egg(ax, y, z, s.cheek - 0.42, mix(-0.4, s.my + 0.42, 0.5), 0.42, 0.42, 0.4, 0.46), 0.5);
    d = smin(d, egg(x, y, z, 0, mix(-0.4, chinY, 0.42), 0.2, s.jaw, 0.62, 0.68), 0.55);
    d = smin(d, egg(x, y, z, 0, chinY + 0.25, 0.52, s.chin, 0.25, 0.34), 0.4);
    // muzzle: the lips sit on a soft cushion
    d = smin(d, egg(x, y, z, 0, s.my + 0.04, 0.66, 0.42, 0.3, 0.34), 0.3);
    if (lids) { const e = this.eye; d = smin(d, Math.hypot(ax - e.c[0], y - e.c[1], z - e.c[2]) - e.r - LID - (y > e.c[1] ? 0.02 : 0), 0.2); }
    const n = s.nose, ny = n.y;
    d = smin(d, seg(x, y, z, [0, 0.12, 0.82], [0, ny + 0.04, 0.98 + n.out * 0.6], 0.07 * n.w, 0.12 * n.w), 0.18);
    d = smin(d, egg(x, y, z, 0, ny, 1.0 + n.out, 0.185 * n.w, 0.185 * n.h, 0.2), 0.09);
    d = smin(d, egg(ax, y, z, 0.155 * n.w, ny - 0.02, 0.96 + n.out * 0.5, 0.095 * n.w, 0.1 * n.h, 0.12), 0.1);
    return d;
  }
  /** Where a ray from the middle leaves the skin. */
  private out(d: V3, lids = true) {
    let t = 2.1;
    for (let i = 0; i < 60; i++) {
      const v = this.field(O[0] + d[0] * t, O[1] + d[1] * t, O[2] + d[2] * t, lids);
      t -= v * 0.9;
      if (Math.abs(v) < 0.0005) break;
    }
    return t;
  }
  /** Distance from the middle of the head to the bare skull, eyelids left out. */
  reach(d: V3) { return this.out(d, false); }
  /** The skin at (x, y) of the front view. */
  front(x: number, y: number, z = 0.95, lids = true): V3 {
    const d: V3 = [x - O[0], y - O[1], z - O[2]], l = Math.hypot(...d);
    d[0] /= l; d[1] /= l; d[2] /= l;
    const t = this.out(d, lids);
    return [O[0] + d[0] * t, O[1] + d[1] * t, O[2] + d[2] * t];
  }
  normal(p: V3, lids = true): V3 {
    const e = 0.012, f = (x: number, y: number, z: number) => this.field(x, y, z, lids);
    const n: V3 = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  }

  /** The edge of an eye (0, 1) or of the mouth (2) at angle `a`. */
  private edge(f: number, a: number, p: Pose): [number, number] {
    const c = Math.cos(a), k = Math.sin(a);
    if (f < 2) {
      const side = f ? -1 : 1, shut = side > 0 ? p.shutL : p.shutR, e = this.s.eye, w = 0.235 * e, slant = this.s.slant * c * side;
      const arc = 0.075 * shut * (1 - c * c) - 0.03 * shut, up = mix(0.138 * (1 - 0.14 * p.squint), 0, shut) * e, lo = mix(-0.142 * (1 - 0.42 * p.squint), -0.006, shut) * e, round = Math.abs(k) ** 0.86;
      return [side * this.s.apart + c * w, 0.07 + (k > 0 ? up : lo) * round - 0.05 * shut * e + arc * e + slant * w * 0.5];
    }
    const x = Math.sign(c) * Math.abs(c) ** 0.92, m = 1 - Math.abs(x) ** 2.3;
    return [x * p.w * this.s.mouth, this.s.my + p.cy + (k >= 0 ? p.u : p.l) * m * (k >= 0 ? 1 : Math.abs(k) ** 0.25)];
  }

  private pose(p: Pose, base?: { dirs: Float32Array; t: Float32Array }) {
    const N = readNet(), s = this.s, pos = new Float32Array(N.n * 3), dirs = new Float32Array(N.n * 3), far = new Float32Array(N.n);
    const lip = s.lips;
    for (let i = 0; i < N.n; i++) {
      const f = N.tag[i * 3]!;
      let dx = N.dir[i * 3]!, dy = N.dir[i * 3 + 1]!, dz = N.dir[i * 3 + 2]!, j = 99;
      if (f < 3) {
        const F = FEATURES[f]!, a = (N.tag[i * 3 + 1]! / F.n) * Math.PI * 2;
        j = N.tag[i * 3 + 2]!;
        const k = 1 - smooth(j / (F.rings - 1)), [ex, ey] = this.edge(f, a, p), q = (F.z - O[2]) / dz;
        const X = dx * q + O[0] + (ex - F.c[0] - Math.cos(a) * F.a) * k, Y = dy * q + O[1] + (ey - F.c[1] - Math.sin(a) * F.b) * k;
        dx = X - O[0]; dy = Y - O[1]; dz = F.z - O[2];
        const l = Math.hypot(dx, dy, dz);
        dx /= l; dy /= l; dz /= l;
      }
      dirs[i * 3] = dx; dirs[i * 3 + 1] = dy; dirs[i * 3 + 2] = dz;
      let t = base && base.dirs[i * 3] === dx && base.dirs[i * 3 + 1] === dy ? base.t[i]! : this.out([dx, dy, dz]);
      far[i] = t;
      let x = O[0] + dx * t, y = O[1] + dy * t, z = O[2] + dz * t;
      // cheeks rise with a smile
      const ch = Math.exp(-(((Math.abs(x) - 0.6) / 0.2) ** 2) - ((y + 0.42) / 0.2) ** 2) * (z > 0 ? 1 : 0) * p.cheeks;
      t = 0.075 * ch;
      if (f === 2) {
        const up = Math.sin((N.tag[i * 3 + 1]! / 72) * Math.PI * 2) >= 0 ? 0.85 : 1, side = Math.abs(Math.cos((N.tag[i * 3 + 1]! / 72) * Math.PI * 2));
        t += (0.045 * lip * up * (1 - side ** 4 * 0.8) * (1 + p.pout * 0.6) * [0.55, 0.95, 1, 0.75, 0.35, 0.1][j]! || 0) + 0.12 * p.pout * (1 - smooth(clamp(j / 8)));
      }
      x += dx * t; y += dy * t; z += dz * t;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    return { pos, dirs, t: far };
  }

  /** The insides: the rims of the lids and the lips, the mouth's cave. */
  private rims(pos: Float32Array) {
    const N = readNet(), out: number[] = [], e = this.eye;
    let i0 = 0;
    FEATURES.forEach((F, f) => {
      const c: V3 = f < 2 ? [f ? -e.c[0] : e.c[0], e.c[1], e.c[2]] : [0, 0, 0];
      if (f === 2) for (let i = 0; i < F.n; i++) for (let k = 0; k < 3; k++) c[k]! += pos[(i0 + i) * 3 + k]! / F.n;
      for (let r = 0; r < (f < 2 ? 1 : 4); r++)
        for (let i = 0; i < F.n; i++) {
          const x = pos[(i0 + i) * 3]!, y = pos[(i0 + i) * 3 + 1]!, z = pos[(i0 + i) * 3 + 2]!;
          if (f < 2) { const l = Math.hypot(x - c[0], y - c[1], z - c[2]), k = (e.r - 0.012) / l; out.push(c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k, c[2] + (z - c[2]) * k); }
          else { const g = [0.97, 1.0, 1.02, 0.02][r]!, back = [0.05, 0.13, 0.42, 0.5][r]!; out.push(c[0] + (x - c[0]) * g, c[1] + (y - c[1]) * g + (r > 1 ? 0.03 : 0), z - back); }
        }
      i0 += F.n * F.rings;
    });
    void N;
    return out;
  }

  private build() {
    const N = readNet(), rest = this.pose(REST), sets = [rest.pos, ...NAMES.map((m) => this.pose({ ...REST, ...MORPHS[m] }, rest).pos)];
    const full = sets.map((p) => Float32Array.from([...p, ...this.rims(p)]));
    const idx = [...N.tri];
    // rims are joined to the first ring of their hole
    let i0 = 0, r0 = N.n;
    FEATURES.forEach((F, f) => {
      for (let r = 0; r < (f < 2 ? 1 : 4); r++) for (let i = 0; i < F.n; i++) {
        const a = (r ? r0 + (r - 1) * F.n : i0) + i, b = (r ? r0 + (r - 1) * F.n : i0) + ((i + 1) % F.n), c = r0 + r * F.n + i, d = r0 + r * F.n + ((i + 1) % F.n);
        idx.push(a, b, c, b, d, c);
      }
      i0 += F.n * F.rings; r0 += F.n * (f < 2 ? 1 : 4);
    });
    const n = full[0]!.length / 3, col = new Float32Array(n * 3), skin = new THREE.Color(this.t.skin), c = new THREE.Color();
    const hot = skin.clone().lerp(new THREE.Color('#e2402e'), 0.5), lipC = skin.clone().lerp(new THREE.Color('#c4473f'), 0.22).lerp(new THREE.Color(this.t.lips), this.t.lipstick), cave = new THREE.Color('#4d1214'), edge = skin.clone().multiply(new THREE.Color('#8a5046'));
    const shade = this.t.shadow ? new THREE.Color(this.t.shadow) : null, ny = this.s.nose.y;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [full[0]![i * 3]!, full[0]![i * 3 + 1]!, full[0]![i * 3 + 2]!];
      c.copy(skin);
      const f = i < N.n ? N.tag[i * 3]! : 255, j = i < N.n ? N.tag[i * 3 + 2]! : 0;
      if (z > 0) {
        const g = (ax: number, ay: number, rx: number, ry: number) => Math.exp(-(((Math.abs(x) - ax) / rx) ** 2) - ((y - ay) / ry) ** 2);
        c.lerp(hot, clamp(this.t.blush * (0.75 * g(0.62, -0.36, 0.26, 0.2) + 0.7 * g(0, ny - 0.02, 0.22, 0.17) + 0.18 * g(0, -this.s.long + 0.15, 0.3, 0.15))));
      }
      if (f < 2) {
        const up = Math.sin((N.tag[i * 3 + 1]! / 52) * Math.PI * 2);
        if (shade && up > 0) c.lerp(shade, 0.55 * (1 - smooth(clamp(j / 7))));
        c.lerp(edge, j === 0 ? 0.35 : j === 1 ? 0.12 : 0);
        if (up > 0) c.lerp(edge, 0.3 * up ** 0.5 * Math.exp(-(((j - 4.2) / 0.8) ** 2)));
      }
      if (f === 2) c.lerp(lipC, [1, 1, 0.9, 0.55, 0.2, 0.05][j] ?? 0);
      if (i >= N.n) {
        const m = i - N.n;
        if (m < 104) c.lerp(edge, 0.6);
        else { const r = Math.floor((m - 104) / 72); c.copy(r === 0 ? lipC.clone().lerp(cave, 0.35) : cave).multiplyScalar(r > 1 ? 0.5 : 1); }
      }
      c.toArray(col, i * 3);
    }
    const g = this.geometry(full, idx);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const face = new THREE.Mesh(g, skinMaterial(this.t.skin, true));
    face.castShadow = face.receiveShadow = true;
    this.add(face);
    this.ears(skin, hot);
    this.eyeballs();
    this.teeth();
    this.brows();
    if (this.t.lashes) this.lashes(sets);
  }

  private geometry(sets: Float32Array[], idx: number[]) {
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    const nor = sets.map((p) => { const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.BufferAttribute(p, 3)); t.setIndex(idx); t.computeVertexNormals(); return t.attributes.normal!.array as Float32Array; });
    const less = (a: Float32Array, b: Float32Array) => new THREE.BufferAttribute(a.map((v, i) => v - b[i]!), 3);
    g.setAttribute('position', new THREE.BufferAttribute(sets[0]!, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor[0]!, 3));
    if (sets.length > 1) {
      g.morphTargetsRelative = true;
      g.morphAttributes.position = sets.slice(1).map((p) => less(p, sets[0]!));
      g.morphAttributes.normal = nor.slice(1).map((p) => less(p, nor[0]!));
    }
    return g;
  }
  private add(m: THREE.Mesh, morph = true) {
    this.mesh.add(m);
    if (morph) this.morphed.push(m);
    this.junk.push(m.geometry, m.material as THREE.Material);
    return m;
  }

  private ears(skin: THREE.Color, hot: THREE.Color) {
    const R = 16, A = 40, k = this.s.ear, pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
    // an egg-shaped dish with a round rim, standing off the head
    for (let i = 0; i <= R; i++) for (let j = 0; j < A; j++) {
      const r = i / R, a = (j / A) * Math.PI * 2, front = r <= 0.8, u = front ? r / 0.8 : 1 - ((r - 0.8) / 0.2) * 0.5;
      const w = 0.19 * (1 + 0.16 * Math.sin(a)), h = 0.29, x = Math.cos(a) * w * u, y = Math.sin(a) * h * u;
      const rim = Math.exp(-(((u - 0.86) / 0.16) ** 2)), bowl = Math.exp(-((Math.hypot((x + 0.03) / 0.085, (y + 0.02) / 0.13)) ** 2)), lobe = smooth(clamp((-y - 0.14) / 0.1));
      const z = front ? 0.05 * rim * (1 - 0.6 * lobe) - 0.085 * bowl + 0.03 * lobe * (1 - u) : -0.08 * ((r - 0.8) / 0.2);
      pos.push(x, y, z);
      c.copy(skin).lerp(hot, this.t.blush * (0.45 + 0.4 * bowl));
      col.push(c.r, c.g, c.b);
      if (i < R) { const o = i * A + j, q = i * A + ((j + 1) % A); idx.push(o, o + A, q, q, o + A, q + A); }
    }
    for (const side of [1, -1]) {
      const g = this.geometry([Float32Array.from(pos)], idx);
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, skinMaterial(this.t.skin, true)), w = this.out(norm([1, -0.13, -0.1]), false);
      (m.material as THREE.Material).side = THREE.DoubleSide;
      m.position.set(side * (w * 0.985 + 0.05), -0.2, -0.13);
      m.scale.set(side * k, k, k);
      m.rotation.set(0, side * 0.5, side * -0.1);
      m.castShadow = m.receiveShadow = true;
      this.add(m, false);
    }
  }

  private eyeballs() {
    const [cv, g] = canvas(512, 512), iris = new THREE.Color(this.t.iris), css = (c: THREE.Color) => '#' + c.getHexString();
    // seen from the front: white, a wide iris, a wide pupil
    g.fillStyle = '#fbf8f4';
    g.fillRect(0, 0, 512, 512);
    const R = 112, q = g.createRadialGradient(256, 256, R * 0.3, 256, 256, R);
    q.addColorStop(0, css(iris.clone().multiplyScalar(0.7))); q.addColorStop(0.7, css(iris)); q.addColorStop(0.9, css(iris.clone().multiplyScalar(0.5))); q.addColorStop(1, css(iris.clone().multiplyScalar(0.2)));
    g.fillStyle = q; g.beginPath(); g.arc(256, 256, R, 0, 7); g.fill();
    const lit = g.createRadialGradient(256, 340, 4, 256, 320, 100);
    lit.addColorStop(0, 'rgba(255,235,205,.5)'); lit.addColorStop(1, 'rgba(255,235,205,0)');
    g.fillStyle = lit; g.beginPath(); g.arc(256, 256, R * 0.9, 0, 7); g.fill();
    g.fillStyle = '#0b0808'; g.beginPath(); g.arc(256, 256, R * 0.56, 0, 7); g.fill();
    const map = texture(cv), ball = new THREE.SphereGeometry(1, 48, 32), uv = ball.attributes.uv!, p = ball.attributes.position!;
    map.anisotropy = 8;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) > 0 ? 0.5 + p.getX(i) / 2 : 0.01, p.getZ(i) > 0 ? 0.5 + p.getY(i) / 2 : 0.01);
    const white = new THREE.MeshPhysicalMaterial({ map, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 0.55 }), shine = new THREE.MeshBasicMaterial({ color: 0xffffff }), dot = new THREE.CircleGeometry(1, 24);
    this.junk.push(map, ball, white, shine, dot);
    for (const side of [1, -1]) {
      const o = new THREE.Mesh(ball, white), e = this.eye;
      o.position.set(side * e.c[0], e.c[1], e.c[2]);
      o.scale.setScalar(e.r);
      o.receiveShadow = true;
      for (const [x, y, r] of [[0.17, 0.2, 0.095], [-0.15, -0.16, 0.04]] as V3[]) {
        const h = new THREE.Mesh(dot, shine);
        h.position.set(x, y, Math.sqrt(1 - x * x - y * y) + 0.012);
        h.lookAt(h.position.clone().multiplyScalar(2));
        h.scale.setScalar(r);
        o.add(h);
      }
      this.eyes.push(o);
      this.mesh.add(o);
    }
  }

  private teeth() {
    const make = (p: Pose, top: boolean) => {
      const out: number[] = [];
      for (let i = 0; i <= 28; i++) for (let j = 0; j <= 5; j++) {
        const k = (i / 28) * 2 - 1, a = Math.acos(clamp(k, -1, 1)), [x, y0] = this.edge(2, top ? a : -a, p), v = j / 5, y = top ? y0 + 0.05 - 0.17 * v * (1 - 0.35 * k * k) : y0 - 0.05 + 0.1 * v;
        const z = this.front(x * 0.97, clamp(y0, this.s.my - 0.3, this.s.my + 0.3))[2] - 0.075 - 0.1 * k * k - 0.03 * (Math.abs(v - 0.45) * 2) ** 2;
        out.push(x * 0.97, y, z);
      }
      return Float32Array.from(out);
    };
    const idx: number[] = [];
    for (let i = 0; i < 28; i++) for (let j = 0; j < 5; j++) { const o = i * 6 + j; idx.push(o, o + 1, o + 6, o + 1, o + 7, o + 6); }
    const poses = [REST, ...NAMES.map((m) => ({ ...REST, ...MORPHS[m] }))];
    this.add(new THREE.Mesh(this.geometry(poses.map((p) => make(p, true)), idx), new THREE.MeshPhysicalMaterial({ color: '#ffffff', emissive: '#3a3632', roughness: 0.22, clearcoat: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.5 })));
    // the tongue: a soft cushion lying on the lower lip's side
    const ball = new THREE.SphereGeometry(1, 28, 18), b = ball.attributes.position!;
    const tongue = (p: Pose) => { const [, l] = this.edge(2, -Math.PI / 2, p), out = new Float32Array(b.count * 3); for (let i = 0; i < b.count; i++) out.set([b.getX(i) * p.w * this.s.mouth * 0.62, l + 0.005 + b.getY(i) * 0.1, 0.72 + b.getZ(i) * 0.2], i * 3); return out; };
    this.add(new THREE.Mesh(this.geometry(poses.map(tongue), [...ball.index!.array]), new THREE.MeshPhysicalMaterial({ color: '#d4575a', roughness: 0.4, clearcoat: 0.3 })));
  }

  /** A soft rope laid on the skin through some points: brows and lashes. */
  private rope(pts: V3[], wide: (k: number) => number, high: number, out: number[]) {
    const A = 10, n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i]!, nx = this.normal(p, false), a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n - 1, i + 1)]!, t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), s = norm(cross(nx, t)), w = wide(i / (n - 1));
      for (let j = 0; j < A; j++) { const q = (j / A) * Math.PI * 2, c = Math.cos(q) * w, h = Math.sin(q) * w * high + w * high * 0.35; for (let k = 0; k < 3; k++) out.push(p[k]! + s[k]! * c + nx[k]! * h); }
    }
    return A;
  }
  private brows() {
    const T = this.t, N = 22, make = (p: Pose) => {
      const out: number[] = [];
      for (const side of [1, -1]) {
        const up = side > 0 ? p.browL : p.browR, pts: V3[] = [];
        for (let i = 0; i < N; i++) {
          const k = i / (N - 1), x = this.s.apart + mix(-0.25, 0.3, k) * (0.5 + 0.5 * this.s.eye), y = 0.07 + 0.16 * this.s.eye + 0.27 + T.browArch * (Math.sin(Math.PI * k ** 0.85) - 0.42 * k) - 0.045 * (1 - k) ** 2 + 0.1 * up + p.worry * mix(0.13, -0.07, k);
          pts.push(this.front(side * x, y, 0.95, false));
        }
        this.rope(pts, (k) => T.browThick * 0.075 * Math.sqrt(Math.max(0.01, 1 - Math.max(0, 1 - k / 0.13) ** 2)) * Math.min(1, 0.06 + (1 - k) * 2.4) ** 0.6, 0.55, out);
      }
      return Float32Array.from(out);
    };
    const idx = [...tube(N, 10, 0), ...tube(N, 10, N * 10)];
    const m = this.add(new THREE.Mesh(this.geometry([REST, ...NAMES.map((n) => ({ ...REST, ...MORPHS[n] }))].map(make), idx), new THREE.MeshStandardMaterial({ color: T.brow, roughness: 0.7, side: THREE.DoubleSide })));
    m.castShadow = true;
  }
  /** Lashes: a dark line along the upper lid that grows into a wing. */
  private lashes(sets: Float32Array[]) {
    const n = 52, half = n / 2, make = (p: Float32Array) => {
      const out: number[] = [];
      for (const f of [0, 1]) for (let i = 0; i <= half; i++) {
        const a = f ? half - i : i, o = (f * n * 13 + (a % n)) * 3, k = 1 - i / half; // k: 0 inner corner, 1 outer
        const x = p[o]!, y = p[o + 1]!, z = p[o + 2]!, e = this.eye, side = f ? -1 : 1, q = norm([x - side * e.c[0], y - e.c[1], z - e.c[2]]);
        const w = this.t.lashes * (0.02 + 0.075 * k ** 2.2), fan = 1;
        out.push(x + q[0] * 0.004, y + q[1] * 0.004 - 0.006, z + q[2] * 0.012);
        out.push(x + side * w * 0.55 * k + q[0] * 0.02, y + w * (0.75 + 0.35 * fan * k), z + 0.02 + w * 0.5);
      }
      return Float32Array.from(out);
    };
    const idx: number[] = [];
    for (const f of [0, 1]) for (let i = 0; i < half; i++) { const o = f * (half + 1) * 2 + i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    this.add(new THREE.Mesh(this.geometry(sets.map(make), idx), new THREE.MeshStandardMaterial({ color: '#160c0a', roughness: 0.8, side: THREE.DoubleSide })));
  }

  draw(mood: Mood, shut: number, talk: number) {
    const to = MOODS[mood] ?? {}, k = this.first ? 1 : 0.28;
    this.first = false;
    for (const m of NAMES) {
      let v = to[m] ?? 0;
      if (m === 'blinkL' || m === 'blinkR') v = Math.max(v, shut);
      if (m === 'open' && mood === 'talk') v = 0.1 + talk * 0.8;
      this.now[m]! += (v - this.now[m]!) * (m === 'open' || m.startsWith('blink') ? Math.max(k, 0.7) : k);
    }
    for (const o of this.morphed) NAMES.forEach((m, i) => (o.morphTargetInfluences![i] = this.now[m]!));
  }
  dispose() { for (const j of this.junk) j.dispose(); }
}

const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function tube(n: number, A: number, at: number) {
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < A; j++) { const a = at + i * A + j, b = at + i * A + ((j + 1) % A); idx.push(a, b, a + A, b, b + A, a + A); }
  for (const [r, s] of [[0, 1], [n - 1, -1]]) for (let j = 1; j < A - 1; j++) { const o = at + r! * A; idx.push(...(s! > 0 ? [o, o + j + 1, o + j] : [o, o + j, o + j + 1])); }
  return idx;
}

/** Soft skin: light passes a little way through, so the edge of a shadow turns warm. */
export function skinMaterial(tone: string, painted = false) {
  const c = new THREE.Color(tone), m = new THREE.MeshPhysicalMaterial({ color: painted ? 0xffffff : c, vertexColors: painted, roughness: 0.52, sheen: 0.35, sheenRoughness: 0.5, sheenColor: c.clone().lerp(new THREE.Color('#ff9a78'), 0.5), envMapIntensity: 0.7, ior: 1.4 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void RE_Direct_Skin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float nl = dot(geometryNormal, directLight.direction);
  vec3 wrap = clamp((nl + vec3(0.6, 0.32, 0.22)) / (1.0 + vec3(0.6, 0.32, 0.22)), 0.0, 1.0);
  reflectedLight.directDiffuse += max(wrap * wrap - max(nl, 0.0), 0.0) * directLight.color * BRDF_Lambert(material.diffuseColor);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin`);
  };
  m.customProgramCacheKey = () => 'film-skin';
  return m;
}
