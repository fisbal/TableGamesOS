/** Hair of the human faces: hundreds of soft ribbons of strands, combed over the skull and left to fall. */
import * as THREE from 'three';
import { canvas, clamp, mix, seeded, smooth, texture } from '../podium/kit';
import type { Looks } from './looks';
import { shell, SKULL } from '../avatars/hair';
import type { Person, Style } from './people';

type V = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const strandArt: Partial<Record<Style, HTMLCanvasElement>> = {};
/** Strands side by side, thinning out at the edges and tips. Grey: the colour comes from the ribbon. */
function strands(style: Style) {
  if (strandArt[style]) return strandArt[style]!;
  const w = 256, h = 512, [c, g] = canvas(w, h), rnd = seeded(21), real = style === 'real';
  g.lineCap = 'round';
  const n = real ? 210 : 70;
  for (let i = 0; i < n; i++) {
    const x = w * (0.5 + (rnd() - 0.5) * 0.92), edge = Math.abs(x / w - 0.5) * 2, len = h * (1 - rnd() * (0.1 + 0.5 * edge ** 2)), s = Math.round((real ? 150 : 185) + rnd() * (real ? 105 : 60));
    g.strokeStyle = `rgba(${s},${s},${s},${real ? 0.95 : 1})`;
    g.lineWidth = real ? 1.2 + rnd() * 2 : 5 + rnd() * 7;
    g.beginPath();
    g.moveTo(x, -4);
    g.bezierCurveTo(x + (rnd() - 0.5) * 14, len * 0.35, x + (rnd() - 0.5) * 18, len * 0.7, mix(x, w / 2, 0.25) + (rnd() - 0.5) * 14, len);
    g.stroke();
  }
  return (strandArt[style] = c);
}

export interface Cut {
  n: number;
  /** ribbon width and length, metres */
  width: number;
  length: number;
  /** where hair grows, heights above the skull's middle: forehead, temples, nape */
  front: number;
  side: number;
  back: number;
  /** which way it is combed at a root (unit vector; the scalp's own direction out is given too) */
  comb(root: V, out: V, rnd: () => number): V;
  /** distance kept from the skull */
  lift: number | ((root: V) => number);
  gravity: number;
  /** lies on the skull instead of standing off it */
  hug?: boolean;
  wave?: number;
  waves?: number;
  /** tight curls: radius in metres */
  curl?: number;
  size?(root: V, rnd: () => number): number;
  steps?: number;
}

/** the solid things hair slides over: skull, then neck and shoulders */
function outside(p: V, lift: number, hug = false) {
  const x = p.x / (SKULL.rx + lift), y = (p.y - SKULL.y) / (SKULL.ry + lift), z = (p.z - SKULL.z) / (SKULL.rz + lift);
  // the face and jaw are narrower than the skull
  const r = Math.hypot(x, y, z);
  if (r < 1 || (hug && p.y > SKULL.y - 0.02)) p.set((x / r) * (SKULL.rx + lift), SKULL.y + (y / r) * (SKULL.ry + lift), SKULL.z + (z / r) * (SKULL.rz + lift));
  if (p.y < 1.56) {
    const k = clamp((1.56 - p.y) / 0.1), rx = mix(0.07, 0.17, k) + lift, rz = mix(0.075, 0.105, k) + lift, q = Math.hypot(p.x / rx, (p.z + 0.03) / rz);
    if (q < 1) { p.x /= q; p.z = (p.z + 0.03) / q - 0.03; }
  }
}

export function ribbons(cut: Cut, color: string, tip: string, seed: number) {
  const rnd = seeded(seed), M = cut.steps ?? 14;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const c0 = new THREE.Color(color), c1 = new THREE.Color(tip), c = new THREE.Color();
  let made = 0;
  for (let i = 0; made < cut.n && i < cut.n * 5; i++) {
    const y = 1 - ((i * 0.7548776662) % 1) * 1.72, a = ((i * 0.5698402910) % 1) * Math.PI * 2, s = Math.sqrt(Math.max(0, 1 - y * y));
    const out = v3(Math.sin(a) * s, y, Math.cos(a) * s), front = Math.cos(a);
    const root = v3(out.x * SKULL.rx, SKULL.y + out.y * SKULL.ry, SKULL.z + out.z * SKULL.rz), h = root.y - SKULL.y;
    let line = mix(cut.side, cut.front, smooth(clamp((front - 0.35) / 0.35)));
    line = mix(line, cut.back, smooth(clamp((-front - 0.05) / 0.5)));
    if (h < line + (rnd() - 0.5) * 0.006) continue;
    made++;
    const lift = (typeof cut.lift === 'number' ? cut.lift : cut.lift(root)) * (0.45 + 0.75 * rnd());
    const L = cut.length * (cut.size?.(root, rnd) ?? 1) * (0.86 + rnd() * 0.28), step = L / M, w = cut.width * (0.75 + rnd() * 0.5);
    const p = root.clone(), dir = cut.comb(root, out, rnd).clone().normalize(), side = v3(), n = v3(), q = v3();
    const shade = 0.72 + rnd() * 0.42, ph = rnd() * 6.28, base = pos.length / 3;
    for (let j = 0; j <= M; j++) {
      const k = j / M;
      n.set(p.x / SKULL.rx ** 2, (p.y - SKULL.y) / SKULL.ry ** 2, (p.z - SKULL.z) / SKULL.rz ** 2);
      if (p.y < SKULL.y - 0.05) n.y *= 0.2;
      n.normalize();
      side.crossVectors(dir, n).normalize();
      if (!side.lengthSq()) side.set(1, 0, 0);
      q.copy(p);
      if (cut.wave) q.addScaledVector(side, Math.sin(k * (cut.waves ?? 2) * 6.28 + ph) * cut.wave * k).addScaledVector(n, Math.cos(k * (cut.waves ?? 2) * 6.28 + ph) * cut.wave * 0.6 * k);
      if (cut.curl) { const t = k * L * 95 + ph; q.addScaledVector(side, Math.sin(t) * cut.curl).addScaledVector(v3().crossVectors(side, dir), Math.cos(t) * cut.curl); }
      const half = (w / 2) * (0.55 + 0.45 * Math.sin(Math.PI * clamp(k * 0.8 + 0.18))) * (1 - 0.35 * k * k);
      c.copy(c0).lerp(c1, smooth(clamp((k - 0.12) * 1.1))).multiplyScalar(shade * mix(0.62, 1.12, smooth(clamp(k * 3))));
      for (const e of [-1, 0, 1]) {
        pos.push(q.x + side.x * half * e - n.x * 0.0022 * Math.abs(e), q.y + side.y * half * e - n.y * 0.0022 * Math.abs(e), q.z + side.z * half * e - n.z * 0.0022 * Math.abs(e));
        const m = v3().copy(n).addScaledVector(side, e * 0.75).normalize();
        nor.push(m.x, m.y, m.z);
        uv.push(0.5 + e * 0.5, 1 - k);
        col.push(c.r, c.g, c.b);
      }
      if (j < M) for (const e of [0, 1]) { const o = base + j * 3 + e; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); }
      // free of the skull, hair soon hangs straight down
      dir.y -= cut.gravity * step * (p.y < SKULL.y + 0.01 ? 5 : 1);
      if (p.y < SKULL.y - 0.02) { dir.x *= 0.72; dir.z *= 0.72; }
      dir.normalize();
      const was = p.clone();
      p.addScaledVector(dir, step);
      outside(p, lift * smooth(clamp(k * 4 + 0.15)), cut.hug);
      dir.copy(p).sub(was).normalize();
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Combed along the scalp towards a point. */
const towards = (x: number, y: number, z: number) => (r: V, out: V) => { const d = v3(x, SKULL.y + y, z).sub(r); return d.addScaledVector(out, -d.dot(out)); };
/** Combed away from a parting that runs from the forehead to the crown. */
const parted = (at: number, back: number, up = 0.35) => (r: V, out: V, rnd: () => number) =>
  v3((r.x > at ? 1 : -1) * (0.9 + rnd() * 0.2), 0, -back - Math.max(0, r.z) * 3).addScaledVector(out, up);

function bun(at: V, r: number, color: string, tip: string, seed: number, style: Style) {
  const rnd = seeded(seed), geos: THREE.BufferGeometry[] = [];
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const c0 = new THREE.Color(color), c1 = new THREE.Color(tip), c = new THREE.Color(), N = style === 'real' ? 70 : 40, M = 22;
  for (let i = 0; i < N; i++) {
    const ax = v3(rnd() - 0.5, 1.1 + rnd(), rnd() - 0.5).normalize(), u = v3(1, 0, 0).cross(ax).normalize(), w = v3().crossVectors(ax, u);
    const lat = (i / N) * 2 - 1, ph = rnd() * 6.28, turn = 2.2 + rnd() * 1.6, base = pos.length / 3, shade = 0.75 + rnd() * 0.4;
    for (let j = 0; j <= M; j++) {
      const k = j / M, t = ph + k * turn, l = lat * 0.95 + 0.12 * Math.sin(k * 3 + ph), s = Math.sqrt(Math.max(0.02, 1 - l * l)), R = r * (0.95 + 0.07 * Math.sin(k * Math.PI));
      const n = v3().addScaledVector(u, Math.cos(t) * s).addScaledVector(w, Math.sin(t) * s).addScaledVector(ax, l).normalize();
      c.copy(c0).lerp(c1, clamp(0.5 - n.y / 2)).multiplyScalar(shade);
      for (const e of [-1, 0, 1]) {
        const d = v3().copy(n).addScaledVector(ax, e * 0.19).normalize();
        pos.push(at.x + d.x * (R - 0.0015 * Math.abs(e)), at.y + d.y * (R - 0.0015 * Math.abs(e)), at.z + d.z * (R - 0.0015 * Math.abs(e)));
        const m = v3().copy(d).addScaledVector(ax, e * 0.5).normalize();
        nor.push(m.x, m.y, m.z);
        uv.push(0.5 + e * 0.5, 1 - k * 0.8);
        col.push(c.r, c.g, c.b);
      }
      if (j < M) for (const e of [0, 1]) { const o = base + j * 3 + e; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  geos.push(g);
  return geos;
}

/** `knots`: only the buns, for a head that has its hair already */
export function humanHair(p: Person, style: Style, knots = false): THREE.Object3D[] {
  const real = style === 'real', c = p.hair, t = p.hairTip ?? c, k = real ? 1 : 1.55, many = real ? 1 : 0.62;
  const geos: THREE.BufferGeometry[] = [], cores: THREE.BufferGeometry[] = [];
  const cap = (front: number, side: number, back: number, vol = 0.003) => cores.push(shell({ front, side, back, vol }, c, c));
  const Y = SKULL.y;
  const grow = (o: Partial<Cut> & Pick<Cut, 'n' | 'length' | 'comb'>, seed = 3, a = c, b = t) =>
    geos.push(ribbons({ front: 0.07, side: 0.0, back: -0.07, lift: 0.012, gravity: 5, ...o, n: Math.round(o.n * many), width: (o.width ?? 0.016) * k }, a, b, seed));
  if (knots) {
    if (p.cut === 'topknot') geos.push(...bun(v3(0, Y + 0.142, -0.062), 0.034, c, t, 5, style));
    else if (p.cut === 'buns') {
      for (const s of [-1, 1]) geos.push(...bun(v3(s * 0.07, Y + 0.116, -0.025), 0.044, c, t, 9 + s, style));
      grow({ n: 1000, length: 0.088, width: 0.0065, comb: (r, o) => v3(r.x * 5 + 0.12, -0.2, 1).addScaledVector(o, 0.35), hug: true, lift: 0.012, gravity: 10, front: 0.07, side: 0.2, back: 0.2, steps: 10 }, 13, c, c);
    }
    else return [];
  } else switch (p.cut) {
    case 'waves':
      cap(0.066, 0.0, -0.06, 0.007);
      grow({ n: 460, front: 0.062, length: 0.42, width: 0.021, comb: parted(-0.022, 0.3, 0.2), hug: true, lift: 0.024, gravity: 9, wave: 0.016, waves: 1.7, steps: 22, size: (r) => (r.z > 0.07 ? 0.9 : 1) });
      break;
    case 'afro':
      cap(0.07, 0.012, -0.05, 0.012);
      grow({ n: 2100, length: 0.085, width: 0.015, comb: (_r, o) => o, lift: 0, gravity: 0, curl: 0.0105, steps: 18, front: 0.066, side: 0.0, back: -0.075 });
      break;
    case 'crop':
      cap(0.075, 0.004, -0.07);
      grow({ n: 620, length: 0.05, width: 0.012, comb: (r, o, q) => v3(0.55 + (q() - 0.5) * 0.5, 0.15, r.z > 0.02 ? 0.1 : -0.7).addScaledVector(o, r.y > Y + 0.07 ? 0.85 : 0.12), lift: (r) => (r.y > Y + 0.06 ? 0.016 : 0.004), hug: true, gravity: 9, steps: 7, side: 0.0, size: (r) => (r.y > Y + 0.06 ? 1.25 : 0.55) });
      break;
    case 'fade':
      cap(0.076, 0.022, -0.045, 0.002);
      grow({ n: 1500, length: 0.036, width: 0.009, comb: (_r, o) => o, lift: 0, gravity: 0, curl: 0.0045, steps: 12, front: 0.07, side: 0.012, back: -0.05, size: (r) => mix(0.2, 1.15, smooth(clamp((r.y - Y - 0.02) / 0.07))) });
      break;
    case 'topknot':
      cap(0.072, 0.004, -0.06);
      grow({ n: 460, length: 0.19, width: 0.014, hug: true, comb: towards(0, 0.135, -0.06), lift: 0.005, gravity: 0, front: 0.068, steps: 16, size: (r) => clamp(r.distanceTo(v3(0, Y + 0.135, -0.06)) / 0.19, 0.05, 1) });
      geos.push(...bun(v3(0, Y + 0.15, -0.062), 0.034, c, t, 5, style));
      grow({ n: 9, length: 0.13, width: 0.005, comb: (r) => v3(Math.sign(r.x), -0.2, 0.2), lift: 0.008, gravity: 14, front: 0.07, wave: 0.004 }, 41);
      break;
    case 'buns':
      cap(0.068, 0.0, -0.065);
      for (const s of [-1, 1]) {
        const at = v3(s * 0.072, Y + 0.108, -0.02);
        const g = ribbons({ n: Math.round(300 * many), length: 0.19, width: 0.015 * k, hug: true, comb: towards(at.x, 0.108, at.z), lift: 0.005, gravity: 0, front: 0.066, side: 0.0, back: -0.075, steps: 14, size: (r) => (r.x * s < -0.002 ? 0.001 : clamp(r.distanceTo(at) / 0.19, 0.05, 1)) }, c, c, 7 + s);
        geos.push(g, ...bun(v3(s * 0.086, Y + 0.142, -0.022), 0.047, c, t, 9 + s, style));
      }
      // fringe and two long locks by the cheeks
      grow({ n: 300, length: 0.078, width: 0.015, comb: (r, o) => v3(r.x * 2, -0.2, 1).addScaledVector(o, 0.35), hug: true, lift: 0.011, gravity: 10, front: 0.066, side: 0.2, back: 0.2, steps: 9 }, 13, c, c);
      grow({ n: 330, length: 0.26, width: 0.014, comb: (r) => v3(Math.sign(r.x), -0.3, 0.5), lift: 0.007, gravity: 14, front: 0.03, side: 0.03, back: 0.3, wave: 0.006, waves: 1, steps: 16, size: (r) => (r.z > 0.045 && r.z < 0.085 && r.y < Y + 0.07 ? 1 : 0.001) }, 17);
      break;
  }
  const tex = new THREE.CanvasTexture(strands(style));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const curly = p.cut === 'afro' || p.cut === 'fade';
  const mat = new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: curly ? 0.75 : real ? 0.44 : 0.5, metalness: 0, sheen: 0.25, sheenRoughness: 0.45, sheenColor: new THREE.Color(c), envMapIntensity: 0.45, specularIntensity: curly ? 0.35 : 0.75 });
  // both faces of a ribbon are lit from outside the head
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;'); };
  mat.customProgramCacheKey = () => 'human-hair';
  const under = new THREE.MeshStandardMaterial({ color: '#8f8f8f', vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  return [...cores.map((g) => new THREE.Mesh(g, under)), ...geos.map((g) => { const m = new THREE.Mesh(g, mat); m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.42 }); return m; })];
}

/** A ready-made haircut on this very head. The picture gives shade and cover, the person gives the colour. */
export function hairMesh(from: NonNullable<Looks['hair']>, head: Float32Array, place: (x: number, y: number, z: number) => [number, number, number], who: Person) {
  const { ref, w, off, k, uv, at, tri } = from.mesh, n = at.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const p = v3(), a = new THREE.Color(who.hair), b = new THREE.Color(who.hairTip ?? who.hair), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const q = [0, 0, 0];
    for (let j = 0; j < 3; j++) { for (let m = 0; m < 3; m++) q[j]! += (head[ref[i * 3 + m]! * 3 + j]! * w[i * 3 + m]!) / 8000; q[j]! += off[i * 3 + j]! * k; }
    p.set(...place(q[0]!, q[1]!, q[2]!));
    if (who.puff) { const m = v3(0, SKULL.y + 0.02, SKULL.z - 0.01); p.sub(m).multiplyScalar(mix(1, who.puff, smooth(clamp((0.1 - p.z) / 0.06)) * 0.75 + 0.25)).add(m); }
    if (p.y < 1.56) outside(p, 0.012);
    p.toArray(pos, i * 3);
    c.copy(a).lerp(b, smooth(clamp((1.66 - p.y) / 0.22))).toArray(col, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv, (v) => v / 65535), 2));
  g.setIndex([...tri]);
  g.computeVertexNormals();
  // one normal for points that share a place, or seams would show
  const nor = g.attributes.normal as THREE.BufferAttribute, sum = new Float32Array((Math.max(...at) + 1) * 3);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) sum[at[i]! * 3 + j]! += nor.array[i * 3 + j]!;
  for (let i = 0; i < n; i++) { p.fromArray(sum, at[i]! * 3).normalize(); nor.setXYZ(i, p.x, p.y, p.z); }
  const [cv, x] = canvas(1024, 1024);
  x.drawImage(from.art, 0, 0, 1024, 1024);
  const im = x.getImageData(0, 0, 1024, 1024), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const s = d[i]!, t = d[i + 1]!, v = 34 + s * 0.86; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = t; }
  x.putImageData(im, 0, 0);
  // straight hair hangs down the picture: finer strands on top of the drawn ones
  if (who.locks === 'long01') {
    const rnd = seeded(11);
    x.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 1500; i++) {
      const at = rnd() * 1024, y = rnd() * 700 - 200;
      x.strokeStyle = rnd() < 0.6 ? 'rgba(20,20,20,.2)' : 'rgba(255,255,255,.2)';
      x.lineWidth = 0.8 + rnd() * 1.8;
      x.beginPath();
      x.moveTo(at, y);
      x.lineTo(at + (rnd() - 0.5) * 14, y + 260 + rnd() * 500);
      x.stroke();
    }
  }
  const map = texture(cv);
  map.anisotropy = 8;
  // the body of the hair first, then its fine ends, which fade out softly over whatever is behind them
  const look = { map, vertexColors: true, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.55, roughness: who.cut === 'afro' || who.cut === 'fade' ? 0.85 : 0.62 };
  const body = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ ...look, alphaTest: 0.6 }));
  const ends = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ ...look, transparent: true, depthWrite: false, alphaTest: 0.03 }));
  body.castShadow = body.receiveShadow = ends.receiveShadow = true;
  ends.renderOrder = 2;
  return [body, ends];
}
