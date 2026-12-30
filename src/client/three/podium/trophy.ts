/**
 * The trophies: one cup for each game (its own bowl, handles, enamel and figure on top),
 * and the silver and bronze medals. All drawn from code, no pictures or model files.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chessPiece, draughtsPiece } from '../pieces';
import { horseBody } from '../race/horse';
import { canvas, clamp, DISPLAY, drawLaurel, enamel, metal, starShape, texture, type Metal } from './kit';

interface Style {
  /** bowl outline: [radius, height] from the stem to the lip */
  bowl: [number, number][];
  handle: 'ear' | 'scroll' | 'wing' | 'ring';
  accent: string;
}

const CLASSIC: Style['bowl'] = [[0.03, 0], [0.07, 0.012], [0.115, 0.05], [0.145, 0.11], [0.16, 0.18], [0.168, 0.25], [0.178, 0.29]];
const TALL: Style['bowl'] = [[0.03, 0], [0.06, 0.015], [0.095, 0.06], [0.122, 0.13], [0.142, 0.21], [0.16, 0.29], [0.18, 0.33]];
const WIDE: Style['bowl'] = [[0.03, 0], [0.09, 0.012], [0.15, 0.05], [0.18, 0.1], [0.19, 0.16], [0.192, 0.21], [0.202, 0.24]];
const URN: Style['bowl'] = [[0.03, 0], [0.08, 0.015], [0.135, 0.06], [0.166, 0.13], [0.17, 0.19], [0.158, 0.25], [0.176, 0.29]];

const STYLES: Record<string, Style> = {
  surpass: { bowl: TALL, handle: 'scroll', accent: '#1f3f9e' },
  jokero: { bowl: URN, handle: 'ear', accent: '#b3274a' },
  finalo: { bowl: CLASSIC, handle: 'wing', accent: '#6b4fd6' },
  trento: { bowl: URN, handle: 'wing', accent: '#b3261a' },
  gribouille: { bowl: CLASSIC, handle: 'scroll', accent: '#1f7fb8' },
  chevaux: { bowl: WIDE, handle: 'scroll', accent: '#8a3b12' },
  cascade: { bowl: TALL, handle: 'wing', accent: '#17946a' },
  greedy: { bowl: WIDE, handle: 'ring', accent: '#c0402c' },
  lettra: { bowl: CLASSIC, handle: 'ear', accent: '#7a4a20' },
  chess: { bowl: URN, handle: 'scroll', accent: '#17130e' },
  checkers: { bowl: WIDE, handle: 'ear', accent: '#7a2418' },
  loto: { bowl: WIDE, handle: 'scroll', accent: '#7d1024' },
  klondike: { bowl: CLASSIC, handle: 'scroll', accent: '#b0202a' },
  mahjong: { bowl: URN, handle: 'ring', accent: '#1f8a5a' },
  spider: { bowl: TALL, handle: 'ear', accent: '#5b3fa8' },
  sudoku: { bowl: CLASSIC, handle: 'ring', accent: '#2563b8' },
  blocks: { bowl: WIDE, handle: 'wing', accent: '#a05a22' },
};

const BASE_H = 0.13;
const STEM_H = 0.13;
const TW = 1024;
const TH = 420;

export interface Trophy {
  group: THREE.Group;
  /** where the hands go, in the trophy's own space */
  grips: { left: THREE.Vector3; right: THREE.Vector3; under: THREE.Vector3 };
  height: number;
  /** middle of the engraved band, in the trophy's own space */
  band: THREE.Vector3;
  /** writes the name: 0 = blank, 1 = written; `heat` = glow of the fresh letters; without `paint` only the tool moves on */
  engrave(k: number, heat: number, paint?: boolean): void;
  /** where the engraving point is now */
  tip(out: THREE.Vector3): THREE.Vector3;
  spin?: THREE.Object3D;
}

const box = (x: number, y: number, z: number, r = 0.01) => new RoundedBoxGeometry(x, y, z, 3, r);
const at = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => (o.position.set(x, y, z), o);
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
  const o = new THREE.Mesh(g, m);
  o.castShadow = true;
  return o;
};

function smoothProfile(pts: [number, number][], n = 40) {
  return new THREE.CatmullRomCurve3(pts.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal').getPoints(n).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
}

const lathe = (pts: [number, number][], m: THREE.Material, seg = 64) => mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), m);

function tube(pts: [number, number, number][], r: number, m: THREE.Material) {
  return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 48, r, 10), m);
}

function handles(kind: Style['handle'], lip: number, h: number, side: (y: number) => number, m: THREE.Material) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const p = (x: number, y: number): [number, number, number] => [s * x, y * h, 0];
    if (kind === 'ear') g.add(tube([p(side(0.86) - 0.004, 0.86), p(lip + 0.05, 1.0), p(lip + 0.105, 0.86), p(lip + 0.09, 0.55), p(side(0.3) + 0.04, 0.3), p(side(0.2) - 0.004, 0.2)], 0.0125, m));
    if (kind === 'scroll') {
      g.add(tube([p(side(0.84) - 0.004, 0.84), p(lip + 0.05, 1.08), p(lip + 0.11, 1.0), p(lip + 0.1, 0.68), p(lip + 0.03, 0.4), p(side(0.26) + 0.004, 0.26), p(side(0.26) + 0.012, 0.1), p(side(0.26) + 0.05, 0.1)], 0.0115, m));
      g.add(at(mesh(new THREE.SphereGeometry(0.02, 16, 12), m), s * (side(0.26) + 0.055), 0.1 * h, 0));
    }
    if (kind === 'ring') {
      g.add(at(mesh(new THREE.TorusGeometry(0.068, 0.0125, 12, 40), m), s * (side(0.62) + 0.066), h * 0.62, 0));
      g.add(at(mesh(new THREE.SphereGeometry(0.02, 16, 12), m), s * (side(0.62) + 0.134), h * 0.62, 0));
    }
    if (kind === 'wing')
      for (let i = 0; i < 4; i++) {
        const k = i / 3;
        g.add(tube([p(side(0.86 - k * 0.52) - 0.004, 0.86 - k * 0.52), p(lip + 0.055 - k * 0.012, 0.92 - k * 0.42), p(lip + 0.125 - k * 0.035, 1.2 - k * 0.5)], 0.013 - k * 0.002, m));
        g.add(at(mesh(new THREE.SphereGeometry(0.0145, 12, 10), m), s * (lip + 0.125 - k * 0.035), (1.2 - k * 0.5) * h, 0));
      }
  }
  return g;
}

/* ------------------------------------------------------- figures on top */

function faceTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const [c, g] = canvas(w, h);
  draw(g);
  return texture(c);
}
/** A flat printed face laid just above a surface. */
function decal(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, over: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const px = 256;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: faceTexture(px, Math.round((px * h) / w), draw), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, ...over }),
  );
}
const letter = (g: CanvasRenderingContext2D, s: string, px: number, color: string, font = DISPLAY) => {
  g.fillStyle = color;
  g.font = `700 ${px}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(s, g.canvas.width / 2, g.canvas.height / 2 + px * 0.05);
};

/** Dresses a wooden piece in metal (its geometry is shared, so it is not freed). */
function gild(o: THREE.Object3D, m: THREE.Material) {
  o.traverse((x) => {
    if ((x as THREE.Mesh).isMesh) {
      (x as THREE.Mesh).material = m;
      x.castShadow = true;
      x.userData.keep = true;
    }
  });
  return o;
}

type Topper = (gold: THREE.Material, accent: string, name: string) => THREE.Object3D;

const TOPPERS: Record<string, Topper> = {
  // the Royal Court: a crown with velvet and stones
  surpass(gold, accent) {
    const g = new THREE.Group();
    g.add(lathe([[0.075, 0], [0.094, 0], [0.097, 0.01], [0.094, 0.034], [0.082, 0.036], [0.075, 0.03]], gold));
    g.add(at(mesh(new THREE.SphereGeometry(0.078, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), enamel('#7d1226', { roughness: 0.75, clearcoat: 0.1 })), 0, 0.03, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const c = Math.cos(a), s = Math.sin(a);
      g.add(tube([[c * 0.089, 0.03, s * 0.089], [c * 0.104, 0.085, s * 0.104], [c * 0.07, 0.13, s * 0.07], [0, 0.118, 0]], 0.0055, gold));
      g.add(at(mesh(new THREE.SphereGeometry(0.0125, 14, 10), gold), c * 0.105, 0.09, s * 0.105));
      g.add(at(mesh(new THREE.OctahedronGeometry(0.0125, 1), enamel(i % 2 ? '#d62d4a' : accent, { emissive: i % 2 ? '#d62d4a' : accent, emissiveIntensity: 0.35, roughness: 0.05 })), c * 0.0965, 0.018, s * 0.0965));
    }
    g.add(at(mesh(new THREE.SphereGeometry(0.02, 18, 14), gold), 0, 0.135, 0));
    g.add(at(starMesh(0.03, gold), 0, 0.178, -0.003));
    return g;
  },
  // a jester's hat with bells
  jokero(gold) {
    const g = new THREE.Group();
    const cols = ['#c42548', '#5b2fa0', '#e0a21c'];
    g.add(lathe([[0.06, 0], [0.074, 0], [0.078, 0.014], [0.074, 0.028], [0.06, 0.03]], gold));
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3 + Math.PI;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a) * 0.75);
      const path = new THREE.CatmullRomCurve3([[0.0, 0.015], [0.03, 0.09], [0.095, 0.145], [0.15, 0.1]].map(([r, y]) => new THREE.Vector3(dir.x * r!, y!, dir.z * r!)));
      const geo = new THREE.TubeGeometry(path, 30, 1, 16);
      // a horn: thick at the head, thin at the bell
      const pos = geo.attributes.position!;
      for (let k = 0; k <= 30; k++) {
        const c = path.getPointAt(k / 30);
        const r = 0.062 * (1 - k / 30) ** 0.8 + 0.009;
        for (let j = 0; j <= 16; j++) {
          const n = k * 17 + j;
          pos.setXYZ(n, c.x + (pos.getX(n) - c.x) * r, c.y + (pos.getY(n) - c.y) * r, c.z + (pos.getZ(n) - c.z) * r);
        }
      }
      geo.computeVertexNormals();
      g.add(mesh(geo, enamel(cols[i]!, { roughness: 0.42, clearcoat: 0.5 })));
      g.add(at(mesh(new THREE.SphereGeometry(0.022, 18, 14), gold), dir.x * 0.152, 0.088, dir.z * 0.152));
    }
    return g;
  },
  // the Prism, in Finalo's four colours
  finalo(gold) {
    const g = new THREE.Group();
    const cols = ['#ff7a5f', '#f5b32e', '#20b7b2', '#8a5cf0'].map((c) => new THREE.Color(c));
    const geo = new THREE.OctahedronGeometry(0.085);
    // one colour for each corner of the front, the same again behind
    const src = geo.attributes.position!;
    const faceColour = (f: number) => {
      const sum = (k: 'getX' | 'getY') => src[k](f * 3) + src[k](f * 3 + 1) + src[k](f * 3 + 2);
      return (sum('getX') > 0 ? 1 : 0) + (sum('getY') > 0 ? 2 : 0);
    };
    const col = new Float32Array(geo.attributes.position!.count * 3);
    for (let f = 0; f < col.length / 9; f++) for (let v = 0; v < 3; v++) cols[faceColour(f)]!.toArray(col, f * 9 + v * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.scale(1, 1.35, 1);
    geo.computeVertexNormals();
    const p = mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.1, clearcoat: 1, flatShading: true }));
    g.add(at(p, 0, 0.135, 0));
    g.add(lathe([[0.02, 0], [0.04, 0], [0.042, 0.012], [0.02, 0.028], [0.024, 0.045], [0.034, 0.055], [0, 0.055]], gold));
    g.userData.spin = p;
    return g;
  },
  // a gold shield marked 30 over two crossed swords
  trento(gold) {
    const g = new THREE.Group();
    const q = new THREE.Shape();
    q.moveTo(0, 0.1);
    q.quadraticCurveTo(0.04, 0.084, 0.084, 0.08);
    q.lineTo(0.084, 0.01);
    q.quadraticCurveTo(0.076, -0.068, 0, -0.11);
    q.quadraticCurveTo(-0.076, -0.068, -0.084, 0.01);
    q.lineTo(-0.084, 0.08);
    q.quadraticCurveTo(-0.04, 0.084, 0, 0.1);
    const plate = (d: number, m: THREE.Material) => mesh(new THREE.ExtrudeGeometry(q, { depth: d, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 4, curveSegments: 20 }).translate(0, 0, -d / 2), m);
    const rim = plate(0.02, gold);
    const field = plate(0.022, enamel('#b3261a'));
    field.scale.set(0.84, 0.84, 1.25);
    const s = new THREE.Group();
    s.add(rim, field);
    for (const z of [1, -1]) {
      const n = decal(0.12, 0.075, (x) => letter(x, '30', 150, '#ffe9b0'));
      if (z < 0) n.rotation.y = Math.PI;
      s.add(at(n, 0, 0.012, z * 0.0235));
    }
    const steel = metal('silver', { roughness: 0.18 });
    for (const r of [-1, 1]) {
      const w = new THREE.Group();
      w.add(at(mesh(box(0.016, 0.25, 0.006, 0.0028), steel), 0, 0.05, 0), at(mesh(new THREE.ConeGeometry(0.0095, 0.028, 4), steel), 0, 0.188, 0));
      w.add(at(mesh(box(0.062, 0.012, 0.015, 0.004), gold), 0, -0.078, 0), at(mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.04, 12), enamel('#3a1a10')), 0, -0.102, 0), at(mesh(new THREE.SphereGeometry(0.011, 14, 10), gold), 0, -0.126, 0));
      w.rotation.z = r * 0.82;
      w.position.set(0, 0, -0.024 - (r > 0 ? 0.008 : 0));
      s.add(w);
    }
    g.add(at(s, 0, 0.15, 0));
    g.add(lathe([[0.02, 0], [0.05, 0], [0.052, 0.012], [0.026, 0.028], [0.02, 0.045], [0, 0.045]], gold));
    return g;
  },
  // a golden pencil that has just drawn a loop of colours
  gribouille(gold) {
    const g = new THREE.Group();
    const p = new THREE.Group();
    const wood = enamel('#e8c08a', { roughness: 0.55, clearcoat: 0.2 });
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, y: number) => p.add(at(mesh(geo, m), 0, y, 0));
    part(new THREE.CylinderGeometry(0.0055, 0, 0.018, 12), enamel('#1f7fb8'), 0.009);
    part(new THREE.CylinderGeometry(0.023, 0.0055, 0.045, 6), wood, 0.04);
    part(new THREE.CylinderGeometry(0.023, 0.023, 0.125, 6), gold, 0.125);
    part(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 24), metal('silver', { roughness: 0.2 }), 0.197);
    part(new THREE.CylinderGeometry(0.02, 0.022, 0.024, 24), enamel('#e2607e', { roughness: 0.6 }), 0.219);
    p.rotation.z = -0.42;
    p.position.set(-0.035, 0.045, 0);
    g.add(p);
    // the loop it drew
    const cols = ['#e23b34', '#f9cf2b', '#1f9e57', '#2f86d6'];
    const pts = Array.from({ length: 41 }, (_, i) => {
      const a = (i / 40) * Math.PI * 4 - 0.6;
      const r = 0.1 - i * 0.0012;
      return new THREE.Vector3(Math.cos(a) * r, 0.05 + Math.sin(a * 0.5) * 0.018 + i * 0.0006, Math.sin(a) * r);
    });
    for (let k = 0; k < 4; k++) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.slice(k * 10, k * 10 + 11)), 40, 0.0055, 10), enamel(cols[k]!, { roughness: 0.15 })));
    g.add(lathe([[0.02, 0], [0.055, 0], [0.057, 0.012], [0.03, 0.026], [0.02, 0.045], [0, 0.047]], gold));
    return g;
  },
  // one of the little horses, in gold
  chevaux(gold, accent) {
    const g = new THREE.Group();
    const h = mesh(horseBody(), gold);
    h.userData.keep = true; // its shape is shared
    h.scale.setScalar(0.225);
    h.rotation.y = -0.35;
    g.add(at(h, 0.004, 0.03, 0));
    g.add(lathe([[0.02, 0], [0.074, 0], [0.078, 0.01], [0.072, 0.022], [0.06, 0.03], [0, 0.031]], enamel(accent)));
    return g;
  },
  // cards going up in order
  cascade(gold) {
    const g = new THREE.Group();
    const cols = ['#2f78c9', '#17946a', '#d4523b', '#2f78c9', '#17946a'];
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Group();
      c.add(at(mesh(box(0.082, 0.116, 0.007, 0.0034), enamel('#fbf6ea', { roughness: 0.4 })), 0, 0.1, 0));
      const f = decal(0.076, 0.11, (x) => {
        x.strokeStyle = cols[i]!;
        x.lineWidth = 9;
        x.strokeRect(14, 14, x.canvas.width - 28, x.canvas.height - 28);
        letter(x, String(i + 1), 190, cols[i]!);
      });
      c.add(at(f, 0, 0.1, 0.0042));
      c.rotation.z = (2 - i) * 0.33;
      c.position.set(0, i * 0.004 - 0.02, i * 0.0085 - 0.015);
      g.add(c);
    }
    g.add(lathe([[0, -0.01], [0.05, -0.01], [0.053, 0.004], [0.04, 0.02], [0, 0.028]], gold));
    return g;
  },
  // a red die balanced on its corner
  greedy(gold) {
    const g = new THREE.Group();
    const d = new THREE.Group();
    const s = 0.125, h = s / 2;
    d.add(mesh(box(s, s, s, 0.017), enamel('#c5281c')));
    const pip = new THREE.SphereGeometry(0.0125, 14, 10);
    const o = 0.034;
    const P: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-o, -o], [o, o]], 3: [[-o, -o], [0, 0], [o, o]], 5: [[-o, -o], [o, o], [0, 0], [-o, o], [o, -o]], 6: [[-o, -o], [-o, 0], [-o, o], [o, -o], [o, 0], [o, o]], 4: [[-o, -o], [o, o], [-o, o], [o, -o]] };
    const faces: [number, (a: number, b: number) => [number, number, number]][] = [[1, (a, b) => [a, b, h]], [6, (a, b) => [a, b, -h]], [5, (a, b) => [a, h, b]], [2, (a, b) => [a, -h, b]], [3, (a, b) => [h, a, b]], [4, (a, b) => [-h, a, b]]];
    for (const [n, put] of faces)
      for (const [a, b] of P[n]!) {
        const m = mesh(pip, gold);
        m.position.set(...put(a, b)).multiplyScalar(0.9);
        d.add(m);
      }
    d.quaternion.setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0));
    const turn = new THREE.Group();
    turn.add(d);
    g.add(at(turn, 0, 0.125, 0));
    g.add(lathe([[0.02, 0], [0.045, 0], [0.047, 0.012], [0.028, 0.026], [0.032, 0.04], [0.02, 0.034], [0, 0.03]], gold));
    g.userData.spin = turn;
    return g;
  },
  // a letter tile with the winner's initial
  lettra(gold, _a, name) {
    const g = new THREE.Group();
    const ch = (name.normalize('NFD').match(/\p{L}|\p{N}/u)?.[0] ?? 'L').toUpperCase();
    const t = new THREE.Group();
    t.add(mesh(box(0.17, 0.17, 0.036, 0.013), enamel('#ecd3a0', { roughness: 0.45, clearcoat: 0.5 })));
    for (const s of [1, -1]) {
      const d = decal(0.158, 0.158, (x) => letter(x, ch, 190, '#2b1a0a'));
      if (s < 0) d.rotation.y = Math.PI;
      t.add(at(d, 0, 0, s * 0.0185));
    }
    g.add(at(t, 0, 0.115, 0));
    g.add(at(mesh(box(0.2, 0.022, 0.07, 0.008), gold), 0, 0.02, 0), lathe([[0.02, 0], [0.05, 0], [0.04, 0.014], [0, 0.014]], gold));
    return g;
  },
  chess(gold) {
    const k = gild(chessPiece('wk'), gold);
    k.scale.setScalar(0.172);
    return k;
  },
  checkers(gold) {
    const g = new THREE.Group();
    const dark = enamel('#30130c', { roughness: 0.3 });
    const a = gild(draughtsPiece('wm'), gold);
    const b = gild(draughtsPiece('wm'), dark);
    const c = gild(draughtsPiece('wk'), gold);
    b.position.y = 0.152;
    c.position.y = 0.304;
    g.add(a, b, c);
    g.scale.setScalar(0.24);
    return g;
  },
  // the ace of spades
  klondike(gold) {
    const g = new THREE.Group();
    const s = new THREE.Shape();
    s.moveTo(0, 0.1);
    s.bezierCurveTo(0.02, 0.05, 0.09, 0.02, 0.09, -0.028);
    s.bezierCurveTo(0.09, -0.072, 0.034, -0.078, 0.012, -0.045);
    s.bezierCurveTo(0.014, -0.07, 0.024, -0.09, 0.036, -0.098);
    s.lineTo(-0.036, -0.098);
    s.bezierCurveTo(-0.024, -0.09, -0.014, -0.07, -0.012, -0.045);
    s.bezierCurveTo(-0.034, -0.078, -0.09, -0.072, -0.09, -0.028);
    s.bezierCurveTo(-0.09, 0.02, -0.02, 0.05, 0, 0.1);
    const ext = (d: number, b: number) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.9, bevelSegments: 5, curveSegments: 24 }).translate(0, 0, -d / 2);
    const body = mesh(ext(0.018, 0.009), enamel('#101014', { roughness: 0.15 }));
    const rim = mesh(ext(0.012, 0.008), gold);
    rim.scale.set(1.1, 1.08, 1);
    g.add(at(body, 0, 0.13, 0), at(rim, 0, 0.13, 0));
    g.add(lathe([[0.02, 0], [0.05, 0], [0.052, 0.012], [0.03, 0.028], [0, 0.03]], gold));
    return g;
  },
  // a jade tile, red dragon
  mahjong(gold) {
    const g = new THREE.Group();
    const t = new THREE.Group();
    t.add(at(mesh(box(0.128, 0.17, 0.036, 0.013), enamel('#fbf5e6')), 0, 0, 0.014), at(mesh(box(0.128, 0.17, 0.034, 0.013), enamel('#14804f')), 0, 0, -0.014));
    t.add(at(decal(0.11, 0.15, (x) => {
      const w = x.canvas.width, h = x.canvas.height;
      x.strokeStyle = '#c8202c';
      x.lineWidth = 26;
      x.lineJoin = 'round';
      x.lineCap = 'round';
      x.strokeRect(w * 0.2, h * 0.3, w * 0.6, h * 0.28);
      x.beginPath();
      x.moveTo(w / 2, h * 0.12);
      x.lineTo(w / 2, h * 0.88);
      x.stroke();
    }), 0, 0, 0.0325));
    g.add(at(t, 0, 0.115, 0));
    g.add(at(mesh(box(0.16, 0.022, 0.085, 0.008), gold), 0, 0.02, 0), lathe([[0.02, 0], [0.05, 0], [0.04, 0.014], [0, 0.014]], gold));
    return g;
  },
  // a golden spider in its web
  spider(gold, accent) {
    const g = new THREE.Group();
    const c: [number, number] = [0, 0.125];
    g.add(at(mesh(new THREE.TorusGeometry(0.112, 0.0085, 12, 56), gold), 0, c[1], 0));
    const thin = metal('silver', { roughness: 0.35 });
    for (let i = 0; i < 4; i++) {
      const b = mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.224, 6), thin);
      b.rotation.z = (i * Math.PI) / 4;
      g.add(at(b, 0, c[1], -0.004));
    }
    for (const r of [0.04, 0.068, 0.092]) {
      const o = mesh(new THREE.TorusGeometry(r, 0.0016, 6, 8), thin);
      g.add(at(o, 0, c[1], -0.004));
    }
    const body = mesh(new THREE.SphereGeometry(0.031, 24, 18), enamel(accent, { emissive: accent, emissiveIntensity: 0.25 }));
    body.scale.set(1, 1.2, 0.85);
    g.add(at(body, 0, c[1] + 0.014, 0.018), at(mesh(new THREE.SphereGeometry(0.018, 18, 14), gold), 0, c[1] - 0.03, 0.02));
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const y = c[1] - 0.012, k = (i - 1.5) / 1.5;
        g.add(tube([[s * 0.012, y, 0.018], [s * 0.044, y + k * 0.03 + 0.012, 0.045], [s * 0.076, y + k * 0.064, 0.006]], 0.0036, gold));
      }
    g.add(lathe([[0.02, 0], [0.045, 0], [0.047, 0.01], [0.02, 0.018], [0, 0.018]], gold));
    return g;
  },
  // three barrels from the bag, the lucky one on top
  loto(gold, accent) {
    const g = new THREE.Group();
    const wood = enamel('#c98f4c', { roughness: 0.42, clearcoat: 0.5 });
    const barrel = (m: THREE.Material, n: string, ink: string) => {
      const b = new THREE.Group();
      b.add(lathe([[0, -0.056], [0.042, -0.056], [0.047, -0.05], [0.0505, -0.028], [0.0485, -0.026], [0.052, 0], [0.0485, 0.026], [0.0505, 0.028], [0.047, 0.05], [0.042, 0.056], [0, 0.056]], m));
      b.add(at(mesh(new THREE.TorusGeometry(0.036, 0.0022, 8, 40).rotateX(Math.PI / 2), enamel(accent)), 0, 0.0565, 0));
      const face = decal(0.07, 0.07, (c) => letter(c, n, 170, ink, "'Figtree Variable', Figtree, sans-serif"));
      face.rotation.x = -Math.PI / 2;
      b.add(at(face, 0, 0.0575, 0));
      return b;
    };
    for (const [x, n, r] of [[-0.058, '7', 0.22], [0.058, '22', -0.22]] as const) {
      const b = at(barrel(wood, n, '#4a0d10'), x, 0.066, 0.01);
      b.rotation.set(Math.PI / 2, 0, 0);
      b.rotateY(r);
      g.add(b);
    }
    const top = at(barrel(gold, '90', '#4a0d10'), 0, 0.152, 0.012);
    top.rotation.x = Math.PI / 2 - 0.12;
    g.add(top);
    g.add(at(mesh(box(0.2, 0.016, 0.12, 0.007), gold), 0, 0.008, 0));
    return g;
  },
  sudoku(gold, accent) {
    const g = new THREE.Group();
    g.add(at(mesh(box(0.2, 0.2, 0.034, 0.01), gold), 0, 0.13, 0));
    const N = '534672198';
    for (let i = 0; i < 9; i++) {
      const x = ((i % 3) - 1) * 0.06, y = 0.13 - (Math.floor(i / 3) - 1) * 0.06;
      const on = i % 2 === 0;
      g.add(at(mesh(box(0.055, 0.055, 0.02, 0.005), enamel(on ? '#fbf5e4' : accent)), x, y, 0.012));
      g.add(at(decal(0.05, 0.05, (c) => letter(c, N[i]!, 200, on ? '#14305e' : '#fff6da', "'Figtree Variable', Figtree, sans-serif")), x, y, 0.0225));
    }
    g.add(lathe([[0.02, 0], [0.05, 0], [0.052, 0.012], [0.03, 0.028], [0, 0.03]], gold));
    return g;
  },
  blocks(gold) {
    const g = new THREE.Group();
    const c = 0.056;
    const cells: [number, number, string][] = [[-1, 0, '#d98b3a'], [0, 0, '#d98b3a'], [1, 0, '#b0532a'], [0, 1, '#e8c07a'], [1, 1, '#b0532a'], [1, 2, '#f0b93c']];
    for (const [x, y, col] of cells) {
      const top = col === '#f0b93c';
      g.add(at(mesh(box(c * 0.97, c * 0.97, c * 1.1, 0.007), top ? gold : enamel(col, { roughness: 0.5, clearcoat: 0.4 })), x * c, 0.045 + y * c, 0));
    }
    g.add(at(mesh(box(0.19, 0.018, 0.085, 0.007), gold), 0, 0.009, 0));
    return g;
  },
};

/* ------------------------------------------------------------ the cup */

export interface TrophyText {
  /** the winner's name, engraved on the cup */
  name: string;
  /** small words above the name, e.g. "Champion" */
  over: string;
  /** the plate on the base: game and date */
  plate: [string, string];
}

export function buildTrophy(gameId: string, text: TrophyText): Trophy {
  const st = STYLES[gameId] ?? STYLES.surpass!;
  const group = new THREE.Group();
  const gold = metal('gold');
  const satin = metal('gold', { roughness: 0.42, color: 0xd9a02c });
  const accent = enamel(st.accent);

  // base: black lacquer, gold edges, a brass plate
  const lacquer = enamel('#0d0b0a', { roughness: 0.2 });
  group.add(at(mesh(box(0.27, 0.022, 0.27, 0.009), gold), 0, 0.011, 0));
  group.add(at(mesh(box(0.245, 0.092, 0.245, 0.012), lacquer), 0, 0.066, 0));
  group.add(at(mesh(box(0.21, 0.018, 0.21, 0.008), gold), 0, 0.12, 0));
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.2, 0.062),
    new THREE.MeshStandardMaterial({
      metalness: 0.75, roughness: 0.38,
      map: faceTexture(800, 248, (g) => {
        const f = g.createLinearGradient(0, 0, 800, 248);
        f.addColorStop(0, '#f7dc92');
        f.addColorStop(0.5, '#d9a83e');
        f.addColorStop(1, '#f2cf78');
        g.fillStyle = f;
        g.fillRect(0, 0, 800, 248);
        g.strokeStyle = '#6b4a10';
        g.lineWidth = 6;
        g.strokeRect(16, 16, 768, 216);
        g.fillStyle = '#2c1c04';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        fit(g, text.plate[0].toUpperCase(), 700, 104);
        g.fillText(text.plate[0].toUpperCase(), 400, 96);
        g.font = "600 52px 'Figtree Variable', Figtree, sans-serif";
        g.fillText(text.plate[1], 400, 184);
      }),
    }),
  );
  group.add(at(plate, 0, 0.066, 0.1235));

  // stem
  const y0 = BASE_H;
  group.add(at(lathe([[0, 0], [0.085, 0], [0.087, 0.008], [0.07, 0.018], [0.04, 0.032], [0.022, 0.05], [0.018, 0.062], [0.034, 0.07], [0.04, 0.081], [0.034, 0.092], [0.018, 0.1], [0.02, 0.118], [0.034, 0.13], [0, 0.13]], gold), 0, y0, 0));
  group.add(at(mesh(new THREE.TorusGeometry(0.041, 0.004, 8, 40).rotateX(Math.PI / 2), accent), 0, y0 + 0.081, 0));

  // bowl
  const by = BASE_H + STEM_H - 0.004;
  const outer = smoothProfile(st.bowl);
  const top = outer[outer.length - 1]!;
  const inner = outer.slice().reverse().map((p) => new THREE.Vector2(Math.max(0, p.x - 0.008), p.y + (p === top ? 0 : 0.003)));
  const bowl = mesh(new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...outer, ...inner], 72), gold);
  bowl.position.y = by;
  group.add(bowl);
  // petals rising from the stem, around the foot of the bowl
  const low = outer.filter((p) => p.y < top.y * 0.42);
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10;
    const curve = new THREE.CatmullRomCurve3(low.map((p) => new THREE.Vector3(Math.sin(a) * p.x, p.y, Math.cos(a) * p.x)));
    const m = mesh(new THREE.TubeGeometry(curve, 14, 0.0062, 6), satin);
    group.add(at(m, 0, by, 0));
    const e = low[low.length - 1]!;
    group.add(at(mesh(new THREE.SphereGeometry(0.0074, 10, 8), satin), Math.sin(a) * e.x, by + e.y, Math.cos(a) * e.x));
  }
  const lip = mesh(new THREE.TorusGeometry(top.x - 0.003, 0.0065, 10, 72).rotateX(Math.PI / 2), gold);
  group.add(at(lip, 0, by + top.y, 0));
  // enamel ring under the lip
  const ringAt = (k: number) => outer[Math.round(k * (outer.length - 1))]!;
  const r1 = ringAt(0.9);
  group.add(at(mesh(new THREE.TorusGeometry(r1.x, 0.0052, 8, 72).rotateX(Math.PI / 2), accent), 0, by + r1.y, 0));
  group.add(at(handles(st.handle, top.x, top.y, (y) => outer.reduce((a, p) => (Math.abs(p.y - y * top.y) < Math.abs(a.y - y * top.y) ? p : a)).x, gold), 0, by, 0));

  // lid with the game's figure
  const lid = lathe([[0, 0.034], [0.05, 0.032], [0.1, 0.022], [top.x - 0.02, 0.006], [top.x - 0.006, 0], [top.x - 0.006, -0.004], [0, -0.004]].reverse() as [number, number][], satin);
  group.add(at(lid, 0, by + top.y + 0.003, 0));
  const fig = (TOPPERS[gameId] ?? TOPPERS.surpass!)(gold, st.accent, text.name);
  group.add(at(fig, 0, by + top.y + 0.032, 0));

  // engraved band: a skin on the front of the bowl
  const skin = outer.filter((p) => p.y >= top.y * 0.4 && p.y <= top.y * 0.86).map((p) => new THREE.Vector2(p.x + 0.0016, p.y));
  const arc = 2.35;
  const patch = new THREE.LatheGeometry(skin, 48, -arc / 2, arc);
  const [ink, g] = canvas(TW, TH);
  const [hot, hg] = canvas(TW, TH);
  const inkTex = texture(ink), hotTex = texture(hot);
  // painted again and again while the tool writes, and only ever seen from close by
  hotTex.generateMipmaps = false;
  hotTex.minFilter = THREE.LinearFilter;
  const inkMesh = new THREE.Mesh(patch, new THREE.MeshStandardMaterial({ map: inkTex, transparent: true, metalness: 0.2, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  const hotMesh = new THREE.Mesh(patch, new THREE.MeshBasicMaterial({ map: hotTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  at(inkMesh, 0, by, 0);
  at(hotMesh, 0, by, 0);
  group.add(inkMesh, hotMesh);

  const name = text.name;
  // the band is stretched around the bowl: measure so letters keep their true shape
  const midR = skin[Math.floor(skin.length / 2)]!.x;
  const bandH = skin[skin.length - 1]!.y - skin[0]!.y;
  const sx = (TW / (arc * midR)) / (TH / bandH); // horizontal pixels per vertical pixel
  const maxW = TW * 0.66;
  fit(g, name, maxW / sx, 250);
  const font = g.font;
  const nameW = g.measureText(name).width * sx;
  const px = Number(/(\d+(?:\.\d+)?)px/.exec(font)![1]);
  const midY = TH * 0.6;
  const x0 = (TW - nameW) / 2;
  const put = (c: CanvasRenderingContext2D, s: string, y: number, dx = 0, dy = 0) => {
    c.save();
    c.translate(TW / 2 + dx, y + dy);
    c.scale(sx, 1);
    c.fillText(s, 0, 0);
    c.restore();
  };
  let pen = 0;
  const tipY = (k: number) => midY + Math.sin(k * name.length * 7.5) * px * 0.3;
  let cut = -1;
  const draw = (k: number, heat: number, paint = true) => {
    pen = k;
    // once written, the letters stay and only their glow fades
    hotMesh.visible = heat > 0;
    hotMesh.material.opacity = k >= 1 ? heat : 1;
    if (!paint || k === cut) return;
    cut = k;
    g.clearRect(0, 0, TW, TH);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // always there: the small words and two laurel sprigs
    g.fillStyle = '#3a2203';
    fit(g, text.over.toUpperCase(), 520, 66, 700);
    put(g, text.over.toUpperCase(), TH * 0.17);
    g.save();
    g.beginPath();
    g.rect(0, 0, x0 + nameW * k + (k >= 1 ? 60 : 0), TH);
    g.clip();
    g.font = font;
    g.fillStyle = 'rgba(255,240,190,.85)'; // lit lower edge of the cut
    put(g, name, midY, 2.5, 3.5);
    g.fillStyle = '#2e1a02';
    put(g, name, midY);
    g.restore();
    inkTex.needsUpdate = true;

    hg.clearRect(0, 0, TW, TH);
    if (k > 0) {
      const x = x0 + nameW * k;
      hg.save();
      hg.beginPath();
      hg.rect(0, 0, x + (k >= 1 ? 60 : 0), TH);
      hg.clip();
      const len = nameW * 0.5 + 120;
      const f = hg.createLinearGradient(x - len, 0, x, 0);
      const base = k >= 1 ? 1 : 0;
      f.addColorStop(0, `rgba(255,90,10,${base * 0.8})`);
      f.addColorStop(0.6, `rgba(255,140,30,0.7)`);
      f.addColorStop(1, 'rgba(255,244,200,1)');
      hg.font = font;
      hg.textAlign = 'center';
      hg.textBaseline = 'middle';
      hg.fillStyle = f;
      // same transform as the cut, with the gradient in band pixels
      hg.globalCompositeOperation = 'source-over';
      hg.fillRect(0, 0, TW, TH);
      hg.globalCompositeOperation = 'destination-in';
      hg.fillStyle = '#fff';
      put(hg, name, midY);
      hg.restore();
    }
    hotTex.needsUpdate = true;
  };
  draw(0, 0);
  fuse(group, fig.userData.spin);

  const gripY = by + top.y * (st.handle === 'ring' ? 0.55 : 0.62);
  const gx = top.x + (st.handle === 'ring' ? 0.1 : 0.075);
  return {
    group,
    height: by + top.y + 0.22,
    grips: { left: new THREE.Vector3(gx, gripY, 0), right: new THREE.Vector3(-gx, gripY, 0), under: new THREE.Vector3(0.14, 0.06, 0) },
    band: new THREE.Vector3(0, by + top.y * 0.62, midR),
    engrave: draw,
    tip(out) {
      const u = (x0 + nameW * pen) / TW;
      const v = 1 - tipY(pen) / TH;
      const a = (u - 0.5) * arc;
      const i = clamp(v) * (skin.length - 1);
      const p = skin[Math.round(i)]!;
      return out.set(Math.sin(a) * (p.x + 0.004), by + p.y, Math.cos(a) * (p.x + 0.004));
    },
    spin: fig.userData.spin,
  };
}

/** Pieces of one material become one mesh: a cup of eighty pieces is eighty orders to the graphics chip, twice with the shadow. */
function fuse(group: THREE.Group, alone?: THREE.Object3D) {
  group.updateMatrixWorld(true);
  const back = group.matrixWorld.clone().invert(), sets = new Map<THREE.Material, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => {
    if (o === alone || !o.visible) return;
    const m = o as THREE.Mesh, plain = m.isMesh && m.castShadow && !m.children.length && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material);
    if (plain && Object.keys(m.geometry.attributes).sort().join() === 'normal,position,uv' && m.matrixWorld.determinant() > 0) sets.set(m.material as THREE.Material, [...(sets.get(m.material as THREE.Material) ?? []), m]);
    o.children.forEach(walk);
  };
  walk(group);
  for (const [material, list] of sets) {
    if (list.length < 2) continue;
    const all = mergeGeometries(list.map((m) => {
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld.clone().premultiply(back));
      if (!g.index) g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i));
      return g;
    }));
    if (!all) continue;
    for (const m of list) m.removeFromParent();
    group.add(mesh(all, material));
  }
}

/** Largest font, up to `max` px, that keeps the words within `w`. */
function fit(g: CanvasRenderingContext2D, s: string, w: number, max: number, weight = 700) {
  g.font = `${weight} ${max}px ${DISPLAY}`;
  const m = g.measureText(s).width;
  if (m > w) g.font = `${weight} ${Math.max(20, (max * w) / m)}px ${DISPLAY}`;
}

/* ------------------------------------------------------------ medals */

/** A medal on its ribbon. Origin = the front of the neck; it hangs down and a little forward. */
export function buildMedal(kind: Metal, place: number, ribbon: [string, string]): THREE.Group {
  const g = new THREE.Group();
  const m = metal(kind);
  const R = 0.082;
  const drop = 0.2;
  const disc = new THREE.Group();
  disc.position.set(0, -drop - R, 0.118);
  const prof: [number, number][] = [[0, -0.007], [R * 0.93, -0.007], [R, -0.003], [R, 0.006], [R * 0.95, 0.011], [R * 0.87, 0.0105], [R * 0.84, 0.006], [0, 0.006]];
  const body = lathe(prof, m, 56);
  body.rotation.x = Math.PI / 2;
  disc.add(body);
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(R * 0.84, 48),
    new THREE.MeshStandardMaterial({
      transparent: true, metalness: 0.3, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1,
      map: faceTexture(384, 384, (x) => {
        x.fillStyle = kind === 'gold' ? '#5b3a04' : kind === 'silver' ? '#2b3340' : '#41190a';
        drawLaurel(x, 192, 196, 142, -1);
        drawLaurel(x, 192, 196, 142, 1);
        x.font = `700 200px ${DISPLAY}`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(String(place), 192, 204);
      }),
    }),
  );
  face.position.z = 0.0066;
  disc.add(face);
  const loop = mesh(new THREE.TorusGeometry(0.016, 0.004, 8, 24), m);
  loop.position.y = R + 0.012;
  disc.add(loop);
  g.add(disc);
  g.userData.disc = disc;

  // the two sides of the ribbon, striped
  const tex = faceTexture(64, 8, (x) => {
    x.fillStyle = ribbon[0];
    x.fillRect(0, 0, 64, 8);
    x.fillStyle = ribbon[1];
    x.fillRect(22, 0, 20, 8);
  });
  const cloth = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: THREE.DoubleSide });
  const bottom = new THREE.Vector3(0, -drop + 0.022, 0.12);
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.07, 0.035, -0.09), new THREE.Vector3(s * 0.084, 0.03, -0.02), new THREE.Vector3(s * 0.078, -0.01, 0.05), new THREE.Vector3(s * 0.052, -0.085, 0.108), bottom.clone().setX(s * 0.006)]);
    const n = 20, half = 0.0165;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const p = c.getPoint(i / n);
      const tan = c.getTangent(i / n);
      const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 0.25, 1)).normalize().multiplyScalar(half);
      pos.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
      uv.push(0, i / n, 1, i / n);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(mesh(geo, cloth));
  }
  return g;
}

export function starMesh(r: number, m: THREE.Material) {
  return mesh(new THREE.ExtrudeGeometry(starShape(r), { depth: r * 0.16, bevelEnabled: true, bevelThickness: r * 0.14, bevelSize: r * 0.1, bevelSegments: 3 }), m);
}
