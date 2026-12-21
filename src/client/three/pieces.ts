/**
 * Turned-wood style pieces built from lathe profiles (no model files to load):
 * boxwood and rosewood with a satin finish, like a wooden club tournament set.
 */
import * as THREE from 'three';

const cache = new Map<string, THREE.BufferGeometry>();
const mats = new Map<string, THREE.Material>();

/** Turned-wood texture: grain running up the piece (u goes around, v goes up). */
function woodTexture(base: string, dark: string, light: string, seed: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, c.width, c.height);
  let s = seed * 7919 + 17;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * c.width;
    g.strokeStyle = rnd() < 0.65 ? dark : light;
    g.globalAlpha = 0.12 + rnd() * 0.22;
    g.lineWidth = 0.8 + rnd() * 2.6;
    g.beginPath();
    g.moveTo(x, 0);
    const amp = 2 + rnd() * 6, f = 0.006 + rnd() * 0.012, ph = rnd() * 6;
    for (let y = 0; y <= c.height; y += 8) g.lineTo(x + Math.sin(y * f + ph) * amp, y);
    g.stroke();
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function mat(kind: 'w' | 'b' | 'wKing' | 'bKing'): THREE.Material {
  let m = mats.get(kind);
  if (m) return m;
  // boxwood and rosewood with a satin oil finish, like a club tournament set
  if (kind === 'w') m = new THREE.MeshPhysicalMaterial({ map: woodTexture('#d2a468', '#9b6a35', '#e8c48c', 3), roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  else if (kind === 'b') m = new THREE.MeshPhysicalMaterial({ map: woodTexture('#4a2516', '#26100a', '#6a3a26', 5), roughness: 0.38, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  else if (kind === 'wKing') m = new THREE.MeshPhysicalMaterial({ color: 0x8f6534, roughness: 0.5 });
  else m = new THREE.MeshPhysicalMaterial({ color: 0x24100a, roughness: 0.45 });
  mats.set(kind, m);
  return m;
}

/** Profile points are [radius, height]. */
function lathe(key: string, pts: [number, number][], segs = 48) {
  let g = cache.get(key);
  if (!g) {
    g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);
    g.computeVertexNormals();
    cache.set(key, g);
  }
  return g;
}

const ball = (cx: number, cy: number, r: number, from = -90, to = 90, steps = 10): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    out.push([Math.max(0, cx + Math.cos(a) * r), cy + Math.sin(a) * r]);
  }
  return out;
};

const BASE: [number, number][] = [
  [0, 0], [0.36, 0], [0.37, 0.03], [0.36, 0.07], [0.32, 0.1], [0.33, 0.13], [0.3, 0.16], [0.25, 0.18],
];

const PROFILES: Record<string, [number, number][]> = {
  p: [...BASE, [0.19, 0.22], [0.14, 0.32], [0.12, 0.4], [0.2, 0.43], [0.21, 0.46], [0.13, 0.48], ...ball(0, 0.62, 0.155, -65, 90)],
  r: [...BASE, [0.24, 0.22], [0.2, 0.34], [0.19, 0.56], [0.25, 0.62], [0.27, 0.66], [0.27, 0.84], [0.2, 0.84], [0.2, 0.78], [0, 0.78]],
  b: [...BASE, [0.21, 0.22], [0.15, 0.36], [0.11, 0.56], [0.2, 0.6], [0.2, 0.63], [0.12, 0.66], [0.17, 0.72], [0.19, 0.8], [0.17, 0.9], [0.11, 0.98], [0.04, 1.03], [0.06, 1.05], ...ball(0, 1.09, 0.05, -50, 90, 6)],
  q: [...BASE, [0.23, 0.22], [0.16, 0.4], [0.12, 0.72], [0.22, 0.76], [0.22, 0.8], [0.13, 0.83], [0.17, 0.92], [0.24, 1.08], [0.2, 1.1], [0.12, 1.06], [0.06, 1.12], ...ball(0, 1.17, 0.065, -60, 90, 6)],
  k: [...BASE, [0.24, 0.22], [0.17, 0.42], [0.13, 0.78], [0.23, 0.82], [0.23, 0.86], [0.14, 0.89], [0.18, 0.98], [0.22, 1.12], [0.16, 1.15], [0.08, 1.17], [0.06, 1.2], [0, 1.2]],
  n: [...BASE, [0.24, 0.22], [0.25, 0.26], [0.27, 0.28], [0, 0.28]],
};

function knightHead(): THREE.BufferGeometry {
  let g = cache.get('knightHead');
  if (g) return g;
  const s = new THREE.Shape();
  // side silhouette of a horse head and neck (x = forward, y = up)
  s.moveTo(-0.22, 0.0);
  s.lineTo(0.2, 0.0);
  s.bezierCurveTo(0.2, 0.18, 0.1, 0.26, 0.08, 0.34);
  s.bezierCurveTo(0.16, 0.36, 0.3, 0.38, 0.36, 0.44);
  s.bezierCurveTo(0.4, 0.5, 0.36, 0.56, 0.28, 0.56);
  s.bezierCurveTo(0.2, 0.58, 0.12, 0.6, 0.06, 0.7);
  s.lineTo(0.04, 0.78);
  s.lineTo(-0.02, 0.72);
  s.bezierCurveTo(-0.12, 0.72, -0.2, 0.64, -0.24, 0.52);
  s.bezierCurveTo(-0.28, 0.38, -0.26, 0.2, -0.22, 0.0);
  g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.075, bevelSize: 0.05, bevelSegments: 6, curveSegments: 20 });
  g.translate(0, 0, -0.08);
  g.computeVertexNormals();
  cache.set('knightHead', g);
  return g;
}

/** Chess piece from a code such as "wq" or "bn". */
export function chessPiece(code: string): THREE.Object3D {
  const c = code[0] as 'w' | 'b';
  const k = code[1]!;
  const grp = new THREE.Group();
  const body = new THREE.Mesh(lathe('c' + k, PROFILES[k]!), mat(c));
  grp.add(body);
  if (k === 'r') {
    // crenellations
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(boxGeo('cren', 0.1, 0.09, 0.1), mat(c));
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      m.position.set(Math.cos(a) * 0.21, 0.885, Math.sin(a) * 0.21);
      m.rotation.y = -a;
      grp.add(m);
    }
  }
  if (k === 'n') {
    const head = new THREE.Mesh(knightHead(), mat(c));
    head.position.y = 0.24;
    // looks toward the other side, turned a little so its profile reads from the players' seats
    const turn = c === 'w' ? Math.PI / 2 + 0.75 : -Math.PI / 2 + 0.75;
    head.rotation.y = turn;
    grp.add(head);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), mat(c === 'w' ? 'wKing' : 'bKing'));
    const eye2 = eye.clone();
    // eyes sit on both cheeks: local (0.13, 0.56, ±0.155) turned like the head
    for (const [e, zz] of [[eye, 0.155], [eye2, -0.155]] as const) {
      const local = new THREE.Vector3(0.13, 0.56 + 0.24, zz);
      local.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      e.position.copy(local);
    }
    grp.add(eye, eye2);
  }
  if (k === 'q' || k === 'k') {
    const band = new THREE.Mesh(torusGeo('band' + k, k === 'q' ? 0.215 : 0.225, 0.018), mat(c));
    band.rotation.x = Math.PI / 2;
    band.position.y = k === 'q' ? 0.78 : 0.84;
    grp.add(band);
  }
  if (k === 'q') {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const pearl = new THREE.Mesh(sphereGeo('pearl', 0.035), mat(c));
      pearl.position.set(Math.cos(a) * 0.22, 1.1, Math.sin(a) * 0.22);
      grp.add(pearl);
    }
  }
  if (k === 'k') {
    const v = new THREE.Mesh(boxGeo('crossV', 0.07, 0.26, 0.07), mat(c));
    v.position.y = 1.31;
    const h = new THREE.Mesh(boxGeo('crossH', 0.2, 0.07, 0.07), mat(c));
    h.position.y = 1.34;
    grp.add(v, h);
  }
  if (k === 'b') {
    // the mitre's slit
    const slit = new THREE.Mesh(boxGeo('slit', 0.025, 0.16, 0.4), new THREE.MeshBasicMaterial({ color: c === 'w' ? 0x5a3a1c : 0x120805 }));
    slit.position.set(0.04, 0.88, 0);
    slit.rotation.z = -0.5;
    grp.add(slit);
  }
  grp.userData.shared = true;
  grp.userData.height = { p: 0.78, r: 0.93, n: 1.02, b: 1.14, q: 1.22, k: 1.44 }[k] ?? 1;
  return grp;
}

/** Checkers piece from "wm" / "bm" (man) or "wk" / "bk" (crowned king, two stacked). */
export function draughtsPiece(code: string): THREE.Object3D {
  const c = code[0] as 'w' | 'b';
  const king = code[1] === 'k';
  const grp = new THREE.Group();
  const disc = () => {
    const d = new THREE.Group();
    // turned disc: rounded edge, raised rim on top, a hollow centre with a small boss
    const prof: [number, number][] = [
      [0, 0], [0.34, 0], [0.375, 0.008], [0.395, 0.03], [0.4, 0.06], [0.398, 0.095], [0.388, 0.122], [0.37, 0.14],
      [0.345, 0.148], [0.315, 0.145], [0.3, 0.135], [0.29, 0.118], [0.27, 0.105], [0.2, 0.1], [0.14, 0.102],
      [0.13, 0.112], [0.11, 0.118], [0.08, 0.112], [0.06, 0.104], [0, 0.104],
    ];
    const body = new THREE.Mesh(lathe('disc', prof, 64), mat(c));
    d.add(body);
    return d;
  };
  grp.add(disc());
  if (king) {
    const top = disc();
    top.position.y = 0.155;
    grp.add(top);
    const crown = new THREE.Mesh(torusGeo('crown', 0.24, 0.025), mat(c === 'w' ? 'wKing' : 'bKing'));
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.3;
    grp.add(crown);
    const gem = new THREE.Mesh(sphereGeo('gem', 0.06), mat(c === 'w' ? 'wKing' : 'bKing'));
    gem.position.y = 0.3;
    grp.add(gem);
  }
  grp.userData.shared = true;
  return grp;
}

function boxGeo(key: string, x: number, y: number, z: number) {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = new THREE.BoxGeometry(x, y, z)));
  return g;
}
function torusGeo(key: string, r: number, t: number) {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = new THREE.TorusGeometry(r, t, 12, 64)));
  return g;
}
function sphereGeo(key: string, r: number) {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = new THREE.SphereGeometry(r, 16, 12)));
  return g;
}
