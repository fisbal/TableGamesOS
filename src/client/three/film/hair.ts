/** Sculpted hair: a smooth cap with a clean hairline, and thick locks laid over it. Same units as the head. */
import * as THREE from 'three';
import { canvas, clamp, mix, smooth, texture } from '../podium/kit';
import type { FilmHead } from './head';
import type { V3 } from './solid';

const O: V3 = [0, -0.1, -0.05];
/** A direction from the middle of the head: `a` = round the head (0 = front, + = the figure's left), `e` = up (radians). */
export const way = (a: number, e: number): V3 => [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
/** Height of the hairline round the head, front to back. */
export type Line = [number, number][];
const along = (l: Line, a: number) => {
  let i = 0;
  while (i < l.length - 2 && a > l[i + 1]![0]) i++;
  return mix(l[i]![1], l[i + 1]![1], smooth(clamp((a - l[i]![0]) / (l[i + 1]![0] - l[i]![0]))));
};

let lines: THREE.Texture | null = null;
/** Fine strands along every lock: light and dark lines of many widths. */
function strands() {
  if (lines) return lines;
  const [cv, g] = canvas(512, 128);
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 420; i++) {
    const x = (i * 197.3) % 512, w = 1 + ((i * 7) % 5), v = (i * 53) % 100 < 50 ? 150 : 255;
    g.strokeStyle = `rgba(${v},${v},${v},${0.1 + ((i * 31) % 17) / 90})`; g.lineWidth = w;
    for (const o of [-512, 0, 512]) { g.beginPath(); g.moveTo(x + o, 0); g.bezierCurveTo(x + o + 3, 40, x + o - 3, 88, x + o, 128); g.stroke(); }
  }
  lines = texture(cv);
  lines.wrapS = lines.wrapT = THREE.RepeatWrapping; lines.repeat.set(1.6, 1); lines.anisotropy = 8;
  return lines;
}

export class Hair {
  private pos: number[] = [];
  private col: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  private base: THREE.Color;
  constructor(private head: FilmHead, color: string) { this.base = new THREE.Color(color); }

  on(a: number, e: number, h: number): V3 {
    const d = way(a, e), t = this.head.reach(d) + h;
    return [O[0] + d[0] * t, O[1] + d[1] * t, O[2] + d[2] * t];
  }
  /** A point of the forehead. */
  face(x: number, y: number): V3 { return this.head.front(x, y, 0.8, false); }
  /** The cap. `high` = thickness for each direction. */
  cap(line: Line, high: (a: number, y: number) => number, shade: (a: number, y: number) => number, edge = 0.1) {
    const N = 200, M = 110, seen: boolean[] = [], at = this.pos.length / 3, c = new THREE.Color();
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2 - Math.PI, e = Math.PI / 2 - (j / M) * 2.5, d = way(a, e), r = this.head.reach(d), y = O[1] + d[1] * r, k = Math.sqrt(clamp((y - along(line, Math.abs(a))) / edge));
      seen.push(y > along(line, Math.abs(a)) - 0.12);
      const t = r + mix(-0.05, high(a, y), k);
      this.pos.push(O[0] + d[0] * t, O[1] + d[1] * t, O[2] + d[2] * t);
      this.uv.push(a * 0.8, j / M);
      c.copy(this.base).multiplyScalar(shade(a, y));
      this.col.push(c.r, c.g, c.b);
      const q = j * (N + 1) + i, o = at + q - N - 2;
      if (i && j && (seen[q] || seen[q - N - 2])) { this.idx.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); }
    }
  }
  /** One lock through some points: width and thickness along it (k = 0 root, 1 tip), grooves along its back. */
  lock(points: V3[], wide: number, thick = 0.5, tone = 1, tip = 1.2, seed = 0, root = 0.76) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), N = 30, A = 26, at = this.pos.length / 3;
    const p = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), s = new THREE.Vector3(), mid = new THREE.Vector3(...O), c = new THREE.Color();
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      curve.getPoint(k, p); curve.getTangent(k, t);
      n.copy(p).sub(mid); if (p.y < O[1]) n.y *= 0.1;
      n.addScaledVector(t, -n.dot(t)).normalize();
      s.crossVectors(t, n);
      const w = wide * Math.min(1, root + k * 1.4) * Math.sqrt(Math.max(0.004, 1 - Math.max(0, 1 - k / 0.075) ** 2)) * Math.max(0.03, 1 - k ** (2.4 / tip)) ** 0.62;
      for (let j = 0; j < A; j++) {
        const q = (j / A) * Math.PI * 2, up = Math.max(0, Math.sin(q)), g = 1 - 0.11 * up * (0.5 + 0.5 * Math.cos(q * 7 + seed)) - 0.05 * up * Math.cos(q * 3 + seed * 2);
        const x = Math.cos(q) * w * g, y = Math.sin(q) * w * thick * g;
        this.pos.push(p.x + s.x * x + n.x * y, p.y + s.y * x + n.y * y, p.z + s.z * x + n.z * y);
        this.uv.push(Math.cos(q) * wide * 1.1 + seed * 0.37, k * 0.7);
        c.copy(this.base).multiplyScalar(tone * mix(0.62, 1.06, smooth(clamp(Math.sin(q) * 0.75 + 0.45))) * mix(0.88, 1.1, k));
        this.col.push(c.r, c.g, c.b);
        if (i < N) { const a = at + i * A + j, b = at + i * A + ((j + 1) % A); this.idx.push(a, b, a + A, b, b + A, a + A); }
      }
    }
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ name: 'hair', vertexColors: true, map: strands(), bumpMap: strands(), bumpScale: 1.6, roughness: 0.5, sheen: 0.4, sheenRoughness: 0.5, sheenColor: this.base.clone().lerp(new THREE.Color('#ffd0a0'), 0.4), side: THREE.DoubleSide, envMapIntensity: 0.6 }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

type Style = (h: Hair) => void;
const wob = (i: number, k = 1) => Math.sin(i * 12.9898 * k) * 0.5 + Math.sin(i * 4.7 * k + 1) * 0.5;
const LOW: Line = [[0, 0.84], [0.45, 0.86], [0.72, 0.78], [0.98, 0.5], [1.1, 0.12], [1.22, -0.12], [1.42, -0.1], [1.52, 0.16], [1.78, 0.12], [2.0, -0.35], [2.35, -0.72], [3.15, -0.78]];
export const STYLES: Record<string, Style> = {
  none() {},
  crop(h) { h.cap(LOW, () => 0.07, () => 0.9, 0.07); },
  afro(h) { h.cap(LOW, (a, y) => 0.55 + 0.035 * Math.sin(a * 23) * Math.sin(y * 21), () => 0.95, 0.5); },
  /** Short sides, a thick top brushed up and back. */
  quiff(h) {
    h.cap([[0, 0.86], [0.45, 0.88], [0.72, 0.8], [0.98, 0.5], [1.1, 0.12], [1.22, -0.12], [1.42, -0.1], [1.52, 0.16], [1.78, 0.12], [2.0, -0.35], [2.35, -0.72], [3.15, -0.78]],
      (_, y) => mix(0.05, 0.2, smooth(clamp((y - 0.25) / 0.6))), (_, y) => mix(0.72, 0.85, smooth(clamp((y - 0.2) / 0.5))), 0.07);
    // side locks: from the temple backwards
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
      const e = 0.62 + i * 0.13;
      h.lock([h.on(s * (0.72 - i * 0.03), e + 0.02, 0.0), h.on(s * 1.05, e + 0.03, 0.13), h.on(s * 1.5, e, 0.13), h.on(s * (1.95 + 0.1 * wob(i)), e - 0.12, 0.1)], 0.17, 0.5, 0.9, 1, i);
    }
    // the back of the top
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
      const u = (i / 5) * 2 - 1 + 0.08 * wob(i + r * 7), a = 3.14 - u * 1.0;
      h.lock([h.on(u * 0.9, 1.25, 0.2), h.on(a, 1.3 - r * 0.2, 0.26), h.on(a, 0.95 - r * 0.25, 0.2), h.on(a + 0.1, 0.62 - r * 0.25, 0.14)], 0.24, 0.5, 0.94, 1, i);
    }
    // rows brushed up and over to one side, the front one the tallest
    for (let r = 2; r >= 0; r--) {
      const n = [7, 6, 5][r]!;
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1)) * 2 - 1, j = i + r * 9, x = u * [0.66, 0.56, 0.42][r]!, tall = [0.86, 0.84, 0.74][r]! * (1 - 0.34 * (u - 0.1) ** 2) + 0.07 * wob(j), sweep = 0.42 + 0.12 * wob(j, 3);
        const z0 = [0.84, 0.5, 0.15][r]! - 0.34 * u * u, y0 = [0.84, 0.98, 1.05][r]! - 0.1 * u * u;
        h.lock([r ? [x, y0, z0 - 0.1] : h.face(x, y0 - 0.03 - 0.06 * u * u), [x - 0.02, y0 + tall * 0.36, z0 + 0.13], [x + sweep * 0.22, y0 + tall * 0.7, z0 + 0.02], [x + sweep * 0.65, y0 + tall * 0.95, z0 - 0.26], [x + sweep * 1.15, y0 + tall * (1.02 + 0.1 * wob(j, 2)), z0 - 0.62]], 0.235, 0.62, 1 + 0.05 * wob(j), 1.25, j);
      }
    }
  },
  /** Long and wavy, parted on one side, over the shoulders. */
  waves(h) {
    h.cap([[0, 0.86], [0.4, 0.83], [0.75, 0.66], [1.0, 0.4], [1.2, 0.05], [1.5, -0.1], [2.0, -0.6], [3.15, -0.9]], (a, y) => 0.13 + 0.05 * smooth(clamp(y)) + 0.04 * Math.sin(a * 9) ** 2, () => 0.7, 0.12);
    const part = -0.3;
    // curtain: falls from the crown, round the back, from ear to ear
    for (let r = 0; r < 2; r++) for (let i = 0; i < 15; i++) {
      const u = (i / 14) * 2 - 1, a = Math.PI - u * (r ? 1.55 : 1.8), s = Math.sin(a), c = Math.cos(a), j = i + r * 20, out = 1.18 - r * 0.06, w = 0.075 + 0.02 * wob(j);
      const front = Math.abs(u) ** 3;
      h.lock([h.on(a * 0.98, 1.2, 0.12), h.on(a, 0.75, 0.2), [s * out, 0.05, c * out - 0.08], [s * (out + 0.03) + w, -0.65, c * (out - 0.02) - 0.1 + front * 0.12], [s * (out - 0.1) - w, -1.25, c * (out - 0.2) - 0.1 + front * 0.35], [s * (out - 0.02) + w, -1.8 - 0.12 * wob(j, 2), c * (out - 0.2) - 0.08 + front * 0.55], [s * (out - 0.22), -2.12 - 0.15 * wob(j, 2), c * (out - 0.32) + front * 0.6]], 0.27, 0.5, (r ? 0.8 : 0.97) + 0.05 * wob(j), 0.7, j);
    }
    // sweeps from the parting, over both sides of the forehead, down to the chest
    for (const side of [1, -1]) for (let i = 5; i >= 0; i--) {
      const k = i / 5, a0 = part + side * 0.05, e0 = 0.9 + 0.4 * k, far = side > 0 ? 0 : 0.12, wave = 0.1 + 0.025 * wob(i), len = 0.22 * wob(i * 3 + side);
      h.lock([h.on(a0, e0, 0.02), h.on(a0 + side * (0.42 - far), e0 - 0.03, 0.2), h.on(side * (0.96 + 0.46 * k), 0.58 + 0.12 * k, 0.24), [side * (1.12 + 0.03 * k), 0.1, mix(0.46, -0.24, k)], [side * (1.07 + wave), -0.45, mix(0.42, -0.2, k)], [side * (1.09 - wave), -1.02, mix(0.54, -0.04, k)], [side * (1.09 + wave), -1.6, mix(0.68, 0.1, k)], [side * (0.98 - wave), -2.1, mix(0.8, 0.26, k)], [side * (0.98 + 0.5 * wave), -2.5 + len, mix(0.84, 0.32, k)]], 0.25, 0.5, [1.12, 0.96, 1.08, 0.94, 1.04, 0.92][i]!, 1.15, i * 2 + side, 0.42);
    }
    // the fringe: from the parting across the forehead, tucked behind the temple
    for (let i = 2; i >= 0; i--) {
      const k = i / 2;
      h.lock([h.on(part - 0.02, 0.98 + 0.14 * k, 0.02), h.on(part + 0.3, 0.9 + 0.12 * k, 0.17), h.on(0.42, 0.62 + 0.16 * k, 0.13), h.on(0.86, 0.36 + 0.17 * k, 0.12), h.on(1.16, 0.08 + 0.2 * k, 0.14), h.on(1.3, -0.2 + 0.2 * k, 0.12)], 0.2, 0.45, [1.14, 1.0, 1.08][i]!, 1.2, i + 3, 0.4);
    }
  },
};
