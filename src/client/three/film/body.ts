/**
 * The dressed body of the film-style people, all our own: modelled standing with the arms out, on the joints of the walking
 * figure, then tied to its skeleton. Whatever the figure does, the clothes and the hands follow.
 */
import * as THREE from 'three';
import { clamp, smooth } from '../podium/kit';
import { bar, egg, smin, solid, type Field, type V3 } from './solid';
import { skinMaterial } from './head';
import { bandGeometry, collarGeometry, cotton, cut, knit, pinGeometry, gold, type Ring, type Suit } from './clothes';

export interface Build { chest: number; waist: number; hip: number; neck: number; bust: number; arm: number; leg: number; hand: number }
export interface Outfit { top: 'sweater' | 'rollneck'; color: string; shirt?: string; legs: string; shoes: string; suit: Suit }

const s01 = (v: number, a: number, b: number) => smooth(clamp((v - a) / (b - a)));
const ARM: V3 = [0.152, 1.438, -0.05], ELBOW = 0.43, WRIST = 0.713;
/** joints of each finger: x of the four joints, height, depth */
const FINGERS: [string, number[], number, number, number][] = [
  ['Index', [0.804, 0.841, 0.87, 0.892], 1.434, -0.026, 1], ['Middle', [0.809, 0.846, 0.875, 0.899], 1.438, -0.05, 1.03],
  ['Ring', [0.804, 0.836, 0.865, 0.889], 1.437, -0.071, 0.98], ['Pinky', [0.794, 0.826, 0.85, 0.868], 1.433, -0.091, 0.86],
];
const THUMB: V3[] = [[0.738, 1.422, -0.023], [0.77, 1.403, -0.005], [0.797, 1.388, 0.011], [0.812, 1.379, 0.02]];

/** Which bones carry a point, and how much. */
export function weights(x: number, y: number, z: number): [string, number][] {
  const side = x >= 0 ? 'Left' : 'Right', ax = Math.abs(x), out: [string, number][] = [];
  const put = (n: string, w: number) => { if (w > 0.002) out.push([n, w]); };
  const arm = y > 1.2 ? s01(ax, 0.085, 0.215) * s01(y, 1.24, 1.36) : 0;
  if (ax > 0.215 && y > 1.25) {
    const fore = s01(ax, ELBOW - 0.045, ELBOW + 0.045), hand = s01(ax, WRIST - 0.03, WRIST + 0.02);
    put(side + 'Arm', 1 - fore); put(side + 'ForeArm', fore * (1 - hand));
    if (hand <= 0) return out;
    if (ax < 0.728) { put(side + 'Hand', hand); return out; }
    const thumb = bar(ax, y, z, THUMB[0]!, THUMB[1]!, 0, 0), t2 = bar(ax, y, z, THUMB[1]!, THUMB[3]!, 0, 0);
    let best = FINGERS[0]!, d = 9;
    for (const f of FINGERS) { const e = Math.abs(z - f[3]); if (e < d) { d = e; best = f; } }
    if (Math.min(thumb, t2) < 0.0135 && z > -0.012 - (ax - 0.79) * 0.4 && ax < 0.835 && y < 1.425) {
      const a = s01(ax, 0.735, 0.752), b = s01(ax, 0.763, 0.779), c = s01(ax, 0.79, 0.803);
      put(side + 'Hand', hand * (1 - a)); put(side + 'HandThumb1', hand * a * (1 - b)); put(side + 'HandThumb2', hand * a * b * (1 - c)); put(side + 'HandThumb3', hand * a * b * c);
      return out;
    }
    const J = best[1], a = s01(ax, J[0]! - 0.012, J[0]! + 0.008), b = s01(ax, J[1]! - 0.008, J[1]! + 0.008), c = s01(ax, J[2]! - 0.007, J[2]! + 0.007), n = side + 'Hand' + best[0];
    put(side + 'Hand', hand * (1 - a)); put(n + '1', hand * a * (1 - b)); put(n + '2', hand * a * b * (1 - c)); put(n + '3', hand * a * b * c);
    return out;
  }
  if (y > 0.98) {
    // trunk, neck, and the slope of the shoulder
    const k = 1 - arm, a = s01(y, 1.05, 1.18), b = s01(y, 1.18, 1.29), c = s01(y, 1.28, 1.39), n = s01(y, 1.47, 1.55) * (1 - s01(ax, 0.07, 0.11)), h = s01(y, 1.56, 1.62);
    put('Hips', k * (1 - a)); put('Spine', k * a * (1 - b)); put('Spine1', k * a * b * (1 - c)); put('Spine2', k * a * b * c * (1 - n)); put('Neck', k * a * b * c * n * (1 - h)); put('Head', k * a * b * c * n * h);
    if (arm > 0) { const far = s01(ax, 0.12, 0.215); put(side + 'Shoulder', arm * (1 - far)); put(side + 'Arm', arm * far); }
    return out;
  }
  const leg = s01(1.0 - y, 0, 0.17), l = s01(x, -0.035, 0.035), knee = s01(0.529 - y, -0.06, 0.06), foot = s01(0.12 - y, -0.03, 0.03), toe = s01(z, 0.065, 0.105) * foot;
  put('Hips', 1 - leg);
  for (const [n, w] of [['Left', l], ['Right', 1 - l]] as const) { const q = w * leg; put(n + 'UpLeg', q * (1 - knee)); put(n + 'Leg', q * knee * (1 - foot)); put(n + 'Foot', q * knee * foot * (1 - toe)); put(n + 'ToeBase', q * knee * toe); }
  return out;
}

/** Shoulders, chest, waist and sleeves, `fat` metres outside the skin. */
function torso(b: Build, fat: number, sleeve = 0.7): Field {
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = egg(x, y, z, [0, 1.29, -0.012], [b.chest + fat, 0.17 + fat, 0.112 + fat]);
    d = smin(d, egg(x, y, z, [0, 1.13, 0.0], [b.waist + fat, 0.2 + fat, 0.098 + fat]), 0.09);
    d = smin(d, egg(x, y, z, [0, 1.0, 0.0], [b.hip + fat, 0.13 + fat, 0.112 + fat]), 0.08);
    d = smin(d, bar(x, y, z, [0, 1.38, -0.05], [0, 1.465, -0.045], 0.05 + fat, 0.045 + fat), 0.07);
    if (b.bust) d = smin(d, egg(ax, y, z, [0.062, 1.28, 0.07], [0.058 + fat, 0.06 + fat, 0.042 + fat]), 0.06);
    d = smin(d, bar(ax, y, z, [0, 1.435, -0.04], ARM, 0.045 + fat, b.arm + fat), 0.05);
    d = smin(d, bar(ax, y, z, ARM, [ELBOW, 1.438, -0.05], b.arm + fat, b.arm * 0.86 + fat), 0.035);
    d = Math.min(d, bar(ax, y, z, [ELBOW, 1.438, -0.05], [sleeve, 1.438, -0.05], b.arm * 0.86 + fat, b.arm * 0.7 + fat));
    // a soft gathered cuff
    d = Math.min(d, bar(ax, y, z, [sleeve - 0.035, 1.438, -0.05], [sleeve, 1.438, -0.05], b.arm * 0.74 + fat, b.arm * 0.74 + fat));
    return d;
  };
}
function legs(b: Build): Field {
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = egg(x, y, z, [0, 0.985, 0.0], [b.hip + 0.004, 0.13, 0.112]);
    const l = Math.min(smin(bar(ax, y, z, [0.084, 0.9, 0.002], [0.083, 0.52, 0.01], b.leg, b.leg * 0.74), bar(ax, y, z, [0.083, 0.52, 0.01], [0.082, 0.12, -0.018], b.leg * 0.74, b.leg * 0.66), 0.03), bar(ax, y, z, [0.082, 0.115, -0.018], [0.082, 0.135, -0.018], b.leg * 0.72, b.leg * 0.72));
    d = smin(d, l, 0.05);
    return Math.max(d, 0.085 - y);
  };
}
const shoe: Field = (x, y, z) => {
  const ax = Math.abs(x) - 0.084;
  let d = bar(ax, y, z, [0, 0.05, -0.045], [0.004, 0.034, 0.12], 0.045, 0.047);
  d = smin(d, bar(ax, y, z, [0, 0.05, -0.03], [0, 0.105, -0.026], 0.047, 0.041), 0.04);
  const sole = Math.max(bar(ax, 0, z, [0, 0, -0.048], [0.004, 0, 0.122], 0.05, 0.053), Math.abs(y - 0.012) - 0.016);
  return Math.max(Math.min(d, sole), -0.003 - y);
};
const hand = (k: number): Field => (x, y, z) => {
  let d = bar(x, y, z, [0.66, 1.438, -0.05], [0.735, 1.438, -0.05], 0.026 * k, 0.026 * k);
  d = smin(d, egg(x, y, z, [0.765, 1.436, -0.056], [0.052, 0.018 * k, 0.045 * k]), 0.025);
  let f = 9;
  for (const [, J, fy, fz, s] of FINGERS) f = Math.min(f, bar(x, y, z, [J[0]! - 0.02, fy, fz], [J[3]!, fy - 0.003, fz], 0.0122 * k * s, 0.0098 * k * s));
  f = Math.min(f, smin(bar(x, y, z, [0.735, 1.426, -0.03], THUMB[1]!, 0.017 * k, 0.0135 * k), bar(x, y, z, THUMB[1]!, THUMB[3]!, 0.0135 * k, 0.0108 * k), 0.01));
  return smin(d, f, 0.012);
};
const mirrored = (g: THREE.BufferGeometry) => {
  const o = g.clone(), p = o.attributes.position!, n = o.attributes.normal!, i = o.index!;
  for (let k = 0; k < p.count; k++) { p.setX(k, -p.getX(k)); n.setX(k, -n.getX(k)); }
  for (let k = 0; k < i.count; k += 3) { const t = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, t); }
  return o;
};
const paint = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => THREE.Color) => {
  const p = g.attributes.position!, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) f(p.getX(i), p.getY(i), p.getZ(i)).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
};

/** Everything below the head, as pieces in metres. */
export function bodyParts(b: Build, o: Outfit, skin: string): { g: THREE.BufferGeometry; m: THREE.Material }[] {
  const out: { g: THREE.BufferGeometry; m: THREE.Material }[] = [], add = (g: THREE.BufferGeometry, m: THREE.Material) => out.push({ g, m });
  const flesh = skinMaterial(skin), fat = 0.012, cloth = torso(b, fat), roll = o.top === 'rollneck';
  const k = roll ? 0.016 : 0.034, ring: Ring = { rx: b.neck + k, rz: b.neck + k - 0.003, z: roll ? -0.024 : -0.026, on: cloth };
  const body: Field = (x, y, z) => Math.max(cloth(x, y, z), 0.972 - y);
  add(solid(roll ? body : cut(body, ring), [-0.78, 0.95, -0.2], [0.78, 1.54, 0.18], 0.0105), knit(o.color));
  add(bandGeometry(ring, roll ? 0.036 : 0.0115, roll ? 0.011 : 0.0105, roll ? 0.004 : 0), knit(o.color));
  const bare = torso(b, -0.004);
  add(solid((x, y, z) => smin(bar(x, y, z, [0, 1.38, -0.035], [0, 1.635, -0.032], b.neck * 1.1, b.neck), bare(x, y, z), 0.06), [-0.12, 1.36, -0.15], [0.12, 1.635, 0.12], 0.009), flesh);
  if (!roll && o.shirt) add(collarGeometry(ring), cotton(o.shirt));
  const h = solid(hand(b.hand), [0.64, 1.35, -0.13], [0.93, 1.49, 0.05], 0.0055);
  add(h, flesh); add(mirrored(h), flesh);
  add(solid(legs(b), [-0.21, 0.07, -0.16], [0.21, 1.14, 0.16], 0.0115), new THREE.MeshPhysicalMaterial({ color: o.legs, roughness: 0.85, sheen: 0.3, sheenRoughness: 0.6, envMapIntensity: 0.6 }));
  const up = new THREE.Color(o.shoes), sole = new THREE.Color('#f4ead8');
  add(paint(solid(shoe, [-0.16, -0.02, -0.12], [0.16, 0.16, 0.2], 0.008), (_x, y) => (y < 0.027 ? sole : up)), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.25, envMapIntensity: 0.7 }));
  add(pinGeometry(torso(b, fat + 0.001), o.suit), gold());
  return out;
}

/** Ties the pieces to a figure's skeleton. `body` is any of its own skinned meshes, `toBind` turns metres into its numbers. */
export function tie(parts: { g: THREE.BufferGeometry; m: THREE.Material }[], body: THREE.SkinnedMesh, toBind: THREE.Matrix4) {
  const at = new Map(body.skeleton.bones.map((o, i) => [o.name.replace(/^mixamorig:?/, ''), i]));
  return parts.map(({ g, m }) => {
    const p = g.attributes.position!, si = new Uint16Array(p.count * 4), sw = new Float32Array(p.count * 4);
    g.setAttribute('bp', p.clone()); g.setAttribute('bn', g.attributes.normal!.clone());
    for (let i = 0; i < p.count; i++) {
      const w = weights(p.getX(i), p.getY(i), p.getZ(i)).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((q, v) => q + v[1], 0);
      w.forEach(([n, v], j) => { si[i * 4 + j] = at.get(n) ?? 0; sw[i * 4 + j] = v / sum; });
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.applyMatrix4(toBind);
    const s = new THREE.SkinnedMesh(g, m);
    s.frustumCulled = false; s.castShadow = s.receiveShadow = true;
    body.parent!.add(s);
    s.bind(body.skeleton, body.bindMatrix);
    return s;
  });
}
