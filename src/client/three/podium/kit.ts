/** Small shared tools for the winners' show: easing, seeded random, canvas textures, materials. */
import * as THREE from 'three';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** 0..1 progress of t between a and b */
export const span = (t: number, a: number, b: number) => clamp((t - a) / Math.max(1e-6, b - a));
export const smooth = (k: number) => k * k * (3 - 2 * k);
export const outCubic = (k: number) => 1 - (1 - k) ** 3;
export const outBack = (k: number, s = 1.6) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function seeded(seed: number) {
  let s = (seed * 7919 + 17) % 233280;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

export function texture(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Soft round dot for glows, sparks and camera flashes. */
export function dotTexture() {
  const [c, g] = canvas(64, 64);
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.22, 'rgba(255,255,255,.75)');
  r.addColorStop(0.5, 'rgba(255,255,255,.18)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return texture(c);
}

export const DISPLAY = "Cinzel, 'Trajan Pro', Georgia, serif";

/** A five-pointed star, for extruding or drawing. */
export function starShape(r: number, inner = 0.42) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * inner : r;
    if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  s.closePath();
  return s;
}

/** Draws half a laurel wreath in 2D; `side` -1 = left, 1 = right. */
export function drawLaurel(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, side: number, from = -0.15, to = 0.8, leaves = 9, size = 0.2) {
  for (let i = 0; i < leaves; i++) {
    const a = Math.PI / 2 - side * mix(from, to, i / (leaves - 1)) * Math.PI;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    for (const tilt of [-0.55, 0.55]) {
      g.save();
      g.translate(x, y);
      g.rotate(a - (side * Math.PI) / 2 + tilt * side);
      g.beginPath();
      g.ellipse(r * size * 0.55, 0, r * size * 0.6, r * size * 0.2, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
}

export const METALS = {
  gold: { color: 0xffc64a, rough: 0.22 },
  silver: { color: 0xd9dee6, rough: 0.2 },
  bronze: { color: 0xc87a42, rough: 0.27 },
};
export type Metal = keyof typeof METALS;

export function metal(kind: Metal, over: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = METALS[kind];
  return new THREE.MeshStandardMaterial({ color: m.color, metalness: 0.92, roughness: m.rough, ...over });
}

export const enamel = (color: THREE.ColorRepresentation, over: Partial<THREE.MeshPhysicalMaterialParameters> = {}) =>
  new THREE.MeshPhysicalMaterial({ color, metalness: 0.15, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, ...over });

/** Frees everything below a node. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !o.userData.keep) m.geometry.dispose();
    if (m.material && !o.userData.keep)
      for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose();
        x.dispose();
      }
  });
}
