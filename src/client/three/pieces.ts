/**
 * Turned-wood style pieces built from lathe profiles (no model files to load):
 * ivory and ebony with a lacquer finish, and a thin gold band on kings and queens.
 */
import * as THREE from 'three';

const cache = new Map<string, THREE.BufferGeometry>();
const mats = new Map<string, THREE.Material>();

function mat(kind: 'w' | 'b' | 'gold' | 'wKing' | 'bKing'): THREE.Material {
  let m = mats.get(kind);
  if (m) return m;
  if (kind === 'gold') m = new THREE.MeshPhysicalMaterial({ color: 0xd8ae3c, metalness: 1, roughness: 0.28 });
  else if (kind === 'wKing') m = new THREE.MeshPhysicalMaterial({ color: 0xcdb98c, roughness: 0.4, clearcoat: 0.6 });
  else if (kind === 'bKing') m = new THREE.MeshPhysicalMaterial({ color: 0x4a3a2e, roughness: 0.35, clearcoat: 0.8 });
  else if (kind === 'w')
    m = new THREE.MeshPhysicalMaterial({ color: 0xf1e7cf, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.4, sheenColor: new THREE.Color(0xfff6e0) });
  else m = new THREE.MeshPhysicalMaterial({ color: 0x241c17, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 });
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
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), mat('gold'));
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
    const band = new THREE.Mesh(torusGeo('band' + k, k === 'q' ? 0.215 : 0.225, 0.018), mat('gold'));
    band.rotation.x = Math.PI / 2;
    band.position.y = k === 'q' ? 0.78 : 0.84;
    grp.add(band);
  }
  if (k === 'q') {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const pearl = new THREE.Mesh(sphereGeo('pearl', 0.035), mat('gold'));
      pearl.position.set(Math.cos(a) * 0.22, 1.1, Math.sin(a) * 0.22);
      grp.add(pearl);
    }
  }
  if (k === 'k') {
    const v = new THREE.Mesh(boxGeo('crossV', 0.07, 0.26, 0.07), mat('gold'));
    v.position.y = 1.31;
    const h = new THREE.Mesh(boxGeo('crossH', 0.2, 0.07, 0.07), mat('gold'));
    h.position.y = 1.34;
    grp.add(v, h);
  }
  if (k === 'b') {
    // the mitre's slit
    const slit = new THREE.Mesh(boxGeo('slit', 0.025, 0.16, 0.4), new THREE.MeshBasicMaterial({ color: c === 'w' ? 0x6b5a3a : 0x0a0806 }));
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
    const body = new THREE.Mesh(lathe('disc', [[0, 0], [0.37, 0], [0.4, 0.03], [0.4, 0.12], [0.37, 0.15], [0.3, 0.15], [0.29, 0.13], [0, 0.13]], 56), mat(c));
    d.add(body);
    const ring = new THREE.Mesh(torusGeo('ringDisc', 0.2, 0.014), mat(c === 'w' ? 'wKing' : 'bKing'));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.135;
    d.add(ring);
    const ring2 = new THREE.Mesh(torusGeo('ringDisc2', 0.1, 0.012), mat(c === 'w' ? 'wKing' : 'bKing'));
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.135;
    d.add(ring2);
    return d;
  };
  grp.add(disc());
  if (king) {
    const top = disc();
    top.position.y = 0.155;
    grp.add(top);
    const crown = new THREE.Mesh(torusGeo('crown', 0.24, 0.025), mat('gold'));
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.3;
    grp.add(crown);
    const gem = new THREE.Mesh(sphereGeo('gem', 0.06), mat('gold'));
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
