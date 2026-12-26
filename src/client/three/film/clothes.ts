/** Clothes of the film-style people. Metres, facing +z, as on the skeleton. */
import * as THREE from 'three';
import { clamp, mix, smooth } from '../podium/kit';
import { bar, egg, smin, solid, type Field, type V3 } from './solid';

export interface Build { shoulder: number; chest: number; neck: number; bust: number; arm: number }
/** The trunk with the arms hanging, `fat` metres outside the skin. */
export function trunk(b: Build, fat: number) {
  const s = b.shoulder, r = b.arm + fat;
  return (x: number, y: number, z: number) => {
    const ax = Math.abs(x);
    let d = egg(x, y, z, [0, 1.26, 0], [b.chest + fat, 0.2 + fat, 0.112 + fat]);
    d = smin(d, egg(x, y, z, [0, 1.05, 0], [b.chest * 0.86 + fat, 0.25, 0.105 + fat]), 0.08);
    d = smin(d, bar(x, y, z, [0, 1.38, -0.055], [0, 1.465, -0.045], 0.05 + fat, 0.045 + fat), 0.07);
    if (b.bust) d = smin(d, egg(ax, y, z, [0.065, 1.285, 0.085], [0.06 + fat, 0.062 + fat, 0.042 + fat]), 0.06);
    d = smin(d, bar(ax, y, z, [0, 1.445, -0.02], [s, 1.378, -0.02], 0.045 + fat, r), 0.06);
    d = smin(d, bar(ax, y, z, [s, 1.375, -0.02], [s + 0.045, 1.1, -0.01], r, r * 0.86), 0.022);
    return d;
  };
}
/** The hole for the neck: a tilted ring. */
interface Ring { rx: number; rz: number; z: number; on: Field }
const ringAt = (r: Ring, a: number, k = 1): V3 => {
  // the band lies on the cloth, whatever the shoulders do
  const X = Math.sin(a) * r.rx, Z = r.z + Math.cos(a) * r.rz;
  let y = 1.56;
  for (let i = 0; i < 40; i++) y -= Math.min(0.01, r.on(X, y, Z)) * 0.8;
  return [X * k, y, r.z + Math.cos(a) * r.rz * k];
};

export function knit(color: string, size = 0.0085) {
  const c = new THREE.Color(color), m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.92, sheen: 0.45, sheenRoughness: 0.6, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.12), envMapIntensity: 0.6 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vKp; varying vec3 vKn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKp = position; vKn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vKp; varying vec3 vKn;
float stitch(vec2 p) { p /= ${size.toFixed(5)}; float x = abs(fract(p.x) - 0.5) * 2.0; return (0.5 - 0.5 * cos(6.28318 * x)) * (0.62 + 0.38 * cos(6.28318 * (p.y * 1.3 - x * 0.7))); }
float knitH() { vec3 n = abs(normalize(vKn)); float k = smoothstep(0.35, 0.75, n.x); return mix(stitch(vKp.xy), stitch(vKp.zy), k); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float h = knitH(), far = clamp(1.6 - fwidth(vKp.y) / ${size.toFixed(5)} * 3.0, 0.0, 1.0); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * 0.0007 * far; normal = normalize(abs(det) * normal - g); diffuseColor.rgb *= mix(1.0, 0.8 + 0.3 * h, far); }`);
  };
  m.customProgramCacheKey = () => 'knit' + size;
  return m;
}
export const cotton = (color: string) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.8, sheen: 0.3, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide, envMapIntensity: 0.6 });

function cut(f: Field, r: Ring): Field {
  return (x, y, z) => Math.max(f(x, y, z), y > 1.33 ? (0.94 - Math.hypot(x / r.rx, (z - r.z) / r.rz)) * r.rx : -1);
}
function mesh(g: THREE.BufferGeometry, m: THREE.Material) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; }
/** A ribbed band round the neck. */
function band(r: Ring, high: number, thick: number, m: THREE.Material, lean = 0) {
  const N = 220, A = 14, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, rib = 1 + 0.16 * Math.cos(a * 55), p = ringAt(r, a), sx = Math.sin(a), cz = Math.cos(a);
    for (let j = 0; j <= A; j++) {
      const q = (j / A) * Math.PI * 2, o = Math.cos(q) * thick * rib, y = Math.sin(q) * high;
      const out = o - lean * (Math.sin(q) * 0.5 + 0.5);
      pos.push(p[0] + sx * out, p[1] + y, p[2] + cz * out);
      if (i < N && j < A) { const v = i * (A + 1) + j; idx.push(v, v + 1, v + A + 1, v + 1, v + A + 2, v + A + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  m.side = THREE.DoubleSide;
  return mesh(g, m);
}
/** A folded shirt collar, open at the front. */
function collar(r: Ring, m: THREE.Material) {
  const N = 90, M = 16, pos: number[] = [], idx: number[] = [], gap = 0.13, front = ringAt(r, 0)[1], back = Math.max(ringAt(r, 1.57)[1], ringAt(r, 2.2)[1]) + 0.004;
  for (const face of [0, 1]) for (let i = 0; i <= N; i++) {
    const k = i / N, a = gap + k * (Math.PI * 2 - gap * 2), near = Math.exp(-((Math.min(k, 1 - k) / 0.07) ** 1.4)), sgn = k < 0.5 ? 1 : -1;
    for (let j = 0; j <= M; j++) {
      const t = j / M, up = clamp(t / 0.42), dn = clamp((t - 0.42) / 0.58), T = face ? 0.0035 : 0;
      const top = 0.044 - 0.014 * near, low = -0.004 - 0.018 * near, bend = Math.sin(clamp((t - 0.3) / 0.24) * Math.PI) * 0.004;
      const y = t < 0.42 ? mix(-0.03, top, up) : mix(top, low, dn), out = (t < 0.42 ? 0 : 0.008 * smooth(dn * 2.4) + 0.006 * dn) + T * (t < 0.42 ? -1 : 1);
      const p = [Math.sin(a) * r.rx * 0.8, mix(back, front, (0.5 + 0.5 * Math.cos(a)) ** 1.5), r.z + Math.cos(a) * r.rz * 0.8];
      pos.push(p[0]! + Math.sin(a) * out + sgn * near * dn * 0.01, p[1]! + y + bend, p[2]! + Math.cos(a) * out + near * dn * 0.006);
      if (i < N && j < M) { const v = face * (N + 1) * (M + 1) + i * (M + 1) + j; idx.push(v, v + 1, v + M + 1, v + 1, v + M + 2, v + M + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return mesh(g, m);
}

const LO: V3 = [-0.33, 1.02, -0.19], HI: V3 = [0.33, 1.52, 0.2];
export function neck(b: Build, m: THREE.Material) {
  const f = (x: number, y: number, z: number) => smin(bar(x, y, z, [0, 1.38, -0.025], [0, 1.63, -0.03], b.neck * 1.1, b.neck), trunk(b, -0.004)(x, y, z), 0.07);
  return mesh(solid(f, [-0.2, 1.3, -0.16], [0.2, 1.64, 0.18], 0.0085), m);
}
export function sweater(b: Build, color: string, shirt?: string) {
  const g = new THREE.Group(), r: Ring = { rx: b.neck + 0.034, rz: b.neck + 0.031, z: -0.018, on: trunk(b, 0.012) };
  g.add(mesh(solid(cut(r.on, r), LO, HI, 0.0085), knit(color)));
  g.add(band(r, 0.0115, 0.0105, knit(color)));
  if (shirt) {
    const m = cotton(shirt);
    g.add(collar(r, m));
    // the shirt itself, seen below the collar
    const f = trunk(b, 0.004), open = (x: number, y: number, z: number) => Math.max(f(x, y, z), z > 0 ? -(Math.abs(x) - Math.max(0, (y - 1.43) * 0.5)) : -1, y - 1.47, (Math.hypot(x / r.rx, (z - r.z) / r.rz) - 1) * r.rx);
    g.add(mesh(solid(open, [-0.14, 1.36, -0.12], [0.14, 1.49, 0.14], 0.006), m));
    const bt = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 20, 12), new THREE.MeshPhysicalMaterial({ color: '#eef3fa', roughness: 0.3, clearcoat: 1 }));
    bt.position.set(0.004, 1.41, 0.15);
    for (let i = 0; i < 30; i++) bt.position.z -= f(0.004, 1.41, bt.position.z) * 0.8;
    g.add(bt);
  }
  return g;
}
/** A soft high collar, folded once. */
export function rollneck(b: Build, color: string) {
  const g = new THREE.Group(), r: Ring = { rx: b.neck + 0.016, rz: b.neck + 0.016, z: -0.014, on: trunk(b, 0.011) };
  g.add(mesh(solid(trunk(b, 0.011), LO, HI, 0.0085), knit(color)));
  g.add(band(r, 0.036, 0.011, knit(color), 0.004));
  return g;
}

/** The house mark: a small gold pin, one of the four suits, worn over the heart. */
export function pin(b: Build, suit: 'spade' | 'heart' | 'club' | 'diamond', size = 0.017) {
  const s = new THREE.Shape(), hole = (x: number, y: number, r: number) => { const c = new THREE.Shape(); c.absarc(x, y, r, 0, Math.PI * 2, false); return c; };
  const shapes: THREE.Shape[] = [s];
  const stalk = () => { const t = new THREE.Shape(); t.moveTo(0, 0.05); t.quadraticCurveTo(-0.05, -0.75, -0.42, -0.95); t.lineTo(0.42, -0.95); t.quadraticCurveTo(0.05, -0.75, 0, 0.05); shapes.push(t); };
  if (suit === 'diamond') { s.moveTo(0, 1); s.quadraticCurveTo(0.3, 0.35, 0.75, 0); s.quadraticCurveTo(0.3, -0.35, 0, -1); s.quadraticCurveTo(-0.3, -0.35, -0.75, 0); s.quadraticCurveTo(-0.3, 0.35, 0, 1); }
  else if (suit === 'club') { shapes[0] = hole(0, 0.48, 0.44); shapes.push(hole(0.44, -0.18, 0.44), hole(-0.44, -0.18, 0.44)); stalk(); }
  else {
    const f = suit === 'heart' ? 1 : -1, y = (v: number) => v * f + (f < 0 ? 0.08 : 0);
    s.moveTo(0, y(-0.92)); s.bezierCurveTo(-0.35, y(-0.45), -0.95, y(-0.1), -0.95, y(0.38)); s.bezierCurveTo(-0.95, y(0.98), -0.18, y(1.0), 0, y(0.45)); s.bezierCurveTo(0.18, y(1.0), 0.95, y(0.98), 0.95, y(0.38)); s.bezierCurveTo(0.95, y(-0.1), 0.35, y(-0.45), 0, y(-0.92));
    if (f < 0) stalk();
  }
  const o = mesh(new THREE.ExtrudeGeometry(shapes, { depth: 0.14, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.1, bevelSegments: 4, curveSegments: 20 }), new THREE.MeshPhysicalMaterial({ color: '#f0b93c', metalness: 0.62, roughness: 0.25, clearcoat: 0.6, envMapIntensity: 1.8, side: THREE.DoubleSide }));
  const f = trunk(b, 0.013), x = 0.085, y = 1.345, e = 0.004;
  let z = 0.22;
  for (let i = 0; i < 60; i++) z -= f(x, y, z) * 0.8;
  o.position.set(x, y, z);
  o.lookAt(x + (f(x + e, y, z) - f(x - e, y, z)) * 50, y + (f(x, y + e, z) - f(x, y - e, z)) * 50, z + (f(x, y, z + e) - f(x, y, z - e)) * 50);
  o.scale.setScalar(size);
  return o;
}
