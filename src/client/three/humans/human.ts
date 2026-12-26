/** A human head for the androids: shaped from its recipe, painted, with a face that can blink, smile, talk and kiss. */
import * as THREE from 'three';
import { clamp, mix, smooth, texture } from '../podium/kit';
import type { Mood } from '../avatars/face';
import { SKULL } from '../avatars/hair';
import { headData, type HeadData, type PartName } from './data';
import { hairMesh, humanHair } from './hair';
import type { Look } from '../../../shared/avatars';
import { looksFor, type Looks } from './looks';
import { flat, paintEye, paintFace, paintLashes } from './paint';
import type { Person, Style } from './people';

type V3 = [number, number, number];
const MORPHS = ['blinkR', 'blinkL', 'smile', 'open', 'kiss', 'frown', 'browR', 'browL', 'worry', 'squint', 'teeth'] as const;
type Morph = (typeof MORPHS)[number];
export const UNITS: Record<Morph, Record<string, number>> = {
  blinkR: { 'eye-left-closure': 1 }, // the source's left is the viewer's
  blinkL: { 'eye-right-closure': 1 },
  smile: { 'mouth-corner-puller': 0.85, 'mouth-retraction': 0.45 },
  open: { 'mouth-open': 1 },
  kiss: { 'mouth-pursing': 0.85, 'mouth-eversion': 0.5 },
  frown: { 'mouth-depression': 0.9 },
  browR: { 'eyebrows-left-up': 1 },
  browL: { 'eyebrows-right-up': 1 },
  worry: { 'eyebrows-left-inner-up': 1, 'eyebrows-right-inner-up': 1 },
  squint: { 'eye-left-slit': 0.5, 'eye-right-slit': 0.5 },
  teeth: { 'mouth-upward-retraction': 0.7, 'mouth-parling': 0.5 },
};
const MOODS: Record<Mood, Partial<Record<Morph, number>>> = {
  smile: { smile: 0.58, browL: 0.28, browR: 0.28 },
  grin: { smile: 0.62, open: 0.05, teeth: 0.55, squint: 0.4, browL: 0.5 },
  wink: { smile: 0.65, blinkR: 1, browL: 0.35 },
  kiss: { kiss: 1, browL: 0.3, browR: 0.3 },
  sad: { frown: 0.8, worry: 1 },
  talk: { smile: 0.5, browL: 0.35 },
};


/** The animated-film look, in two steps: sculpted targets first (small nose, soft jaw), then larger eyes. */
const TOON = {
  her: { 'nose-point-up': 0.35, 'chin-width-decr': 0.6, 'eye-bag-decr': 0.5, 'eyebrows-angle-up': 0.75, 'eyebrows-trans-up': 0.4, 'mouth-angles-up': 0.35, 'mouth-scale-horiz-decr': 0.4 },
  him: { 'eye-bag-decr': 0.5, 'eyebrows-angle-up': 0.6, 'eyebrows-trans-up': 0.3, 'mouth-angles-up': 0.35 },
} as Record<'her' | 'him', Record<string, number>>;
/** The realistic look at rest: open eyes, friendly brows and mouth. */
const REAL: Record<'her' | 'him', Record<string, number>> = {
  her: { 'eyebrows-angle-up': 0.75, 'eyebrows-trans-up': 0.25, 'eye-height2-incr': 0.4, 'mouth-angles-up': 0.35, 'eye-bag-decr': 0.4, 'chin-width-decr': 0.3, 'mouth-scale-horiz-decr': 0.2 },
  him: { 'eyebrows-angle-up': 0.6, 'eye-height2-incr': 0.25, 'mouth-angles-up': 0.35, 'eye-bag-decr': 0.3 },
};
/** decimetres each eye moves outwards to make room */
const WIDE = { toon: 0.045, real: 0.018 };
const BIG = { toon: { her: 1.48, him: 1.38 }, real: { her: 1.16, him: 1.08 } };
/** For every point: how far it moves (x, y, z) and how much larger its expressions get. Set at the features, then spread softly over the rest of the face. */
function stylise(d: HeadData, p: Float32Array, eyes: [V3, V3], nose: V3, mouth: V3, she: boolean, style: Style) {
  const toon = style === 'toon', APART = WIDE[style], E = BIG[style][she ? 'her' : 'him'], N = toon ? (she ? 0.68 : 0.82) : she ? 0.84 : 0.94, n = d.info.n, skin = d.info.parts.skin.verts[1];
  const f = new Float32Array(n * 4), held = new Uint8Array(n);
  const root: V3 = [0, nose[1] + 0.14, nose[2] - 0.3], chinY = mouth[1] - (she ? 0.52 : 0.6);
  for (let i = 0; i < n; i++) {
    const x = p[i * 3]!, y = p[i * 3 + 1]!, z = p[i * 3 + 2]!, side = Math.sign(x) || 1;
    const c = eyes[x > 0 === eyes[0][0] > 0 ? 0 : 1], lash = i >= skin;
    const set = (dx: number, dy: number, dz: number, k = 1) => { f.set([dx, dy, dz, k], i * 4); held[i] = 1; };
    const eye = Math.hypot(x - c[0], (y - c[1]) * (y < c[1] ? 1.75 : 1.35), z - c[2]);
    if (lash ? y > mouth[1] + 0.3 : eye < 0.19 && Math.abs(x) > 0.1) set((x - c[0]) * (E - 1) + side * APART, (y - c[1]) * (E - 1), (z - c[2]) * (E - 1) - 0.03 * (toon ? 1 : 0.4), E);
    else if (lash || Math.hypot(x, (y - mouth[1]) * 1.5, z - mouth[2]) < 0.27 || (Math.abs(x) < 0.4 && Math.abs(y - mouth[1]) < 0.2 && z < mouth[2] - 0.14 && z > 0.5)) set(x * -0.1, 0.02 + (y - mouth[1]) * -0.02, 0.0, 1);
    else if (Math.abs(x) < 0.17 && y > nose[1] - 0.13 && y < nose[1] + 0.2 && z > nose[2] - 0.3) set((x - root[0]) * (N - 1), (y - root[1]) * (N - 1), (z - root[2]) * (N - 1));
    else if (z < 0.45 || y > c[1] + 0.95 || y < chinY - 0.35) set(0, 0, 0);
    else if (y < chinY + 0.06 && Math.abs(x) < 0.16 && z > 0.9) set(x * (she ? -0.15 : 0.1), she ? 0.1 : 0.0, she ? -0.03 : 0.02);
    else if (Math.abs(Math.abs(x) - 0.5) < 0.09 && Math.abs(y - nose[1]) < 0.09) set(side * 0.02, 0.02, 0.035);
    f[i * 4 + 3] = f[i * 4 + 3] || 1;
  }
  const near: Set<number>[] = Array.from({ length: skin }, () => new Set());
  for (let t = 0; t < d.info.parts.skin.index[1]; t += 3) for (let a = 0; a < 3; a++) { const i = d.index[t + a]!, j = d.index[t + ((a + 1) % 3)]!; near[i]!.add(j); near[j]!.add(i); }
  const ring = near.map((s) => [...s]);
  const relax = (times: number, all: boolean, amount: number) => {
    for (let k = 0; k < times; k++)
      for (let i = 0; i < skin; i++) {
        if (held[i] && !all) continue;
        const r = ring[i]!;
        for (let j = 0; j < 4; j++) { let v = 0; for (const q of r) v += f[q * 4 + j]!; f[i * 4 + j]! += (v / r.length - f[i * 4 + j]!) * amount; }
      }
  };
  relax(260, false, 1);
  const eyesKept = held.map((h, i) => (h && f[i * 4 + 3]! > 1.2 ? 1 : 0));
  held.set(eyesKept);
  relax(70, false, 0.6);
  // folds and hollows ironed out, away from the lids, the lips and the nose
  const q = new Float32Array(skin * 3);
  for (let i = 0; i < skin * 3; i++) q[i] = p[i]! + f[((i / 3) | 0) * 4 + (i % 3)]!;
  const was = q.slice();
  for (let k = 0; k < (toon ? (she ? 12 : 6) : she ? 2 : 0); k++)
    for (let i = 0; i < skin; i++) {
      const x = p[i * 3]!, y = p[i * 3 + 1]!, z = p[i * 3 + 2]!, c = eyes[x > 0 === eyes[0][0] > 0 ? 0 : 1];
      if (held[i] || z < 0.6 || y > c[1] + 0.9 || Math.hypot(x * 0.8, (y - mouth[1]) * 1.1, z - mouth[2]) < 0.36 || (Math.abs(x) < 0.21 && y > nose[1] - 0.14)) continue;
      if (Math.hypot(x - c[0], (y - c[1]) * 1.3, z - c[2]) < 0.22) continue;
      const r = ring[i]!;
      for (let j = 0; j < 3; j++) { let v = 0; for (const o of r) v += q[o * 3 + j]!; q[i * 3 + j]! += (v / r.length - q[i * 3 + j]!) * 0.5; }
    }
  // no skin may sink into the larger eyeballs
  const R = 0.147 * E;
  for (let i = 0; i < skin; i++) {
    const c = eyes[p[i * 3]! > 0 === eyes[0][0] > 0 ? 0 : 1], ex = c[0] + Math.sign(c[0]) * APART, ez = c[2] - 0.03 * (toon ? 1 : 0.4);
    const dx = q[i * 3]! - ex, dy = q[i * 3 + 1]! - c[1], dz = q[i * 3 + 2]! - ez, l = Math.hypot(dx, dy, dz);
    if (dz < 0 || l >= R || held[i]) continue;
    q[i * 3] = ex + (dx * R) / l; q[i * 3 + 1] = c[1] + (dy * R) / l; q[i * 3 + 2] = ez + (dz * R) / l;
  }
  for (let i = 0; i < skin * 3; i++) f[((i / 3) | 0) * 4 + (i % 3)]! += q[i]! - was[i]!;
  return f;
}

function centre(d: HeadData, p: Float32Array, part: PartName): { c: V3; r: number } {
  const [a, n] = d.info.parts[part].verts, lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = a; i < a + n; i++) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j]!, p[i * 3 + j]!); hi[j] = Math.max(hi[j]!, p[i * 3 + j]!); }
  return { c: lo.map((v, j) => (v + hi[j]!) / 2) as V3, r: (hi[0]! - lo[0]! + hi[1]! - lo[1]!) / 4 };
}

function normals(d: HeadData, p: Float32Array) {
  const n = new Float32Array(p.length), ix = d.index;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t]! * 3, b = ix[t + 1]! * 3, c = ix[t + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i]! += nx; n[i + 1]! += ny; n[i + 2]! += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1; n[i]! /= l; n[i + 1]! /= l; n[i + 2]! /= l; }
  return n;
}

export class Human {
  mesh = new THREE.Group();
  private morphed: THREE.Mesh[] = [];
  private now: Record<Morph, number>;
  private first = true;
  private junk: { dispose(): void }[] = [];

  static async make(who: Person, she: boolean, style: Style) {
    return new Human(who, she, style, await looksFor(who, she));
  }
  private locks: THREE.Object3D[] | null = null;

  private constructor(readonly who: Person, she: boolean, readonly style: Style, looks?: Looks) {
    const d = headData(), sex = she ? 'female' : 'male', races = ['african', 'asian', 'caucasian'] as const;
    this.now = Object.fromEntries(MORPHS.map((m) => [m, 0])) as Record<Morph, number>;
    const shaped = d.base.slice();
    races.forEach((r, i) => who.mix[i] && d.add(shaped, `${r}-${sex}`, who.mix[i]!));
    d.add(shaped, `ideal-${sex}`, 1);
    const shape = { ...who.shape };
    for (const [t, k] of Object.entries((style === 'toon' ? TOON : REAL)[she ? 'her' : 'him'])) shape[t] = (shape[t] ?? 0) + k;
    for (const [t, k] of Object.entries(shape)) d.add(shaped, t, k);

    const el = centre(d, shaped, 'eyeL'), er = centre(d, shaped, 'eyeR');
    const mk = d.info.marks, at = (i: number): V3 => [shaped[i * 3]!, shaped[i * 3 + 1]!, shaped[i * 3 + 2]!];
    const lip = at(mk.lipU[0]!), mouth: V3 = [0, lip[1] - 0.08, lip[2]];
    // the tip of the nose: the point furthest forward between eyes and mouth
    let nose: V3 = [0, 0, -9];
    for (let i = 0; i < d.info.parts.skin.verts[1]; i++) { const q = at(i); if (Math.abs(q[0]) < 0.02 && q[1] > lip[1] + 0.05 && q[1] < el.c[1] && q[2] > nose[2]) nose = q; }
    const toon = style === 'toon', field = stylise(d, shaped, [el.c, er.c], nose, mouth, she, style);
    const bend = (p: Float32Array) => {
      if (field) for (let i = 0; i < d.info.n; i++) for (let j = 0; j < 3; j++) { const o = i * 3 + j; p[o] = shaped[o]! + field[i * 4 + j]! + (p[o]! - shaped[o]!) * field[i * 4 + 3]!; }
    };

    const pos = shaped.slice();
    bend(pos);
    // fitted to the skull that hats and hair are made for
    let crown = -9;
    const skinN = d.info.parts.skin.verts[1];
    for (let i = 0; i < skinN; i++) crown = Math.max(crown, pos[i * 3 + 1]!);
    let w = 0, z0 = 9, z1 = -9;
    for (let i = 0; i < skinN; i++) if (Math.abs(pos[i * 3 + 1]! - (crown - 0.6)) < 0.07) { w = Math.max(w, Math.abs(pos[i * 3]!)); z0 = Math.min(z0, pos[i * 3 + 2]!); z1 = Math.max(z1, pos[i * 3 + 2]!); }
    const slice = Math.sqrt(1 - ((SKULL.ry - 0.06) / SKULL.ry) ** 2);
    const S = 0.5 * ((SKULL.rx * slice) / w + (2 * SKULL.rz * slice) / (z1 - z0));
    const oy = SKULL.y + SKULL.ry - crown * S - 0.002, oz = SKULL.z - ((z0 + z1) / 2) * S;
    const metres = (p: Float32Array) => {
      for (let i = 0; i < p.length; i += 3) {
        p[i]! *= S; p[i + 1] = p[i + 1]! * S + oy; p[i + 2] = p[i + 2]! * S + oz;
        // the neck slips into the collar
        const y = p[i + 1]!, k = clamp((1.57 - y) / 0.05) * smooth(clamp((0.95 - d.base[i + 2]!) / 0.22)); // not the chin
        if (k > 0 && i < skinN * 3) {
          const r = Math.hypot(p[i]!, p[i + 2]! + 0.03), max = (she ? 0.056 : 0.068) * (toon ? 0.8 : 1);
          if (r > max) { const to = mix(1, max / r, k); p[i]! *= to; p[i + 2] = (p[i + 2]! + 0.03) * to - 0.03; }
          p[i + 1] = y - 0.07 * k * k;
        }
      }
      return p;
    };
    metres(pos);
    if (looks?.hair) this.locks = hairMesh(looks.hair, shaped, (x, y, z) => [x * S, y * S + oy, z * S + oz], who);
    const nor = normals(d, pos);
    const race = races[who.mix.indexOf(Math.max(...who.mix))]!;
    const moves = MORPHS.map((m) => {
      const q = shaped.slice();
      for (const [u, k] of Object.entries(UNITS[m])) d.add(q, `x-${race}-${u}`, k);
      bend(q);
      // pursed lips hide the teeth and the tongue
      if (m === 'kiss') for (const part of ['teeth', 'tongue'] as const) { const [a, k] = d.info.parts[part].verts; for (let i = a; i < a + k; i++) q[i * 3 + 2]! -= 0.45; }
      metres(q);
      const n = normals(d, q);
      for (let i = 0; i < q.length; i++) { q[i]! -= pos[i]!; n[i]! -= nor[i]!; }
      return { p: q, n };
    });

    const part = (name: PartName, mat: THREE.Material, uv: (i: number) => [number, number]) => {
      const { index: [a, n], verts: [v0, vn] } = d.info.parts[name];
      const g = new THREE.BufferGeometry(), cut = (x: Float32Array) => new THREE.BufferAttribute(x.slice(v0 * 3, (v0 + vn) * 3), 3);
      g.setAttribute('position', cut(pos));
      g.setAttribute('normal', cut(nor));
      const u = new Float32Array(vn * 2);
      for (let i = 0; i < vn; i++) u.set(uv(v0 + i), i * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
      g.setIndex(Array.from(d.index.subarray(a, a + n), (i) => i - v0));
      g.morphTargetsRelative = true;
      g.morphAttributes.position = moves.map((m) => cut(m.p));
      g.morphAttributes.normal = moves.map((m) => cut(m.n));
      const o = new THREE.Mesh(g, mat);
      this.morphed.push(o);
      this.mesh.add(o);
      this.junk.push(g, mat);
      return o;
    };

    const art = paintFace(who, she, style, looks);
    const color = texture(art.color), bump = texture(art.bump, false), rough = texture(art.rough, false);
    const tone = new THREE.Color(who.skin);
    const skin = new THREE.MeshPhysicalMaterial({
      map: color, bumpMap: bump, bumpScale: toon ? 0 : 0.35, roughnessMap: rough, roughness: toon ? 0.92 : 0.86, metalness: 0, sheen: 0.18, sheenRoughness: 0.45, sheenColor: tone.clone().lerp(new THREE.Color('#ff8a6a'), 0.4), envMapIntensity: 0.75, ior: 1.42,
    });
    // light passes a little way through skin: the edge of a shadow turns red instead of grey
    skin.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
void RE_Direct_Skin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float nl = dot(geometryNormal, directLight.direction);
  vec3 wrap = clamp((nl + vec3(0.3, 0.14, 0.09)) / (1.0 + vec3(0.3, 0.14, 0.09)), 0.0, 1.0);
  reflectedLight.directDiffuse += max(wrap * wrap - max(nl, 0.0), 0.0) * directLight.color * BRDF_Lambert(material.diffuseColor);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin`);
    };
    skin.customProgramCacheKey = () => 'human-skin';
    this.junk.push(color, bump, rough);
    const b = d.base;
    const face = part('skin', skin, (i) => flat(b[i * 3]!, b[i * 3 + 1]!, b[i * 3 + 2]!));
    face.castShadow = face.receiveShadow = true;
    part('teeth', new THREE.MeshPhysicalMaterial({ color: toon ? '#f7f1e6' : '#cfc4b4', roughness: 0.3, clearcoat: 0.5, envMapIntensity: 0.5 }), () => [0, 0]);
    part('tongue', new THREE.MeshPhysicalMaterial({ color: '#b04a4c', roughness: 0.45 }), () => [0, 0]);
    // each lash card runs from the lid (0) to its tips (1)
    const [l0, ln] = d.info.parts.lashes.verts, reach = new Float32Array(ln * 2);
    for (let i = 0; i < ln; i++) {
      const x = b[(l0 + i) * 3]!, up = b[(l0 + i) * 3 + 1]! > el.c[1] + (b[l0 * 3 + 1]! - shaped[l0 * 3 + 1]!);
      const far = (j: number) => b[j * 3 + 2]! * 0.8 + (up ? 0.8 : -0.8) * b[j * 3 + 1]!;
      let lo = 99, hi = -99;
      for (let j = l0; j < l0 + ln; j++) {
        if (Math.abs(b[j * 3]! - x) > 0.026 || (b[j * 3 + 1]! > el.c[1] + (b[l0 * 3 + 1]! - shaped[l0 * 3 + 1]!)) !== up) continue;
        lo = Math.min(lo, far(j)); hi = Math.max(hi, far(j));
      }
      reach.set(!up && toon ? [0, 0.999] : [Math.abs(x) * 2.2, ((far(l0 + i) - lo) / Math.max(1e-4, hi - lo)) * (up ? 1 : 2.1)], i * 2);
    }
    const hairs = texture(paintLashes(she, style), false);
    hairs.wrapS = THREE.RepeatWrapping;
    this.junk.push(hairs);
    part('lashes', new THREE.MeshStandardMaterial({ color: she ? '#0d0706' : '#2a1c16', roughness: 0.9, side: THREE.DoubleSide, transparent: true, depthWrite: false, alphaMap: hairs }), (i) => [reach[(i - l0) * 2]!, reach[(i - l0) * 2 + 1]!]);

    const eye = texture(paintEye(who.eyes, style, style === 'real' ? looks?.iris : undefined));
    this.junk.push(eye);
    const em = new THREE.MeshPhysicalMaterial({ map: eye, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.9 });
    const ball = new THREE.SphereGeometry(1, 48, 32).rotateX(Math.PI / 2);
    const shine = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: toon ? 0.95 : 0.7 }), dot = new THREE.CircleGeometry(1, 20);
    this.junk.push(em, ball, shine, dot);
    for (const e of [el, er]) {
      const o = new THREE.Mesh(ball, em), r = e.r * S * BIG[style][she ? 'her' : 'him'], out = WIDE[style];
      o.position.set((e.c[0] + Math.sign(e.c[0]) * out) * S, e.c[1] * S + oy, (e.c[2] - 0.03 * (toon ? 1 : 0.4)) * S + oz);
      o.scale.setScalar(r * 0.985);
      o.receiveShadow = true;
      for (const [x, y, k] of toon ? [[0.2, 0.24, 0.115], [-0.16, -0.2, 0.05]] : [[0.13, 0.17, 0.05]]) {
        const h = new THREE.Mesh(dot, shine);
        h.position.set(x!, y!, Math.sqrt(1 - x! * x! - y! * y!) + 0.012);
        h.lookAt(h.position.clone().multiplyScalar(2));
        h.scale.setScalar(k!);
        o.add(h);
      }
      this.mesh.add(o);
    }
    this.mouthAt = new THREE.Vector3(0, mouth[1] * S + oy, mouth[2] * S + oz);
    this.draw('smile', 0, 0);
  }
  mouthAt: THREE.Vector3;

  hair() {
    return this.locks ? [...this.locks, ...humanHair(this.who, this.style, true)] : humanHair(this.who, this.style);
  }

  /** What changes in the android's outfit: its bare parts become skin, painted beards replace the solid ones. */
  look(l: Look): Partial<Look> {
    const no = this.who.without ?? [];
    return { shell: this.who.skin, hair: 'none', beard: undefined, metal: 0, hat: l.hat && no.includes(l.hat) ? undefined : l.hat, extras: l.extras?.filter((x) => !no.includes(x)) };
  }

  draw(mood: Mood, shut: number, talk: number) {
    const to = MOODS[mood] ?? {}, k = this.first ? 1 : 0.28;
    this.first = false;
    for (const m of MORPHS) {
      let v = to[m] ?? 0;
      if (m === 'blinkL' || m === 'blinkR') v = Math.max(v, shut);
      if (m === 'open' && mood === 'talk') v = 0.06 + talk * 0.5;
      const fast = m === 'open' || m.startsWith('blink');
      this.now[m] += (v - this.now[m]) * (fast ? Math.max(k, 0.7) : k);
    }
    for (const o of this.morphed) MORPHS.forEach((m, i) => (o.morphTargetInfluences![i] = this.now[m]));
  }

  dispose() {
    for (const j of this.junk) j.dispose();
  }
}
