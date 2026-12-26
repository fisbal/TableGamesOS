/** Hair of the human faces: hundreds of soft ribbons of strands, combed over the skull and left to fall. */
import * as THREE from 'three';
import { canvas, clamp, mix, seeded, smooth, texture } from '../podium/kit';
import type { Looks } from './looks';
import { SKULL } from '../avatars/hair';
import type { Person } from './people';

type V = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

let strandArt: HTMLCanvasElement | null = null;
/** Strands side by side, thinning out at the edges and tips. Grey: the colour comes from the ribbon. */
function strands() {
  if (strandArt) return strandArt;
  const w = 256, h = 512, [c, g] = canvas(w, h), rnd = seeded(21);
  g.lineCap = 'round';
  for (let i = 0; i < 210; i++) {
    const x = w * (0.5 + (rnd() - 0.5) * 0.92), edge = Math.abs(x / w - 0.5) * 2, len = h * (1 - rnd() * (0.1 + 0.5 * edge ** 2)), s = Math.round(150 + rnd() * 105);
    g.strokeStyle = `rgba(${s},${s},${s},.95)`;
    g.lineWidth = 1.2 + rnd() * 2;
    g.beginPath();
    g.moveTo(x, -4);
    g.bezierCurveTo(x + (rnd() - 0.5) * 14, len * 0.35, x + (rnd() - 0.5) * 18, len * 0.7, mix(x, w / 2, 0.25) + (rnd() - 0.5) * 14, len);
    g.stroke();
  }
  return (strandArt = c);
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
  for (let i = 0; made < cut.n && i < cut.n * 40; i++) {
    const y = 1 - ((i * 0.7548776662) % 1) * 1.72, a = ((i * 0.5698402910) % 1) * Math.PI * 2, s = Math.sqrt(Math.max(0, 1 - y * y));
    const out = v3(Math.sin(a) * s, y, Math.cos(a) * s), front = Math.cos(a);
    const root = v3(out.x * SKULL.rx, SKULL.y + out.y * SKULL.ry, SKULL.z + out.z * SKULL.rz), h = root.y - SKULL.y;
    let line = mix(cut.side, cut.front, smooth(clamp((front - 0.35) / 0.35)));
    line = mix(line, cut.back, smooth(clamp((-front - 0.05) / 0.5)));
    if (h < line + (rnd() - 0.5) * 0.006) continue;
    const size = cut.size?.(root, rnd) ?? 1;
    if (size < 0.01) continue;
    made++;
    const lift = (typeof cut.lift === 'number' ? cut.lift : cut.lift(root)) * (0.45 + 0.75 * rnd());
    const L = cut.length * size * (0.86 + rnd() * 0.28), step = L / M, w = cut.width * (0.75 + rnd() * 0.5);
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
/** Combed away from a parting that runs from the forehead to the crown. */
const parted = (at: number, back: number, up = 0.35) => (r: V, out: V, rnd: () => number) =>
  v3((r.x > at ? 1 : -1) * (0.9 + rnd() * 0.2), 0, -back - Math.max(0, r.z) * 3).addScaledVector(out, up);

function bun(at: V, r: number, color: string, tip: string, seed: number) {
  const rnd = seeded(seed), geos: THREE.BufferGeometry[] = [];
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const c0 = new THREE.Color(color), c1 = new THREE.Color(tip), c = new THREE.Color(), N = 70, M = 22;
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

/** Tight curls: small rings of hair in a soft round cloud, `far` metres off the skull. */
function coils(far: number, color: string, seed: number, band: boolean) {
  const rnd = seeded(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], M = 9;
  const c0 = new THREE.Color(color), c = new THREE.Color(), at = v3(), n = v3(), m = v3();
  for (let i = 0; i < 2600; i++) {
    const y = 1 - (((i * 0.7548776662) % 1) * 1.62), a = ((i * 0.569840291) % 1) * Math.PI * 2, s = Math.sqrt(Math.max(0, 1 - y * y)), out = v3(Math.sin(a) * s, y, Math.cos(a) * s);
    // the hairline: above the forehead, in front of the ears, down to the nape
    const line = mix(mix(-0.012, 0.056, smooth(clamp((out.z - 0.3) / 0.35))), -0.1, smooth(clamp((-out.z - 0.05) / 0.5))), h = out.y * SKULL.ry - line;
    if (h < 0) continue;
    // room for a headband
    if (band && out.z > 0.25 && out.y * SKULL.ry < 0.064) continue;
    const grown = smooth(clamp(h / 0.035)), deep = rnd() ** 2, off = 0.006 + far * (0.25 + 0.75 * grown) * (1 - 0.4 * deep) + (rnd() - 0.5) * 0.006;
    at.set(out.x * (SKULL.rx + off), SKULL.y + out.y * (SKULL.ry + off), SKULL.z + out.z * (SKULL.rz + off));
    const ax = v3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).addScaledVector(out, 0.5).normalize(), u = v3(0.3, 1, 0.2).cross(ax).normalize(), w = v3().crossVectors(ax, u);
    const R = (0.0068 + rnd() * 0.0045) * (0.65 + 0.35 * grown), half = R * 0.42, ph = rnd() * 6.28, base = pos.length / 3, shade = (0.62 + rnd() * 0.5) * (1 - 0.45 * deep), turn = 5 + rnd() * 2;
    for (let j = 0; j <= M; j++) {
      const t = ph + (j / M) * turn, drift = (j / M - 0.5) * R * 1.5;
      n.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t));
      c.copy(c0).multiplyScalar(shade * (0.8 + 0.35 * clamp(n.dot(out) + 0.4)));
      for (const e of [-1, 1]) {
        m.copy(at).addScaledVector(n, R).addScaledVector(ax, drift + e * half);
        pos.push(m.x, m.y, m.z);
        m.copy(out).addScaledVector(n, 0.8).addScaledVector(ax, e * 0.4).normalize();
        nor.push(m.x, m.y, m.z);
        uv.push(0.5 + e * 0.32, 0.95 - (j / M) * 0.5);
        col.push(c.r, c.g, c.b);
      }
      if (j < M) { const o = base + j * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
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

/** What a ready-made haircut does not have: buns, a fringe, a mohawk. */
export function extraHair(p: Person): THREE.Object3D[] {
  const c = p.hair, t = p.hairTip ?? c, Y = SKULL.y, geos: THREE.BufferGeometry[] = [];
  const grow = (o: Partial<Cut> & Pick<Cut, 'n' | 'length' | 'comb'>, seed = 3, a = c, b = t) => geos.push(ribbons({ front: 0.07, side: 0, back: -0.07, lift: 0.012, gravity: 5, width: 0.016, ...o }, a, b, seed));
  for (const x of p.with ?? [])
    switch (x) {
      case 'topknot': geos.push(...bun(v3(0, Y + 0.142, -0.062), 0.034, c, t, 5)); break;
      case 'topbun': geos.push(...bun(v3(0, Y + 0.15, -0.05), 0.05, c, t, 6)); break;
      case 'buns': for (const s of [-1, 1]) geos.push(...bun(v3(s * 0.07, Y + 0.116, -0.025), 0.044, c, t, 9 + s)); break;
      case 'fringe': grow({ n: 1000, length: 0.088, width: 0.0065, comb: (r, o) => v3(r.x * 5 + 0.12, -0.2, 1).addScaledVector(o, 0.35), hug: true, lift: 0.012, gravity: 10, front: 0.07, side: 0.2, back: 0.2, steps: 10 }, 13, c, c); break;
      case 'curls': geos.push(coils(((p.puff ?? 1) - 1) * 0.13 + 0.026, c, 31, p.with!.includes('band'))); break;
      case 'mohawk': grow({ n: 750, length: 0.085, width: 0.008, comb: (_r, o, q) => v3((q() - 0.5) * 0.18, 0.35, -0.12).addScaledVector(o, 1), lift: 0, gravity: 0, front: 0.066, side: 0.0, back: -0.05, steps: 8, size: (r, q) => (Math.abs(r.x) < 0.017 ? 0.75 + q() * 0.4 : 0.001) }, 23); break;
    }
  if (!geos.length) return [];
  const tex = new THREE.CanvasTexture(strands());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.5, metalness: 0, sheen: 0.25, sheenRoughness: 0.45, sheenColor: new THREE.Color(c), envMapIntensity: 0.45, specularIntensity: 0.7 });
  // both faces of a ribbon are lit from outside the head
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;'); };
  mat.customProgramCacheKey = () => 'human-hair';
  return geos.map((g) => { const m = new THREE.Mesh(g, mat); m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.42 }); return m; });
}

/** A ready-made haircut on this very head. The picture gives shade and cover, the person gives the colour. */
export function hairMesh(from: NonNullable<Looks['hair']>, head: Float32Array, place: (x: number, y: number, z: number) => [number, number, number], who: Person) {
  const { ref, w, off, k, uv, at, tri } = from.mesh, n = at.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const p = v3(), a = new THREE.Color(who.hair), b = new THREE.Color(who.hairTip ?? who.hair), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const q = [0, 0, 0];
    for (let j = 0; j < 3; j++) { for (let m = 0; m < 3; m++) q[j]! += (head[ref[i * 3 + m]! * 3 + j]! * w[i * 3 + m]!) / 8000; q[j]! += off[i * 3 + j]! * k; }
    p.set(...place(q[0]!, q[1]!, q[2]!));
    const cloud = who.with?.includes('curls');
    if (cloud) { const m = v3(0, SKULL.y, SKULL.z), r = Math.hypot((p.x - m.x) / SKULL.rx, (p.y - m.y) / SKULL.ry, (p.z - m.z) / SKULL.rz); if (r > 1.03) p.sub(m).multiplyScalar(1.03 / r).add(m); }
    else if (who.puff) { const m = v3(0, SKULL.y + 0.02, SKULL.z - 0.01); p.sub(m).multiplyScalar(mix(1, who.puff, smooth(clamp((0.1 - p.z) / 0.06)) * 0.75 + 0.25)).add(m); }
    // shorter or longer than drawn, measured from the chin's height
    if (who.length !== undefined && p.y < 1.64) p.y = 1.64 - (1.64 - p.y) * who.length;
    if (p.y < 1.56) outside(p, 0.012);
    p.toArray(pos, i * 3);
    c.copy(a).lerp(b, smooth(clamp((1.66 - p.y) / 0.22))).multiplyScalar(cloud ? 0.45 : 1).toArray(col, i * 3);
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
    for (let i = 0; i < 900; i++) {
      const at = rnd() * 1024, y = rnd() * 700 - 200;
      x.strokeStyle = rnd() < 0.6 ? 'rgba(20,20,20,.09)' : 'rgba(255,255,255,.09)';
      x.lineWidth = 0.6 + rnd() * 1.1;
      x.beginPath();
      x.moveTo(at, y);
      x.lineTo(at + (rnd() - 0.5) * 14, y + 260 + rnd() * 500);
      x.stroke();
    }
  }
  const map = texture(cv);
  map.anisotropy = 8;
  // the body of the hair first, then its fine ends, which fade out softly over whatever is behind them
  const look = { map, vertexColors: true, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.55, roughness: who.locks === 'afro01' ? 0.85 : 0.62 };
  const body = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ ...look, alphaTest: 0.6 }));
  const ends = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ ...look, transparent: true, depthWrite: false, alphaTest: 0.03 }));
  body.castShadow = body.receiveShadow = ends.receiveShadow = true;
  ends.renderOrder = 2;
  return [body, ends];
}
