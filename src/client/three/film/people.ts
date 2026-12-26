/** The film-style people: shapes, colours, hair and clothes. */
import * as THREE from 'three';
import { FilmHead, skinMaterial, type Shape, type Tones } from './head';
import { Hair, STYLES } from './hair';
import { bodyParts, type Build, type Outfit } from './body';
import type { Look } from '../../../shared/avatars';
import type { Mood } from '../avatars/face';

interface Film { shape: Shape; tones: Tones; hair: [style: string, color: string]; glasses?: string; build: Build; wear: Outfit }
export const FILM: Record<string, Film> = {
  him: {
    shape: { skull: 0.93, cheek: 0.9, jaw: 0.77, chin: 0.36, long: 1.48, nose: { w: 1.05, h: 1, out: 0.1, y: -0.35 }, eye: 1.08, apart: 0.44, slant: 0, lips: 0.55, mouth: 1, ear: 1.12 },
    tones: { skin: '#f3c3a2', blush: 0.95, lips: '#c4473f', lipstick: 0, iris: '#6a5040', brow: '#4a2a1c', browThick: 1.05, browArch: 0.08, lashes: 0 },
    hair: ['quiff', '#7a4a33'], glasses: '#17171b', build: { chest: 0.16, waist: 0.142, hip: 0.146, neck: 0.056, bust: 0, arm: 0.047, leg: 0.076, hand: 1.08 }, wear: { top: 'sweater', color: '#1d5a45', shirt: '#f3ead9', legs: '#3a3f55', shoes: '#7a4a2a', suit: 'spade' },
  },
  her: {
    shape: { skull: 0.94, cheek: 0.91, jaw: 0.72, chin: 0.27, long: 1.4, nose: { w: 0.74, h: 0.78, out: 0.03, y: -0.33 }, eye: 1.13, apart: 0.43, slant: 0.2, lips: 1.15, mouth: 0.86, ear: 0.82 },
    tones: { skin: '#f3c5a5', blush: 0.85, lips: '#d8505e', lipstick: 0.75, iris: '#3f8f7a', brow: '#5a2f1c', browThick: 0.7, browArch: 0.1, lashes: 0.85, shadow: '#c98066' },
    hair: ['waves', '#7a3b24'], build: { chest: 0.13, waist: 0.108, hip: 0.146, neck: 0.042, bust: 1, arm: 0.038, leg: 0.074, hand: 0.92 }, wear: { top: 'rollneck', color: '#efe0c6', legs: '#5a2438', shoes: '#c98a1e', suit: 'heart' },
  },
};
const SIZE = 0.118;

function glasses(color: string, h: FilmHead) {
  const g = new THREE.Group(), R = 0.365, z = 1.07, m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.8, envMapIntensity: 0.8 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.07, roughness: 0.02, clearcoat: 1, depthWrite: false });
  const x = h.s.apart + 0.015, add = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const o = new THREE.Mesh(geo, mat); o.castShadow = mat === m; g.add(o); return o; };
  const wire = (p: [number, number, number][], r: number) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q))), 40, r, 12), m);
  for (const s of [1, -1]) {
    const rim = add(new THREE.TorusGeometry(R, 0.036, 16, 72), m), pane = add(new THREE.CircleGeometry(R, 48), glass);
    for (const o of [rim, pane]) { o.position.set(s * x, 0.045, z - 0.03); o.rotation.y = s * 0.13; }
    rim.scale.z = 1.3;
    const w = h.reach([1, 0, 0]);
    wire([[s * (x + R * 0.94), 0.17, z - 0.09], [s * (x + R + 0.07), 0.17, z - 0.18], [s * (w + 0.05), 0.12, 0.5], [s * (w + 0.06), 0.06, 0.0], [s * (w + 0.03), -0.05, -0.2]], 0.034);
  }
  wire([[-x + R * 0.95, 0.12, z], [0, 0.18, z + 0.05], [x - R * 0.95, 0.12, z]], 0.04);
  return g;
}

/** A film-style person, with the same handles as the realistic faces: the walking figure wears it. */
export class FilmPerson {
  mesh = new THREE.Group();
  mouthAt = new THREE.Vector3(0, 1.705 - 0.8 * SIZE, 1.02 * SIZE);
  private head: FilmHead;
  private extra: THREE.Mesh[] = [];
  constructor(readonly f: Film) {
    this.head = new FilmHead(f.shape, f.tones);
    const hair = new Hair(this.head, f.hair[1]);
    STYLES[f.hair[0]]!(hair);
    const g = new THREE.Group();
    this.extra.push(hair.mesh());
    g.add(this.head.mesh, this.extra[0]!);
    if (f.glasses) g.add(glasses(f.glasses, this.head));
    g.scale.setScalar(SIZE);
    g.position.set(0, 1.705, 0);
    this.mesh.add(g);
  }
  hair(): THREE.Object3D[] { return []; }
  look(_l: Look): Partial<Look> { return { extras: [], hat: undefined, build: 'lean' }; }
  body() { return bodyParts(this.f.build, this.f.wear, this.f.tones.skin); }
  draw(m: Mood, shut: number, talk: number) { this.head.draw(m, shut, talk); }
  dispose() { this.head.dispose(); for (const m of this.extra) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
