/**
 * The little horses: one body sculpted from soft shapes that melt into each other (a signed distance field turned
 * into a mesh once, when the board opens), so there is no model file to load. Lacquered in the player's colour, with a
 * pale mane and tail, on a turned base.
 */
import * as THREE from 'three';

type V = [number, number, number];
/** a soft cone from a to b; `part` 0 = coat, 1 = mane and tail, 2 = hooves */
interface Cone { a: V; b: V; ra: number; rb: number; part: number; k: number; flat?: number }

const c = (a: V, b: V, ra: number, rb: number, part = 0, k = 0.05, flat = 1): Cone => ({ a, b, ra, rb, part, k, flat });
const both = (f: (s: number) => Cone[]): Cone[] => [...f(1), ...f(-1)];

const SHAPES: Cone[] = [
  // barrel, chest and rump
  c([0.17, 0.52, 0], [-0.02, 0.5, 0], 0.142, 0.13),
  c([-0.02, 0.5, 0], [-0.21, 0.53, 0], 0.13, 0.15),
  // neck and head
  c([0.2, 0.58, 0], [0.31, 0.86, 0], 0.125, 0.082, 0, 0.07, 0.86),
  c([0.32, 0.9, 0], [0.5, 0.78, 0], 0.083, 0.054, 0, 0.04, 0.86),
  c([0.5, 0.775, 0], [0.525, 0.755, 0], 0.052, 0.046, 0, 0.03),
  ...both((s) => [c([0.3, 0.96, s * 0.036], [0.305, 1.055, s * 0.05], 0.027, 0.008, 0, 0.02)]),
  // hind legs
  ...both((s) => [
    c([-0.23, 0.48, s * 0.075], [-0.2, 0.31, s * 0.09], 0.092, 0.052),
    c([-0.2, 0.31, s * 0.09], [-0.265 + (s > 0 ? 0 : -0.045), 0.17, s * 0.09], 0.05, 0.037, 0, 0.03),
    c([-0.265 + (s > 0 ? 0 : -0.045), 0.17, s * 0.09], [-0.24 + (s > 0 ? 0 : -0.045), 0.055, s * 0.09], 0.037, 0.038, 0, 0.02),
    c([-0.235 + (s > 0 ? 0 : -0.045), 0.045, s * 0.09], [-0.22 + (s > 0 ? 0 : -0.045), 0.012, s * 0.09], 0.044, 0.055, 2, 0.012),
  ]),
  // one front leg stands, the other is raised
  c([0.2, 0.45, 0.075], [0.21, 0.26, 0.08], 0.068, 0.043),
  c([0.21, 0.26, 0.08], [0.2, 0.06, 0.08], 0.04, 0.036, 0, 0.02),
  c([0.202, 0.045, 0.08], [0.215, 0.012, 0.08], 0.043, 0.054, 2, 0.012),
  c([0.21, 0.45, -0.075], [0.37, 0.39, -0.08], 0.07, 0.044),
  c([0.37, 0.39, -0.08], [0.33, 0.23, -0.08], 0.042, 0.036, 0, 0.02),
  c([0.328, 0.22, -0.08], [0.315, 0.185, -0.08], 0.042, 0.05, 2, 0.012),
  // mane, forelock and tail
  c([0.305, 0.985, 0], [0.2, 0.9, 0], 0.036, 0.05, 1, 0.02),
  c([0.2, 0.9, 0], [0.12, 0.74, 0], 0.052, 0.056, 1, 0.03),
  c([0.12, 0.74, 0], [0.06, 0.65, 0], 0.052, 0.022, 1, 0.03),
  c([0.32, 0.985, 0], [0.4, 0.915, 0], 0.032, 0.014, 1, 0.015),
  c([-0.33, 0.6, 0], [-0.42, 0.6, 0], 0.034, 0.045, 1, 0.02),
  c([-0.42, 0.6, 0], [-0.48, 0.42, 0], 0.052, 0.056, 1, 0.04),
  c([-0.48, 0.42, 0], [-0.46, 0.22, 0], 0.052, 0.014, 1, 0.03),
];

function dist(s: Cone, x: number, y: number, z: number) {
  const zz = z / (s.flat ?? 1);
  const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], dz = s.b[2] - s.a[2];
  const px = x - s.a[0], py = y - s.a[1], pz = zz - s.a[2];
  const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (s.ra + (s.rb - s.ra) * t);
}
/** Distance to one part of the horse, its pieces melted together. */
function part(list: Cone[], x: number, y: number, z: number) {
  let d = 9;
  for (const s of list) {
    const e = dist(s, x, y, z);
    const h = Math.max(0, s.k - Math.abs(d - e)) / s.k;
    d = Math.min(d, e) - (h * h * s.k) / 4;
  }
  return d;
}
const COAT = SHAPES.filter((s) => s.part === 0), HAIR = SHAPES.filter((s) => s.part === 1), HOOF = SHAPES.filter((s) => s.part === 2);
function fields(x: number, y: number, z: number): V {
  // locks combed into the mane and tail
  const comb = Math.sin(x * 62 + y * 38) * 0.0055;
  return [part(COAT, x, y, z), part(HAIR, x, y, z) + comb, part(HOOF, x, y, z)];
}

let shape: { geo: THREE.BufferGeometry; mix: Float32Array } | null = null;
/** Surface nets: one vertex in each cell the surface crosses, joined into quads. */
function sculpt() {
  if (shape) return shape;
  const h = 0.0195;
  const lo: V = [-0.58, -0.05, -0.2], n: V = [Math.ceil(1.2 / h), Math.ceil(1.17 / h), Math.ceil(0.4 / h)];
  const id = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  const val = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) val[id(i, j, k)] = Math.min(...fields(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h));
  const vert = new Int32Array(val.length).fill(-1);
  const pos: number[] = [], index: number[] = [];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        let x = 0, y = 0, z = 0, m = 0;
        for (let e = 0; e < 12; e++) {
          const ax = e >> 2, p = e & 1, q = (e >> 1) & 1;
          const a: V = ax === 0 ? [0, p, q] : ax === 1 ? [p, 0, q] : [p, q, 0];
          const b: V = [a[0], a[1], a[2]];
          b[ax]!++;
          const va = val[id(i + a[0], j + a[1], k + a[2])]!, vb = val[id(i + b[0], j + b[1], k + b[2])]!;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          x += a[0] + (b[0] - a[0]) * t;
          y += a[1] + (b[1] - a[1]) * t;
          z += a[2] + (b[2] - a[2]) * t;
          m++;
        }
        if (!m) continue;
        vert[id(i, j, k)] = pos.length / 3;
        pos.push(lo[0] + (i + x / m) * h, lo[1] + (j + y / m) * h, lo[2] + (k + z / m) * h);
      }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => (flip ? index.push(a, c, b, a, d, c) : index.push(a, b, c, a, c, d));
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++) {
        const v = val[id(i, j, k)]! < 0;
        if (v !== val[id(i + 1, j, k)]! < 0) quad(vert[id(i, j - 1, k - 1)]!, vert[id(i, j, k - 1)]!, vert[id(i, j, k)]!, vert[id(i, j - 1, k)]!, !v);
        if (v !== val[id(i, j + 1, k)]! < 0) quad(vert[id(i - 1, j, k - 1)]!, vert[id(i - 1, j, k)]!, vert[id(i, j, k)]!, vert[id(i, j, k - 1)]!, !v);
        if (v !== val[id(i, j, k + 1)]! < 0) quad(vert[id(i - 1, j - 1, k)]!, vert[id(i, j - 1, k)]!, vert[id(i, j, k)]!, vert[id(i - 1, j, k)]!, !v);
      }
  const count = pos.length / 3;
  const normal = new Float32Array(pos.length), mix = new Float32Array(count * 2);
  for (let v = 0; v < count; v++) {
    const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!, e = 0.006;
    const f = (a: number, b: number, c: number) => Math.min(...fields(a, b, c));
    const g = new THREE.Vector3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
    g.toArray(normal, v * 3);
    const [coat, hair, hoof] = fields(x, y, z);
    mix[v * 2] = THREE.MathUtils.smoothstep(coat - hair, -0.004, 0.006);
    mix[v * 2 + 1] = THREE.MathUtils.smoothstep(coat - hoof, -0.004, 0.006);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setIndex(index);
  return (shape = { geo, mix });
}

/** the horse is a little larger than its base, like the old lead ones */
const SIZE = 1.2;
/** The shape alone, for the winner's cup. It is shared: never dispose of it. */
export const horseBody = () => sculpt().geo;

const TURNED: [number, number][] = [[0, 0], [0.33, 0], [0.352, 0.012], [0.355, 0.034], [0.335, 0.052], [0.318, 0.058], [0.312, 0.07], [0.318, 0.082], [0.3, 0.096], [0.26, 0.1], [0, 0.1]];

/** The coat, mane and base of one colour, shared by the horses of a player. */
export class Stud {
  private body: THREE.BufferGeometry;
  private coat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  private base: THREE.Material;
  private gold = new THREE.MeshStandardMaterial({ color: 0xffc64a, metalness: 0.92, roughness: 0.22 });
  private dark = new THREE.MeshPhysicalMaterial({ color: 0x120c08, roughness: 0.15, clearcoat: 1 });
  private turned = new THREE.LatheGeometry(TURNED.map(([x, y]) => new THREE.Vector2(x, y)), 40);
  private ring = new THREE.TorusGeometry(0.315, 0.013, 8, 48);
  private eye = new THREE.SphereGeometry(0.0145, 12, 10);

  constructor(color: string) {
    const { geo, mix } = sculpt();
    const main = new THREE.Color(color), pale = new THREE.Color('#f6e7c6'), hoof = new THREE.Color('#2a1a10'), x = new THREE.Color();
    const col = new Float32Array((mix.length / 2) * 3);
    for (let v = 0; v < mix.length / 2; v++) x.copy(main).lerp(pale, mix[v * 2]!).lerp(hoof, mix[v * 2 + 1]!).toArray(col, v * 3);
    this.body = new THREE.BufferGeometry();
    this.body.setAttribute('position', geo.attributes.position!);
    this.body.setAttribute('normal', geo.attributes.normal!);
    this.body.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.body.setIndex(geo.index);
    this.base = new THREE.MeshPhysicalMaterial({ color: main.clone().multiplyScalar(0.72), roughness: 0.36, clearcoat: 0.7 });
  }

  horse(): THREE.Group {
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, m: THREE.Material) => {
      const o = new THREE.Mesh(geo, m);
      o.castShadow = o.receiveShadow = true;
      g.add(o);
      return o;
    };
    g.userData.base = add(this.turned, this.base);
    const ring = add(this.ring, this.gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.07;
    const body = add(this.body, this.coat);
    body.position.set(-0.01, 0.1, 0);
    body.scale.setScalar(SIZE);
    for (const s of [1, -1]) add(this.eye, this.dark).position.set(0.385 * SIZE - 0.01, 0.89 * SIZE + 0.1, s * 0.0635 * SIZE);
    return g;
  }
  /** A horse that is home stands on gold. */
  crown(horse: THREE.Object3D, on: boolean) {
    (horse.userData.base as THREE.Mesh).material = on ? this.gold : this.base;
  }
  dispose() {
    [this.body, this.turned, this.ring, this.eye, this.coat, this.base, this.gold, this.dark].forEach((x) => x.dispose());
  }
}
