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
    shape: { skull: 0.93, cheek: 0.9, jaw: 0.77, chin: 0.36, long: 1.4, nose: { w: 0.95, h: 0.95, out: 0.09, y: -0.32 }, eye: 1.16, apart: 0.42, slant: 0.05, lips: 0.4, mouth: 0.95, my: -0.77, ear: 1.12 },
    tones: { skin: '#f3bda2', blush: 0.9, lips: '#c4473f', lipstick: 0, iris: '#6a5040', brow: '#4a2a1c', browThick: 0.92, browArch: 0.12, lashes: 0.3 },
    hair: ['quiff', '#7a4a33'], glasses: '#17171b', build: { chest: 0.152, waist: 0.138, hip: 0.146, neck: 0.056, bust: 0, arm: 0.043, leg: 0.076, hand: 1.08 }, wear: { top: 'sweater', color: '#1d5a45', shirt: '#f3ead9', legs: '#3a3f55', shoes: '#7a4a2a', suit: 'spade' },
  },
  her: {
    shape: { skull: 0.95, cheek: 0.87, jaw: 0.64, chin: 0.25, long: 1.2, nose: { w: 0.5, h: 0.56, out: -0.01, y: -0.26 }, eye: 1.2, apart: 0.425, slant: 0.2, lips: 0.85, mouth: 0.76, my: -0.67, ear: 0.82 },
    tones: { skin: '#f5c4ab', blush: 0.9, lips: '#d8757a', lipstick: 0.55, iris: '#6b4226', brow: '#5a2f1c', browThick: 0.55, browArch: 0.12, lashes: 0.7, shadow: '#c98066' },
    hair: ['waves', '#4a2a1e'], build: { chest: 0.13, waist: 0.108, hip: 0.146, neck: 0.042, bust: 1, arm: 0.034, leg: 0.074, hand: 0.92 }, wear: { top: 'rollneck', color: '#93304f', legs: '#39405a', shoes: '#c98a1e', suit: 'heart' },
  },
};
const as = (f: Film, tones: Partial<Tones>, hair: Film['hair'], color: string, glasses?: string): Film => ({ ...f, tones: { ...f.tones, ...tones }, hair, glasses, wear: { ...f.wear, color } });
Object.assign(FILM, {
  w4: as(FILM.her!, { skin: '#7a4630', lips: '#a04a48', brow: '#1c1210' }, ['afro', '#2a1a14'], '#e0a42a'),
  w10: as(FILM.her!, { skin: '#c98d66', lips: '#c0263a', lipstick: 1, brow: '#2a1812' }, ['waves', '#33201a'], '#157a55'),
  m4: as(FILM.him!, { skin: '#7a4a32', lips: '#8a4a40', brow: '#17100e' }, ['crop', '#1a1412'], '#cf962a'),
  m10: as(FILM.him!, { skin: '#613a29', lips: '#7a4038', brow: '#140e0c' }, ['none', '#1a1412'], '#1d1d22'),
  m6: as(FILM.him!, { skin: '#b57a54', lips: '#9a5548', brow: '#1c1210' }, ['quiff', '#231815'], '#ece6da'),
});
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
