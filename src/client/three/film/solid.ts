/** Turns a shape given as "distance to its surface" into a smooth mesh (surface nets, then pulled onto the surface). */
import * as THREE from 'three';

export type V3 = [number, number, number];
export type Field = (x: number, y: number, z: number) => number;

export function solid(f: Field, lo: V3, hi: V3, step: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k]! - lo[k]!) / step) + 1) as V3, [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
  const cell = new Int32Array(v.length).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [], e = step * 0.3;
  const grad = (x: number, y: number, z: number): V3 => {
    const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, c) || 1;
    return [a / l, b / l, c / l];
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, sx = 0, sy = 0, sz = 0;
    for (let a = 0; a < 3; a++) for (let q = 0; q < 4; q++) {
      const o: V3 = [0, 0, 0];
      o[(a + 1) % 3] = q & 1; o[(a + 2) % 3] = q >> 1;
      const p: V3 = [...o];
      p[a] = 1;
      const u = v[at(i + o[0], j + o[1], k + o[2])]!, w = v[at(i + p[0], j + p[1], k + p[2])]!;
      if (u < 0 === w < 0) continue;
      o[a] = u / (u - w);
      sx += o[0]; sy += o[1]; sz += o[2]; c++;
    }
    if (!c) continue;
    let x = lo[0] + (i + sx / c) * step, y = lo[1] + (j + sy / c) * step, z = lo[2] + (k + sz / c) * step;
    for (let r = 0; r < 2; r++) { const g = grad(x, y, z), d = Math.max(-step, Math.min(step, f(x, y, z))) * 0.8; x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; }
    cell[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
    nor.push(...grad(x, y, z));
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)]! < 0;
    if (s !== v[at(i + 1, j, k)]! < 0) quad(cell[at(i, j - 1, k - 1)]!, cell[at(i, j, k - 1)]!, cell[at(i, j, k)]!, cell[at(i, j - 1, k)]!, !s);
    if (s !== v[at(i, j + 1, k)]! < 0) quad(cell[at(i - 1, j, k - 1)]!, cell[at(i - 1, j, k)]!, cell[at(i, j, k)]!, cell[at(i, j, k - 1)]!, !s);
    if (s !== v[at(i, j, k + 1)]! < 0) quad(cell[at(i - 1, j - 1, k)]!, cell[at(i, j - 1, k)]!, cell[at(i, j, k)]!, cell[at(i - 1, j, k)]!, !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export const smin = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * h * k * (1 / 6); };
export const egg = (x: number, y: number, z: number, c: V3, r: V3) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
export const bar = (x: number, y: number, z: number, a: V3, b: V3, r0: number, r1: number) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - r0 - (r1 - r0) * t;
};
