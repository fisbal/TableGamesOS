/** Hair for the androids: shaped shells, tubes and curls, sized on the robot's head (metres, resting figure). */
import * as THREE from 'three';
import { clamp, mix, seeded, smooth } from '../podium/kit';
import type { Look } from '../../../shared/avatars';

/** the skull, as an ellipsoid */
export const SKULL = { y: 1.69, z: 0.003, rx: 0.089, ry: 0.119, rz: 0.125 };

export const hairMat = (c: string) => new THREE.MeshPhysicalMaterial({ color: c, vertexColors: true, roughness: 0.42, metalness: 0.05, clearcoat: 0.45, clearcoatRoughness: 0.35, side: THREE.DoubleSide });

interface Cut {
  /** height where the hair ends, by side: forehead, temples, nape; metres above the skull's middle */
  front: number;
  side: number;
  back: number;
  /** thickness over the skull */
  vol: number;
  top?: number;
  /** how far it hangs below, sides and back */
  fall?: number;
  /** outward curl at the ends; negative = inwards */
  flick?: number;
  wave?: number;
  /** only hang behind the ears */
  behind?: boolean;
  parting?: number;
}

/** A head of hair: from the crown over the skull to the hairline, then hanging free. */
export function shell(cut: Cut, root: string, tip: string) {
  const N = 132, M = 34;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c0 = new THREE.Color(root), c1 = new THREE.Color(tip), c = new THREE.Color();
  const rnd = seeded(7);
  const strand = Array.from({ length: N }, () => rnd());
  for (let i = 0; i <= N; i++) {
    const f = (i / N) * Math.PI * 2; // 0 = front
    const cf = Math.cos(f), sf = Math.sin(f);
    const front = smooth(clamp((cf - 0.42) / 0.3)), back = smooth(clamp((-cf - 0.1) / 0.6));
    let line = mix(cut.side, cut.front, front);
    line = mix(line, cut.back, back);
    if (cut.parting) line += front * 0.018 * Math.cos((sf - cut.parting) * 5);
    const hang = (cut.fall ?? 0) * (cut.behind ? smooth(clamp((-cf + 0.25) / 0.35)) : 1 - front) * (0.93 + 0.07 * strand[(i * 5) % N]!);
    const lastA = Math.acos(clamp(line / SKULL.ry, -0.98, 0.98));
    const k0 = hang > 0.004 ? 0.55 : 1;
    const groove = 0.0042 * Math.sin(f * 33) + 0.0026 * Math.sin(f * 57 + 1) + (strand[i % N]! - 0.5) * 0.002;
    for (let j = 0; j <= M; j++) {
      const s = j / M;
      const a = lastA * clamp(s / k0);
      const h = clamp((s - k0) / Math.max(1e-6, 1 - k0));
      const end = hang > 0.004 ? 1 : 1 - smooth(clamp((s - 0.8) / 0.2)) * 0.85;
      const up = Math.cos(a);
      const t = (cut.vol + (cut.top ?? 0) * smooth(clamp(up)) + groove * smooth(clamp(s * 3))) * end;
      let x = sf * Math.sin(a) * (SKULL.rx + t), z = cf * Math.sin(a) * (SKULL.rz + t), y = up * (SKULL.ry + t);
      if (h > 0) {
        const r = 1 + (cut.flick ?? 0) * h * h + 0.1 * Math.sin(h * Math.PI) * 0.6;
        const w = (cut.wave ?? 0) * Math.sin(h * 11 + f * 2) * h;
        x = x * r + sf * w;
        z = z * r + cf * w - 0.02 * h;
        y -= hang * h;
      }
      pos.push(x, y + SKULL.y, z + SKULL.z);
      c.copy(c0).lerp(c1, smooth(clamp(hang > 0.004 ? h * 1.15 : (s - 0.35) * 0.8)));
      const sh = 0.8 + 0.28 * strand[(i * 3) % N]! + groove * 20;
      col.push(c.r * sh, c.g * sh, c.b * sh);
      if (i < N && j < M) {
        const q = i * (M + 1) + j;
        idx.push(q, q + 1, q + M + 1, q + 1, q + M + 2, q + M + 1);
      }
    }
  }
  return build(pos, col, idx);
}

function build(pos: number[], col: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A lock: a tapering, grooved tube through the given points. */
export function lock(pts: [number, number, number][], r: (k: number) => number, root: string, tip: string, grooves = 7, depth = 0.12, twist = 0) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const L = 30, R = 28;
  const fr = curve.computeFrenetFrames(L);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c0 = new THREE.Color(root), c1 = new THREE.Color(tip), c = new THREE.Color(), p = new THREE.Vector3();
  for (let i = 0; i <= L; i++) {
    const k = i / L;
    curve.getPointAt(k, p);
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * Math.PI * 2, gr = Math.cos(a * grooves + twist * k);
      const q = r(k) * (1 + depth * gr);
      const n = fr.normals[i]!, b = fr.binormals[i]!;
      pos.push(p.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * q, p.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * q, p.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * q);
      c.copy(c0).lerp(c1, smooth(k));
      const sh = 0.92 + 0.14 * gr;
      col.push(c.r * sh, c.g * sh, c.b * sh);
      if (i < L && j < R) {
        const w = i * (R + 1) + j;
        idx.push(w, w + R + 1, w + 1, w + 1, w + R + 1, w + R + 2);
      }
    }
  }
  return build(pos, col, idx);
}

function ball(x: number, y: number, z: number, r: number, color: string, tip = color, grooves = 12) {
  const g = new THREE.SphereGeometry(r, 40, 24);
  const p = g.attributes.position!, col: number[] = [];
  const a = new THREE.Color(color), b = new THREE.Color(tip), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
    const w = Math.sin(Math.atan2(Z, X) * grooves + (Y / r) * 3);
    const k = 1 + 0.035 * w * Math.sqrt(Math.max(0, 1 - (Y / r) ** 2));
    p.setXYZ(i, X * k + x, Y * k + y, Z * k + z);
    c.copy(a).lerp(b, clamp(0.5 - Y / r / 2));
    const s = 0.94 + 0.12 * w;
    col.push(c.r * s, c.g * s, c.b * s);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Many small curls over a dome. */
function curls(rad: number, size: number, n: number, color: string, lift: number, line: number) {
  const base = new THREE.IcosahedronGeometry(1, 2);
  const m = new THREE.InstancedMesh(base, new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 }), n);
  const o = new THREE.Object3D(), c = new THREE.Color(), rnd = seeded(11);
  let k = 0;
  for (let i = 0; k < n && i < n * 6; i++) {
    const u = ((i * 0.61803) % 1) * Math.PI * 2, y = 1 - (2 * ((i % n) + 0.5)) / n;
    const s = Math.sqrt(1 - y * y), z = Math.cos(u) * s;
    // leaves the face free
    if (y * (SKULL.ry + rad) < line + (z < 0.35 ? -0.1 - Math.max(0, -z) * 0.05 : 0)) continue;
    o.position.set(Math.sin(u) * s * (SKULL.rx + rad), SKULL.y + lift + y * (SKULL.ry + rad * 0.9), SKULL.z - 0.008 + z * (SKULL.rz + rad * 0.85));
    o.scale.setScalar(size * (0.78 + rnd() * 0.45));
    o.updateMatrix();
    m.setMatrixAt(k, o.matrix);
    m.setColorAt(k, c.set(color).multiplyScalar(0.8 + rnd() * 0.55));
    k++;
  }
  m.count = k;
  m.castShadow = true;
  return m;
}

export function buildHair(l: Look): THREE.Object3D[] {
  const c = l.hairColor, t = l.hairTip ?? c;
  const geos: THREE.BufferGeometry[] = [];
  const extra: THREE.Object3D[] = [];
  // hats press the hair flat
  const under = l.hat && ['fedora', 'cowboy', 'tophat', 'cap', 'toque', 'sailor', 'beret', 'space'].includes(l.hat);
  const top = under ? 0 : 1;
  const Y = SKULL.y;
  switch (l.hair) {
    case 'long':
      geos.push(shell({ front: 0.072, side: 0.0, back: -0.05, vol: 0.017, top: 0.012 * top, fall: 0.27, flick: 0.22, wave: 0.012, behind: true, parting: 0.3 }, c, t));
      for (const s of [-1, 1]) geos.push(lock([[s * 0.075, Y + 0.05, 0.075], [s * 0.1, Y - 0.02, 0.075], [s * 0.106, Y - 0.1, 0.066], [s * 0.112, Y - 0.19, 0.074], [s * 0.1, Y - 0.25, 0.088]], (k) => 0.021 * Math.sin(Math.PI * (0.18 + k * 0.8)) + 0.003, c, t, 5, 0.14, 4));
      break;
    case 'bob':
      geos.push(shell({ front: 0.05, side: -0.02, back: -0.05, vol: 0.021, top: 0.008 * top, fall: 0.085, flick: -0.1, behind: false }, c, t));
      break;
    case 'pixie':
      geos.push(shell({ front: 0.06, side: 0.0, back: -0.06, vol: 0.014, top: 0.012 * top, parting: 0.5 }, c, t));
      for (let i = 0; i < 5; i++) geos.push(lock([[-0.055 + i * 0.012, Y + 0.105, 0.05], [-0.01 + i * 0.016, Y + 0.1, 0.112], [0.02 + i * 0.013, Y + 0.052 - i * 0.004, 0.125 - i * 0.008]], (k) => 0.017 * (1 - k * 0.85), c, t, 3, 0.1));
      break;
    case 'ponytail':
      geos.push(shell({ front: 0.076, side: 0.012, back: -0.05, vol: 0.01, top: 0.006 }, c, c));
      geos.push(ball(0, Y + 0.085, -0.135, 0.03, c));
      geos.push(lock([[0, Y + 0.085, -0.13], [0, Y + 0.13, -0.19], [0.01, Y + 0.04, -0.245], [0.02, Y - 0.12, -0.215], [0.0, Y - 0.27, -0.2], [0.025, Y - 0.36, -0.23]], (k) => 0.046 * Math.sin(Math.PI * (0.14 + 0.84 * k)) + 0.004, c, t, 6, 0.13, 3));
      for (const s of [-1, 1]) geos.push(lock([[s * 0.07, Y + 0.06, 0.09], [s * 0.094, Y - 0.0, 0.082], [s * 0.093, Y - 0.08, 0.08]], (k) => 0.009 * (1 - k * 0.8), c, t, 3));
      break;
    case 'buns':
      geos.push(shell({ front: 0.056, side: 0.0, back: -0.05, vol: 0.013, top: 0.006 }, c, c));
      for (const s of [-1, 1]) {
        geos.push(ball(s * 0.083, Y + 0.118, -0.012, 0.052, c, t));
        geos.push(lock([[s * 0.082, Y + 0.04, 0.07], [s * 0.1, Y - 0.03, 0.07], [s * 0.1, Y - 0.13, 0.076]], (k) => 0.013 * (1 - k * 0.75), c, t, 3));
      }
      break;
    case 'topbun':
      geos.push(shell({ front: 0.074, side: 0.0, back: -0.055, vol: 0.011, top: 0.008 }, c, c));
      geos.push(ball(0, Y + 0.168, -0.035, 0.058, c));
      break;
    case 'topknot':
      geos.push(shell({ front: 0.084, side: 0.03, back: -0.02, vol: 0.009, top: 0.006 }, c, c));
      geos.push(ball(0, Y + 0.142, -0.05, 0.03, c));
      geos.push(lock([[0, Y + 0.145, -0.05], [0, Y + 0.185, -0.085], [0, Y + 0.17, -0.13], [0, Y + 0.13, -0.15]], (k) => 0.02 * (1 - k * 0.7), c, c, 5, 0.15));
      break;
    case 'crop':
      geos.push(shell({ front: 0.078, side: 0.0, back: -0.055, vol: 0.009, top: 0.01 * top }, c, c));
      break;
    case 'quiff':
      geos.push(shell({ front: 0.08, side: 0.01, back: -0.05, vol: 0.009, top: 0.012 * top }, c, c));
      break;
    case 'spikes': {
      geos.push(shell({ front: 0.074, side: 0.012, back: -0.05, vol: 0.011, top: 0.008 }, c, c));
      const rnd = seeded(5);
      for (let i = 0; i < 30; i++) {
        const a = i * 2.39996, q = Math.sqrt((i + 0.6) / 30) * 1.02, up = Math.cos(q), s = Math.sin(q);
        const x = Math.sin(a) * s, z = Math.cos(a) * s;
        const at = (r: number, lift = 0): [number, number, number] => [x * (SKULL.rx + r), Y + up * (SKULL.ry + r) + lift, SKULL.z + z * (SKULL.rz + r)];
        const len = 0.055 + rnd() * 0.035;
        geos.push(lock([at(-0.012), at(len * 0.5, 0.012), at(len, 0.035)], (k) => 0.025 * (1 - k) + 0.0008, c, t, 3, 0.08));
      }
      break;
    }
    case 'mohawk':
      for (let i = 0; i < 12; i++) {
        const q = -0.72 + i * 0.205, at = (r: number): [number, number, number] => [0, Y + Math.cos(q) * (SKULL.ry + r), SKULL.z - Math.sin(q) * (SKULL.rz + r)];
        const len = 0.085 + 0.055 * Math.sin((Math.PI * (i + 2)) / 14);
        geos.push(lock([at(-0.015), at(len * 0.45), at(len)], (k) => 0.034 * (1 - k * 0.88), c, t, 4, 0.14));
      }
      break;
    case 'afro':
      extra.push(curls(0.062, 0.03, 520, c, 0.02, l.hat === 'headband' ? 0.062 : 0.05));
      break;
    case 'curls':
      geos.push(shell({ front: 0.07, side: 0.012, back: -0.045, vol: 0.006 }, c, c));
      extra.push(curls(0.018, 0.021, 240, c, 0.006, 0.062));
      break;
    case 'braids':
      geos.push(shell({ front: 0.07, side: 0.0, back: -0.05, vol: 0.011, top: 0.004 }, c, c));
      for (let i = 0; i < 13; i++) {
        const a = Math.PI * (0.42 + (i / 12) * 1.16), x = Math.sin(a), z = Math.cos(a), L = 0.3 + 0.05 * Math.cos(i * 2);
        geos.push(lock([[x * 0.09, Y + 0.03, SKULL.z + z * 0.128], [x * 0.112, Y - 0.05, z * 0.14], [x * 0.115, Y - 0.05 - L * 0.5, z * 0.135 - 0.015], [x * 0.108, Y - 0.05 - L, z * 0.13 - 0.015]], (k) => 0.0135 * (1 + 0.24 * Math.abs(Math.sin(k * 34))) * (1 - 0.25 * k), c, k13(i, t, c), 2, 0.1, 20));
      }
      break;
  }
  if (l.beard === 'goatee') {
    geos.push(lock([[0, 1.592, 0.112], [0, 1.571, 0.125], [0, 1.545, 0.122]], (k) => 0.021 * (1 - k * 0.8), c, c, 5, 0.1));
  }
  if (l.beard === 'moustache' || l.beard === 'handlebar') {
    const curl = l.beard === 'handlebar';
    for (const s of [-1, 1])
      geos.push(lock(curl
        ? [[0, 1.643, 0.131], [s * 0.028, 1.637, 0.129], [s * 0.056, 1.633, 0.114], [s * 0.08, 1.648, 0.1], [s * 0.076, 1.668, 0.106]]
        : [[0, 1.643, 0.131], [s * 0.022, 1.64, 0.13], [s * 0.043, 1.628, 0.12]], (k) => (curl ? 0.0125 : 0.0115) * (1 - k * 0.72), c, c, 4, 0.12, 5));
  }
  const m = hairMat('#ffffff');
  return [
    ...geos.map((g) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = true;
      return x;
    }),
    ...extra,
  ];
}
const k13 = (i: number, a: string, b: string) => (i % 3 === 1 ? a : b);
