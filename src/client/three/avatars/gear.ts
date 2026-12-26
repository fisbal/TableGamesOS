/** Hats, jewels and clothes of the androids. Sizes in metres on the resting figure. */
import * as THREE from 'three';
import { clamp, enamel, metal, mix, smooth, starShape } from '../podium/kit';
import type { Look } from '../../../shared/avatars';
import { SKULL } from './hair';
import { at, SHAPES } from './body';

const HX = 0.103, HZ = 0.137; // the head with hair, at the height hats sit
const HY = SKULL.y + 0.056;
const cloth = (c: string, over: Partial<THREE.MeshPhysicalMaterialParameters> = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.72, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(c), side: THREE.DoubleSide, ...over });
const V2 = (a: [number, number][]) => a.map(([x, y]) => new THREE.Vector2(x, y));
/** A turned shape, stretched to the oval of the head. */
function turned(pts: [number, number][], m: THREE.Material, y = HY, n = 72) {
  const curve = new THREE.SplineCurve(V2(pts)).getPoints(pts.length * 8).map((p) => new THREE.Vector2(Math.max(0.0001, p.x), p.y));
  const g = new THREE.LatheGeometry(curve, n);
  g.scale(HX, 1, HZ);
  const o = new THREE.Mesh(g, m);
  o.position.set(0, y, -0.004);
  return o;
}
const band = (r: number, y0: number, y1: number, m: THREE.Material, base = HY) => turned([[r, y0], [r + 0.012, (y0 + y1) / 2], [r, y1]], m, base);
/** Moves every point of a mesh. */
function warp(o: THREE.Mesh, f: (v: THREE.Vector3) => void) {
  const p = o.geometry.attributes.position!, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    f(v.fromBufferAttribute(p, i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  o.geometry.computeVertexNormals();
  return o;
}

function hat(l: Look): THREE.Object3D | null {
  const c = l.hatColor ?? l.accent, g = new THREE.Group();
  switch (l.hat) {
    case 'crown': {
      const gold = metal('gold', { color: c, side: THREE.DoubleSide });
      const N = 160, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, k = Math.abs(((i / N) * 8) % 1 - 0.5) * 2;
        const h = 0.05 + 0.05 * k ** 1.5;
        for (const [r, y] of [[1.02, 0], [1.05, 0.02], [1.0 + 0.13 * (h / 0.1), h]] as const) pos.push(Math.sin(a) * HX * r, y, Math.cos(a) * HZ * r);
        if (i < N) for (const j of [0, 1]) { const q = i * 3 + j; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
      }
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      b.setIndex(idx);
      b.computeVertexNormals();
      g.add(new THREE.Mesh(b, gold));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.075, 12, 80), gold);
      rim.scale.set(HX * 1.03, HZ * 1.03, 0.1);
      rim.rotation.x = Math.PI / 2;
      g.add(rim);
      const gems = ['#e0263f', '#2f7bff', '#1fc07a'];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 16, 12), gold);
        top.position.set(Math.sin(a) * HX * 1.13, 0.106, Math.cos(a) * HZ * 1.13);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 1), enamel(gems[i % 3]!, { emissive: gems[i % 3]!, emissiveIntensity: 0.35 }));
        gem.position.set(Math.sin(a) * HX * 1.07, 0.03, Math.cos(a) * HZ * 1.07);
        g.add(top, gem);
      }
      g.position.y = HY + 0.012;
      return g;
    }
    case 'tiara': {
      const m = metal('silver', { color: c });
      for (let i = -9; i <= 9; i++) {
        const a = i * 0.13, h = 0.052 * Math.cos(a * 1.15) ** 2 + 0.008;
        const s = new THREE.Mesh(new THREE.ConeGeometry(0.0055, h, 8), m);
        s.position.set(Math.sin(a) * HX * 1.0, h / 2, Math.cos(a) * HZ * 1.0);
        const j = new THREE.Mesh(new THREE.SphereGeometry(i ? 0.0052 : 0.0105, 14, 10), enamel(i ? '#ffffff' : l.eyes, { emissive: i ? '#a8b4ff' : l.eyes, emissiveIntensity: 0.4 }));
        j.position.copy(s.position).setY(h + 0.002);
        g.add(s, j);
      }
      const arc = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 10, 60, Math.PI * 0.86), m);
      arc.scale.set(HX, HZ, 0.1);
      arc.rotation.set(Math.PI / 2, 0, 0);
      arc.geometry.rotateZ(Math.PI * 0.07);
      g.add(arc);
      g.position.set(0, HY + 0.012, -0.004);
      g.rotation.x = -0.12;
      return g;
    }
    case 'fedora':
    case 'cowboy':
    case 'tophat': {
      const m = cloth(c, { roughness: l.hat === 'tophat' ? 0.4 : 0.8 });
      const cow = l.hat === 'cowboy';
      const crown = turned([[1.02, 0], [1.03, 0.03], [0.98, 0.07], [0.9, cow ? 0.125 : 0.105], [0.55, cow ? 0.142 : 0.118], [0, cow ? 0.138 : 0.112]], m);
      warp(crown, (v) => {
        // the crease along the top, and the pinch at the front
        const top = smooth(clamp((v.y - 0.06) / 0.06));
        v.y -= top * 0.03 * Math.exp(-((v.x / 0.028) ** 2)) * (v.z < 0.1 ? 1 : 0.6);
        v.x *= 1 - top * 0.26 * smooth(clamp(v.z / 0.1));
      });
      const R = cow ? 1.98 : 1.56;
      const brim = turned([[0.98, 0.004], [1.2, 0], [R - 0.12, cow ? 0.01 : -0.004], [R, cow ? 0.022 : 0.002], [R - 0.1, cow ? 0.004 : -0.01], [1.1, -0.01], [0.98, -0.004]], m);
      warp(brim, (v) => {
        const r = Math.hypot(v.x / HX, v.z / HZ), out = clamp((r - 1) / (R - 1));
        const s = Math.abs(v.x) / (HX * R);
        if (cow) { v.y += out * (0.095 * s ** 2.2 - 0.028 * (1 - s)); v.x *= 1 - 0.14 * out * s; }
        else v.y += out * (v.z > 0 ? -0.02 : 0.022) * Math.abs(v.z / HZ);
      });
      const ribbon = band(1.035, 0.006, 0.034, cloth(cow ? '#4c2c12' : l.accent, { roughness: 0.4 }));
      g.add(crown, brim, ribbon);
      if (cow) {
        const st = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape(0.017), { depth: 0.004, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015 }), metal('gold'));
        st.position.set(0, HY + 0.02, HZ * 1.03 + 0.001);
        g.add(st);
      }
      g.position.set(0, 0, 0);
      const w = new THREE.Group();
      w.add(g);
      g.position.y = -HY;
      w.position.set(0, HY + 0.008, 0);
      w.rotation.set(cow ? -0.1 : -0.06, 0, cow ? 0 : 0.12);
      return w;
    }
    case 'cap': {
      const m = cloth(c);
      g.add(turned([[1.04, 0], [1.05, 0.03], [0.9, 0.07], [0.5, 0.094], [0, 0.1]], m));
      return g;
    }
    case 'beret': {
      const m = cloth(c, { roughness: 0.9 });
      const b = turned([[0.98, 0], [1.02, 0.014], [1.5, 0.026], [1.56, 0.05], [1.25, 0.075], [0.6, 0.09], [0, 0.092]], m);
      warp(b, (v) => { v.x += clamp(v.y / 0.05) * 0.03; v.y -= clamp(v.y / 0.03) * (v.x + 0.03) * 0.24; v.z -= clamp(v.y / 0.04) * 0.02; });
      const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.016, 4, 8), m);
      stem.position.set(0.03, HY + 0.095, -0.02);
      g.add(b, stem, band(1.0, -0.004, 0.018, cloth('#20222c')));
      return g;
    }
    case 'sailor': {
      const m = cloth(c, { roughness: 0.55 });
      g.add(turned([[1.0, 0.03], [1.18, 0.05], [1.42, 0.064], [1.38, 0.08], [0.9, 0.092], [0, 0.094]], m), band(1.02, -0.004, 0.042, cloth('#13233c')));
      const visor = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 10, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.36, Math.PI * 0.16), enamel('#0c0f16', { side: THREE.DoubleSide, roughness: 0.15 }));
      visor.scale.set(HX * 1.14, 0.075, HZ * 1.42);
      visor.position.set(0, HY - 0.026, -0.012);
      g.add(visor);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0028, 8, 24), metal('gold'));
      ring.position.set(0, HY + 0.024, HZ * 1.03 + 0.002);
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.03, 0.004), metal('gold'));
      stem.position.copy(ring.position);
      g.add(ring, stem);
      return g;
    }
    case 'toque': {
      const m = cloth(c, { roughness: 0.85 });
      const puff = turned([[1.0, 0.055], [1.12, 0.075], [1.42, 0.13], [1.34, 0.175], [0.95, 0.19], [0.4, 0.182], [0, 0.178]], m, HY, 120);
      warp(puff, (v) => { const a = Math.atan2(v.z, v.x), k = 1 + 0.055 * Math.sin(a * 11) * clamp((v.y - 0.05) / 0.06); v.x *= k; v.z *= k; v.x += (v.y - 0.05) * 0.14; });
      g.add(puff, band(1.02, -0.006, 0.066, m));
      return g;
    }
    case 'headphones': {
      const m = enamel(c), dark = enamel('#1a1c22');
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.0105, 14, 48, Math.PI), m);
      arc.scale.set(0.98, 1.22, 1.5);
      arc.position.set(0, SKULL.y - 0.005, -0.008);
      g.add(arc);
      for (const s of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.047, 0.03, 36), m);
        const pad = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.013, 12, 32), dark);
        const lamp = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.003, 8, 32), new THREE.MeshBasicMaterial({ color: l.eyes }));
        cup.rotation.z = Math.PI / 2;
        pad.rotation.y = lamp.rotation.y = Math.PI / 2;
        cup.position.set(s * 0.122, SKULL.y - 0.012, -0.008);
        pad.position.set(s * 0.105, SKULL.y - 0.012, -0.008);
        lamp.position.set(s * 0.1375, SKULL.y - 0.012, -0.008);
        g.add(cup, pad, lamp);
      }
      return g;
    }
    case 'headband': {
      const b = band(1.02, -0.026, 0.012, cloth(c));
      b.position.y = HY + 0.012;
      g.add(b);
      if (l.hair === 'topknot') {
        for (const s of [-1, 1]) {
          const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.026, 0.17, 1, 10), cloth(c));
          warp(tail, (v) => { const k = 0.5 - v.y / 0.17; v.z = -0.03 * Math.sin(k * 3) - k * 0.05; v.x += s * k * 0.05; });
          tail.position.set(s * 0.012, HY - 0.08, -HZ * 1.03);
          g.add(tail);
        }
      }
      return g;
    }
    case 'space': {
      const shell = enamel(c);
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.192, 48, 36), new THREE.MeshPhysicalMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0.1, clearcoat: 1, side: THREE.FrontSide, depthWrite: false }));
      glass.position.set(0, SKULL.y - 0.005, 0.01);
      glass.scale.set(0.92, 1, 1);
      glass.renderOrder = 5;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.022, 16, 48), shell);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, SKULL.y - 0.158, -0.004);
      const back = new THREE.Mesh(new THREE.SphereGeometry(0.196, 40, 28, Math.PI, Math.PI, 0.25, Math.PI * 0.64), enamel(c, { side: THREE.DoubleSide }));
      back.position.copy(glass.position);
      back.scale.set(0.92, 1, 1);
      g.add(glass, ring, back);
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.026, 32), enamel(l.accent));
        ear.rotation.z = Math.PI / 2;
        ear.position.set(s * 0.184, SKULL.y - 0.005, 0.0);
        g.add(ear);
      }
      return g;
    }
    case 'cat': {
      for (const s of [-1, 1]) {
        const sh = new THREE.Shape();
        sh.moveTo(-0.034, 0); sh.quadraticCurveTo(-0.02, 0.045, s * 0.012, 0.07); sh.quadraticCurveTo(0.028, 0.035, 0.034, 0); sh.closePath();
        const ear = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.005, bevelSegments: 4, curveSegments: 16 }), enamel(l.hairColor));
        const inn = new THREE.Mesh(ear.geometry, enamel(c, { emissive: c, emissiveIntensity: 0.5 }));
        inn.scale.set(0.62, 0.66, 1.12);
        inn.position.set(0, 0.008, 0.002);
        ear.add(inn);
        ear.position.set(s * 0.062, SKULL.y + 0.118, -0.005);
        ear.rotation.set(-0.08, s * 0.16, -s * 0.36);
        g.add(ear);
      }
      return g;
    }
  }
  return null;
}

/** Everything worn on the head. */
export function headGear(l: Look): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const h = hat(l);
  if (h) out.push(h);
  const x = l.extras ?? [], c = l.extraColor ?? l.accent;
  if (x.includes('earrings'))
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0032, 10, 32), metal('gold'));
      r.position.set(s * 0.102, SKULL.y - 0.085, 0.012);
      r.rotation.y = Math.PI / 2 - s * 0.5;
      out.push(r);
    }
  if (x.includes('flower')) {
    const f = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.016, 18, 12), enamel(c));
      const a = (i / 6) * Math.PI * 2;
      p.scale.set(1, 1, 0.42);
      p.position.set(Math.cos(a) * 0.019, Math.sin(a) * 0.019, 0);
      f.add(p);
    }
    const mid = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 16, 12), metal('gold'));
    mid.position.z = 0.007;
    f.add(mid);
    f.position.set(0.088, SKULL.y + 0.056, 0.068);
    f.rotation.set(-0.25, 0.85, 0);
    out.push(f);
  }
  const glasses = x.includes('shades') ? 'shades' : x.includes('roundGlasses') ? 'round' : x.includes('starGlasses') ? 'star' : null;
  if (glasses) {
    const g = new THREE.Group();
    const frame = glasses === 'shades' ? enamel('#101116') : metal('gold', { color: c });
    if (glasses === 'round') frame.copy(enamel(c));
    const glass = new THREE.MeshPhysicalMaterial({ color: c, transparent: true, opacity: glasses === 'shades' ? 0.62 : 0.16, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    for (const s of [-1, 1]) {
      const sh = glasses === 'star' ? starShape(0.043, 0.6) : new THREE.Shape();
      if (glasses === 'round') sh.absarc(0, 0, 0.031, 0, Math.PI * 2);
      if (glasses === 'shades') { sh.moveTo(-0.033, 0.02); sh.lineTo(0.033, 0.02); sh.quadraticCurveTo(0.037, -0.03, 0.0, -0.028); sh.quadraticCurveTo(-0.035, -0.028, -0.033, 0.02); }
      const pts = sh.getPoints(18).map((p) => new THREE.Vector3(p.x, p.y, 0));
      const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.2), 90, glasses === 'star' ? 0.0042 : 0.0036, 10, true), frame);
      const lens = new THREE.Mesh(new THREE.ShapeGeometry(sh, 18), glass);
      const e = new THREE.Group();
      e.add(rim, lens);
      e.position.set(s * 0.038, SKULL.y - 0.004, 0.142);
      e.rotation.y = s * 0.24;
      g.add(e);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.071, SKULL.y + 0.008, 0.132), new THREE.Vector3(s * 0.099, SKULL.y + 0.006, 0.08), new THREE.Vector3(s * 0.103, SKULL.y, 0)]), 20, 0.0032, 8), frame);
      g.add(arm);
    }
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.0034, 0.014, 4, 8), frame);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, SKULL.y + 0.004, 0.148);
    g.add(bridge);
    out.push(g);
  }
  return out;
}

/** Worn around the neck or on the back: follows the chest. */
export function chestGear(l: Look, wide: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], x = l.extras ?? [], c = l.extraColor ?? l.accent;
  if (x.includes('bowtie')) {
    const g = new THREE.Group(), m = cloth(c, { roughness: 0.4 });
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.058, 24), m);
      w.rotation.z = s * Math.PI * 0.5;
      w.scale.set(1, 1, 0.45);
      w.position.x = s * 0.03;
      g.add(w);
    }
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.0125, 16, 12), m));
    g.position.set(0, 1.482, 0.062);
    g.rotation.x = -0.35;
    out.push(g);
  }
  if (x.includes('pearls')) {
    const m = new THREE.MeshPhysicalMaterial({ color: l.sleeve === 0 && c === '#f6c544' ? c : '#fbf4ea', roughness: 0.18, clearcoat: 1, sheen: 1, sheenColor: new THREE.Color('#ffd9e8') });
    for (const [n, rx, rz, y, dy, r] of [[34, 0.079, 0.082, 1.488, 0.045, 0.0078], [42, 0.095, 0.1, 1.478, 0.085, 0.0078]] as const)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, f = Math.max(0, Math.cos(a));
        const p = new THREE.Mesh(pearl, m);
        p.scale.setScalar(r);
        p.position.set(Math.sin(a) * rx, y - dy * f ** 1.5, -0.018 + Math.cos(a) * rz + dy * f * 0.42);
        out.push(p);
      }
  }
  if (x.includes('medallion')) {
    const m = metal('gold');
    const pts = Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * Math.PI * 2, f = (1 + Math.cos(a)) / 2; return new THREE.Vector3(Math.sin(a) * 0.078, 1.5 - 0.17 * f ** 2.2, -0.045 + 0.175 * f ** 0.8); });
    out.push(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, 0.0042, 8, true), m));
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.008, 40), m);
    d.rotation.x = Math.PI / 2 - 0.1;
    d.position.set(0, 1.308, 0.139);
    const st = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape(0.02), { depth: 0.004, bevelEnabled: false }), enamel('#fff3c0', { emissive: '#ffce3a', emissiveIntensity: 0.4 }));
    st.position.set(0, 1.308, 0.141);
    out.push(d, st);
  }
  if (x.includes('scarf')) {
    const m = cloth(c);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.024, 16, 56), m);
    warp(ring, (v) => { const a = Math.atan2(v.y, v.x); v.z += 0.004 * Math.sin(a * 9); });
    ring.rotation.x = Math.PI / 2 + 0.24;
    ring.scale.set(1.05, 1.02, 1.15);
    ring.position.set(0, 1.503, -0.016);
    const drop = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.014, 6, 12, 2), m);
    warp(drop, (v) => { const k = 0.5 - v.y / 0.17; v.x *= 0.7 + 0.6 * k; v.z += 0.006 * Math.sin(v.x * 160) + 0.028 * Math.sin(k * 2); });
    drop.position.set(0.042, 1.4, 0.092);
    drop.rotation.z = 0.12;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.027, 20, 14), m);
    knot.position.set(0.033, 1.482, 0.072);
    out.push(ring, drop, knot);
  }
  if (x.includes('pack')) {
    const m = enamel(c), o = enamel(l.accent);
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.17, 8, 24), m);
    b.scale.set(1.25, 1, 0.62);
    b.position.set(0, 1.31, -0.165);
    out.push(b);
    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 24), o);
      t.position.set(s * 0.09, 1.3, -0.225);
      const n = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.05, 24, 1, true), metal('silver', { side: THREE.DoubleSide }));
      n.position.set(s * 0.09, 1.16, -0.225);
      out.push(t, n);
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.018), enamel('#39424f'));
    plate.position.set(0, 1.27, 0.142);
    for (let i = 0; i < 3; i++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 10), new THREE.MeshBasicMaterial({ color: ['#6fd6ff', '#ff8a3d', '#8dff72'][i] }));
      lamp.position.set(-0.03 + i * 0.03, 1.27, 0.153);
      out.push(lamp);
    }
    out.push(plate);
  }
  if (x.includes('cape')) {
    const m = metal('gold');
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), m);
      b.position.set(s * (0.105 + wide), 1.462, 0.045);
      out.push(b);
    }
    const chain = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.105 - wide, 1.462, 0.05), new THREE.Vector3(0, 1.395, 0.17), new THREE.Vector3(0.105 + wide, 1.462, 0.05)), 40, 0.0045, 8), m);
    out.push(chain);
  }
  return out;
}
const pearl = new THREE.SphereGeometry(1, 14, 10);
pearl.userData.keep = true;

/** Cloth sheet around the hips. Returned in resting metres, with the bones each point follows. */
export function hipCloth(l: Look): { g: THREE.BufferGeometry; m: THREE.Material; bones: string[]; index: number[]; weight: number[] } | null {
  const x = l.extras ?? [], kind = x.includes('gown') ? 'gown' : x.includes('skirt') ? 'skirt' : x.includes('tails') ? 'tails' : null;
  if (!kind) return null;
  const N = 108, M = 26, c = kind === 'tails' ? l.top : l.extraColor ?? l.accent, sh = SHAPES[l.build];
  const y0 = kind === 'tails' ? 1.06 : 1.1, y1 = kind === 'gown' ? 0.36 : kind === 'skirt' ? 0.76 : 0.52;
  const gap = kind === 'tails' ? 1.72 : 0; // open at the front, radians each side
  const pos: number[] = [], idx: number[] = [], index: number[] = [], weight: number[] = [], col: number[] = [];
  const a0 = new THREE.Color(c), a1 = new THREE.Color(kind === 'tails' ? c : l.trim), k = new THREE.Color();
  const bones = ['Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'];
  for (let i = 0; i <= N; i++) {
    const a = gap + (i / N) * (Math.PI * 2 - gap * 2), s = Math.sin(a), co = Math.cos(a);
    for (let j = 0; j <= M; j++) {
      const t = j / M, y = mix(y0, y1, t);
      // just outside the body: the trunk above, the thighs below
      const low = smooth(clamp((1.03 - y) / 0.13));
      let rx = mix(at(sh.wide, y) + 0.01, 0.216 * sh.legs, low), rz = mix((co > 0 ? at(sh.front, y) : at(sh.back, y)) + 0.012, co > 0 ? 0.142 : 0.158, low);
      const out = kind === 'gown' ? 0.085 * smooth(clamp((t - 0.35) / 0.65)) : kind === 'skirt' ? 0.1 * t ** 1.3 : 0.05 * t;
      const pleat = (kind === 'tails' ? 0.004 : kind === 'skirt' ? 0.013 : 0.012) * t * Math.sin(a * (kind === 'skirt' ? 18 : 13));
      rx += out + pleat;
      rz += out + pleat;
      pos.push(s * rx, y - (kind === 'skirt' ? 0.012 * t * Math.cos(a * 18) * 0.5 : 0), 0.004 + co * rz);
      // each side follows its own leg; the middle shares both
      const side = smooth(clamp(0.5 + (s * rx) / 0.16));
      const free = smooth(clamp((t - (kind === 'gown' ? 0.1 : 0.16)) / 0.6)) * (kind === 'tails' ? 0.62 : 0.86);
      const knee = kind === 'gown' ? smooth(clamp((0.62 - y) / 0.22)) * 0.5 : 0;
      const w = [1 - free, free * side * (1 - knee), free * (1 - side) * (1 - knee), free * side * knee, free * (1 - side) * knee];
      const order = [0, 1, 2, 3, 4].sort((p, q) => w[q]! - w[p]!).slice(0, 4), sum = order.reduce((q, o) => q + w[o]!, 0);
      for (const o of order) { index.push(o); weight.push(w[o]! / sum); }
      k.copy(a0);
      if (t > 0.95 && kind !== 'tails') k.copy(a1);
      else if (t < 0.06) k.copy(a1);
      col.push(k.r, k.g, k.b);
      if (i < N && j < M) { const q = i * (M + 1) + j; idx.push(q, q + 1, q + M + 1, q + 1, q + M + 2, q + M + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { g, m: cloth('#ffffff', { vertexColors: true, roughness: l.pattern === 'sequins' ? 0.35 : 0.6, metalness: l.pattern === 'sequins' ? 0.35 : 0 }), bones, index, weight };
}

/** The cape, hung on its own short chain of bones so that it can fly. */
export function buildCape(l: Look, wide: number) {
  const N = 40, M = 30, L = 5, len = 1.02;
  const bones = Array.from({ length: L }, () => new THREE.Bone());
  bones.forEach((b, i) => {
    if (i) { bones[i - 1]!.add(b); b.position.y = -len / L; }
  });
  const pos: number[] = [], idx: number[] = [], si: number[] = [], sw: number[] = [], col: number[] = [];
  const c0 = new THREE.Color(l.extraColor ?? l.accent), c1 = new THREE.Color(l.trim);
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1;
    for (let j = 0; j <= M; j++) {
      const t = j / M, w = (0.135 + wide) * (1 + 1.05 * t ** 0.8);
      // wraps over the shoulders at the top, folds below
      pos.push(u * w, -t * len + 0.012 * (1 - u * u) * (1 - t), 0.105 * u ** 4 * (1 - t) ** 2 - 0.03 * (1 - u * u) + (0.004 + 0.024 * t) * Math.sin(u * 15));
      const f = t * L - 0.5, b = clamp(Math.floor(f), 0, L - 1), q = clamp(f - b), n = Math.min(L - 1, b + 1);
      si.push(b, n, 0, 0);
      sw.push(1 - q, q, 0, 0);
      const e = t > 0.955 || Math.abs(u) > 0.955 ? c1 : c0;
      col.push(e.r, e.g, e.b);
      if (i < N && j < M) { const v = i * (M + 1) + j; idx.push(v, v + M + 1, v + 1, v + 1, v + M + 1, v + M + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.SkinnedMesh(g, cloth('#ffffff', { vertexColors: true, roughness: 0.55 }));
  m.add(bones[0]!);
  bones[0]!.updateMatrixWorld(true);
  m.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  m.frustumCulled = false;
  m.castShadow = true;
  m.position.set(0, 1.468, -0.118);
  return { mesh: m, bones };
}
