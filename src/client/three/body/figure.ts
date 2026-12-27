/**
 * A player's person, whole: our own body (scripts/build-body.py) in clothes that match the picture, with the painted head.
 * The body stands, walks and runs by itself; arms are posed on top by a small two-bone solver, so hands can hold a cup, wave or clap.
 * In the resting figure every bone has the same axes as the figure: x to its left, y up, z forwards.
 */
import * as THREE from 'three';
import { avatarDef, AVATARS, type AvatarDef } from '../../../shared/avatars';
import { facePic, FACES, headPic, PATCH, picture, type Face } from '../../ui/portraits';
import { canvas, clamp, mix } from '../podium/kit';
import { WARDROBE, type Outfit } from './wardrobe';
import { androidPaint, type Android } from './android';
import heads from './heads.json';
import peopleData from './people.bin?inline';
import casualFolds from './casual-folds.webp?inline';
import casualSoft from './casual-soft.webp?inline';
import shirtFolds from './shirt-folds.webp?inline';
import shirtSoft from './shirt-soft.webp?inline';
import elegantFolds from './elegant-folds.webp?inline';
import elegantSoft from './elegant-soft.webp?inline';

type Side = 'Left' | 'Right';
type Sex = 'him' | 'her';
type P3 = [number, number, number];
type Pics = Record<'smile' | Face, HTMLImageElement>;
export type Mood = 'smile' | 'grin' | 'talk' | 'kiss' | 'wink' | 'sad' | 'shut';
export interface ArmPose {
  /** hand position, in the figure's own space (metres, facing +z) */
  to: THREE.Vector3;
  /** which way the elbow points */
  elbow: THREE.Vector3;
  /** which way the fingers point */
  fingers: THREE.Vector3;
  /** 0 = as it stands, 1 = this pose */
  w: number;
  /** 0 = open hand, 1 = closed on something */
  grip: number;
}

// ---- what is loaded once
type Span = [number, number];
interface Part { pos: Record<Sex, Span>; nor: Record<Sex, Span>; uv?: Span; skin: Span; weight: Span; index: Span }
interface Body { bones: string[]; parents: number[]; at: Record<Sex, P3[]>; tips: Record<Sex, Record<string, P3>>; parts: Record<string, Part> }
interface Stock { body: Body; geometry(part: string, sex: Sex): THREE.BufferGeometry; tex: Record<string, THREE.Texture> }
let stock: Promise<Stock> | null = null;
export function loadStock(): Promise<Stock> {
  return (stock ??= (async () => {
    const raw = atob(peopleData.slice(peopleData.indexOf(',') + 1));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const n = new DataView(bytes.buffer).getUint32(0, true), start = 4 + n;
    const body = JSON.parse(new TextDecoder().decode(bytes.subarray(4, start))) as Body;
    const made = new Map<string, THREE.BufferGeometry>();
    const geometry = (part: string, sex: Sex) => {
      const key = part + sex, old = made.get(key);
      if (old) return old;
      const p = body.parts[part]!, g = new THREE.BufferGeometry(), at = (s: Span) => start + s[0];
      const pos = new Int16Array(bytes.buffer, at(p.pos[sex]), p.pos[sex][1]);
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos, (v) => v / 16000), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes.buffer, at(p.nor[sex]), p.nor[sex][1]).slice(), 3, true));
      if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes.buffer, at(p.uv), p.uv[1]).slice(), 2, true));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes.buffer, at(p.skin), p.skin[1]).slice(), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes.buffer, at(p.weight), p.weight[1]).slice(), 4, true));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes.buffer, at(p.index), p.index[1]).slice(), 1));
      made.set(key, g);
      return g;
    };
    const tex: Record<string, THREE.Texture> = { knit: knit() };
    await Promise.all(Object.entries({ casualFolds, casualSoft, shirtFolds, shirtSoft, elegantFolds, elegantSoft }).map(async ([k, url]) => {
      const t = new THREE.Texture(await picture(url));
      if (k.endsWith('Soft')) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      tex[k] = t;
    }));
    return { body, geometry, tex };
  })().catch((e) => {
    stock = null;
    throw e;
  }));
}

/** The stitches of a sweater, as a height map. */
function knit() {
  const [c, g] = canvas(64, 64);
  g.fillStyle = '#555';
  g.fillRect(0, 0, 64, 64);
  for (let y = -1; y < 5; y++) for (let x = 0; x < 4; x++) for (const s of [-1, 1]) {
    g.save();
    g.translate(x * 16 + 8 + s * 3.7, y * 16 + 8);
    g.rotate(s * -0.42);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 9);
    f.addColorStop(0, '#fff');
    f.addColorStop(1, 'rgba(85,85,85,0)');
    g.fillStyle = f;
    g.scale(0.5, 1);
    g.beginPath();
    g.arc(0, 0, 9, 0, 7);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(46, 46);
  t.anisotropy = 4;
  return t;
}

export interface Person { def: AvatarDef; pics: Pics; stock: Stock; android?: Android }
const known = (word?: string) => avatarDef(word) ?? AVATARS[0]!;
export async function loadPerson(word?: string): Promise<Person> {
  const def = known(word);
  const [s, ...all] = await Promise.all([loadStock(), picture(headPic(def.id)), ...FACES.map((f) => picture(facePic(def.id, f)))]);
  return { def, stock: s, pics: Object.fromEntries((['smile', ...FACES] as const).map((k, i) => [k, all[i]!])) as Pics };
}

// ---- how people walk and run: angles in degrees over one step cycle, from the heel strike of that leg
const GAIT = {
  walk: { hip: [27, 24, 14, 3, -8, -13, 0, 19, 29, 29], knee: [4, 15, 15, 8, 6, 14, 42, 60, 42, 10], foot: [2, -6, 3, 8, 10, -4, -18, -4, 2, 4] },
  run: { hip: [38, 30, 12, -8, -20, -17, 6, 34, 50, 47], knee: [18, 38, 36, 20, 20, 52, 92, 108, 78, 34], foot: [6, 14, 18, 4, -16, -18, -8, 0, 4, 6] },
};
/** Metres covered by one full cycle, and its seconds: feet must not slide. */
export const STRIDE = { walk: 1.48, run: 2.72 }, CYCLE = { walk: 0.9667, run: 0.7 };
function wave(v: number[], t: number) {
  const n = v.length, x = (((t % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i;
  const [p, q, r, s] = [v[(i + n - 1) % n]!, v[i]!, v[(i + 1) % n]!, v[(i + 2) % n]!];
  return q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p)));
}

const SIZE = 512, V = () => new THREE.Vector3();
/** the picture's side, and how far the painted neck goes down into the body, in metres */
const PIC = 0.66, SUNK: Record<Sex, number> = { him: 0.145, her: 0.082 };
const a = V(), b = V(), c = V(), t = V(), d = V(), p = V(), e = V(), u = V(), v = V();
const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), wq = new THREE.Quaternion(), eu = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0), RAD = Math.PI / 180;
const BENT = ['Spine', 'Spine1', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
const SWAY = ['Hips', 'Spine', 'Spine1', 'Neck', 'Head'] as const;

export class Figure {
  root = new THREE.Group();
  readonly def: AvatarDef;
  arms: Record<Side, ArmPose>;
  /** head turn: up/down and left/right */
  look = { x: 0, y: 0 };
  /** bones bent forwards (+) or backwards, in radians: legs, feet and spine */
  bend: Record<string, number> = {};
  /** which way each palm looks, in the figure's own space; null = as it falls */
  palm: Record<Side, THREE.Vector3 | null> = { Left: null, Right: null };
  /** extra turns, radians: x forwards, y left, z towards its left */
  sway = Object.fromEntries(SWAY.map((n) => [n, V()])) as Record<(typeof SWAY)[number], THREE.Vector3>;
  /** bent fingers, 0..1, per hand: index + middle, ring + little, thumb */
  fingers: Record<Side, P3> = { Left: [0, 0, 0], Right: [0, 0, 0] };
  /** 0..1: the feet stay where `feet` puts them while the hips move by `shift` (dancing) */
  plant = 0;
  /** hips, metres from where they stand */
  shift = V();
  /** each foot, from where it stands: metres, and radians (yaw = toes to the left, pitch = heel up) */
  feet = { Left: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, Right: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 } };
  private ankles = { Left: V(), Right: V() };
  /** where the camera is: the head is a picture, so it never turns far away from it */
  watch: THREE.Vector3 | null = null;
  /** 0 = in the dark, 1 = as painted (the head is not lit by the lamps) */
  lit = 1;
  chest: THREE.Object3D;
  neck: THREE.Object3D;
  private bones = new Map<string, THREE.Bone>();
  private list: THREE.Bone[] = [];
  private stand = new Map<string, THREE.Quaternion>();
  private curls = new Map<string, THREE.Vector3>();
  private long = new Map<string, THREE.Vector3>();
  private hipsAt = V();
  private sole = 0;
  private skeleton: THREE.Skeleton;
  private mats: THREE.Material[] = [];
  private body = new THREE.Group();
  private head = new THREE.Group();
  private face: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private ctx: CanvasRenderingContext2D;
  private map: THREE.CanvasTexture;
  private pics: Pics;
  private shown = '';
  private wanted: Mood = 'smile';
  private open = 0;
  private clock: number;
  private blinkAt: number;
  private g = { walk: 0, run: 0, at: 0, speed: 1 };
  private spec: { neck: number[]; mouth: number[]; skin: string; cloth: string };

  constructor(o: Person, phase = 0) {
    this.def = o.def;
    this.pics = o.pics;
    this.clock = phase * 2.1;
    this.blinkAt = this.clock + 1.2;
    const { body, geometry, tex } = o.stock, sex: Sex = o.def.she ? 'her' : 'him', wear = WARDROBE[o.def.id]!;
    this.spec = (heads as unknown as Record<string, Figure['spec']>)[o.def.id]!;
    const at = body.at[sex];
    body.bones.forEach((name, i) => {
      const o = new THREE.Bone(), up = body.parents[i]!;
      o.name = name;
      o.position.set(...at[i]!);
      if (up >= 0) {
        o.position.sub(a.set(...at[up]!));
        this.list[up]!.add(o);
      } else this.body.add(o);
      this.list.push(o);
      this.bones.set(name, o);
    });
    for (const n of ['ForeArm', 'Hand']) for (const s of ['Left', 'Right']) this.long.set(s + n, this.bone(s + n).position.clone());
    this.hipsAt.copy(this.bone('Hips').position);
    this.root.add(this.body);
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.list);
    const paint = o.android && androidPaint(this.spec.cloth);
    if (paint) this.mats.push(...Object.values(paint));
    const pieces: [THREE.BufferGeometry, THREE.Material][] = paint
      ? (['shell', 'white', 'core', 'glow'] as const).map((k) => [o.android![sex][k], paint[k]])
      : this.dress(wear, tex).map(([part, mat]) => [geometry(part, sex), mat]);
    for (const [geo, mat] of pieces) {
      const m = new THREE.SkinnedMesh(geo, mat);
      m.bind(this.skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.userData.keep = true;
      this.body.add(m);
    }

    // standing: the arms fall along the body, the elbows a little bent
    const where = (n: string) => new THREE.Vector3(...at[body.bones.indexOf(n)]!);
    for (const [side, s] of [['Left', 1], ['Right', -1]] as const) {
      const A = where(side + 'Arm'), F = where(side + 'ForeArm'), H = where(side + 'Hand'), M = where(side + 'HandMiddle1');
      const qa = new THREE.Quaternion().setFromUnitVectors(F.clone().sub(A).normalize(), new THREE.Vector3(s * 0.2, -1, -0.03).normalize());
      const fore = H.clone().sub(F).normalize().applyQuaternion(qa);
      const qf = new THREE.Quaternion().setFromUnitVectors(fore, new THREE.Vector3(s * 0.05, -1, 0.24).normalize());
      const drop = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -s * 0.17);
      this.stand.set(side + 'Shoulder', drop);
      this.stand.set(side + 'Arm', drop.clone().invert().multiply(qa));
      this.stand.set(side + 'ForeArm', qa.clone().invert().multiply(qf).multiply(qa));
      // fingers bend around the line across the hand
      const across = where(side + 'HandIndex1').sub(where(side + 'HandPinky1')).normalize(), along = M.clone().sub(H).normalize(), middle = where(side + 'HandMiddle2').sub(M).normalize();
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (const i of [1, 2, 3]) {
        const n = `${side}Hand${f}${i}`, from = where(n), to = i < 3 ? where(`${side}Hand${f}${i + 1}`) : new THREE.Vector3(...(body.tips[sex][n] ?? at[body.bones.indexOf(n)]!));
        const dir = to.sub(from).normalize();
        const palm = across.clone().cross(along).multiplyScalar(-s); // into the back of the hand
        const axis = f === 'Thumb' ? dir.clone().cross(across.clone().multiplyScalar(-1).addScaledVector(palm, 0.9).normalize()) : dir.clone().cross(palm);
        this.curls.set(n, axis.normalize());
        if (f === 'Thumb') continue;
        const bent = new THREE.Quaternion().setFromAxisAngle(axis, 0.2 + (f === 'Index' ? 0 : 0.08));
        // the resting hand is spread wide: bring the fingers together
        if (i === 1) bent.multiply(new THREE.Quaternion().setFromUnitVectors(dir, dir.clone().lerp(middle, 0.7).normalize()));
        this.stand.set(n, bent);
      }
    }

    // the painted head, a little rounded so that it does not look like a card when it turns
    const [cv, ctx] = canvas(SIZE, SIZE);
    this.ctx = ctx;
    this.map = new THREE.CanvasTexture(cv);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    const g = new THREE.PlaneGeometry(PIC, PIC, 20, 20), at0 = g.getAttribute('position') as THREE.BufferAttribute;
    const [nx, ny] = this.spec.neck as [number, number];
    g.translate((0.5 - nx) * PIC, (ny - 0.5) * PIC, 0);
    for (let i = 0; i < at0.count; i++) {
      const x = at0.getX(i) / 0.2, y = (at0.getY(i) - 0.27) / 0.26;
      // the collar comes forward, over the chest of the body's own clothes
      const low = clamp((0.05 - at0.getY(i)) / 0.11);
      at0.setZ(i, mix(0.075 * Math.max(-0.6, 1 - x * x - 0.45 * Math.min(1, y * y)), 0.075 - 0.12 * x * x, low * low * (3 - 2 * low)));
    }
    this.face = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.map, transparent: true, alphaTest: 0.03, toneMapped: false, shadowSide: THREE.DoubleSide }));
    this.face.castShadow = true;
    this.face.renderOrder = 2;
    this.face.userData.keep = true;
    this.head.add(this.face);
    this.body.add(this.head);
    this.chest = this.bone('Spine2');
    this.neck = this.bone('Neck');
    const arm = (s: number): ArmPose => ({ to: new THREE.Vector3(s * 0.3, 0.9, 0.1), elbow: new THREE.Vector3(s, -0.6, -0.3), fingers: new THREE.Vector3(0, -1, 0), w: 0, grip: 0 });
    this.arms = { Left: arm(1), Right: arm(-1) };
    this.draw();
    this.update(0);
    for (const s of ['Left', 'Right'] as const) this.root.worldToLocal(this.bone(s + 'Foot').getWorldPosition(this.ankles[s]));
  }

  private dress(o: Outfit, tex: Record<string, THREE.Texture>): [string, THREE.Material][] {
    const cloth = (color: THREE.ColorRepresentation, x: THREE.MeshPhysicalMaterialParameters = {}) => {
      const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.82, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.4), side: THREE.DoubleSide, ...x });
      this.mats.push(m);
      return m;
    };
    const worn = (kind: 'casual' | 'shirt' | 'elegant') => ({ map: tex[kind + 'Soft'], normalMap: tex[kind + 'Folds'], normalScale: new THREE.Vector2(0.9, 0.9) });
    const skin = new THREE.MeshPhysicalMaterial({ color: this.spec.skin, roughness: 0.55, sheen: 0.25, sheenColor: new THREE.Color('#ffb59a'), sheenRoughness: 0.5 });
    this.mats.push(skin);
    const top = o.top ?? this.spec.cloth;
    const parts: [string, THREE.Material][] = [
      ['hands', skin], ['neck', skin],
      [o.kind, o.kind === 'sweater' ? cloth(top, { map: tex.casualSoft, bumpMap: o.knit === false ? null : tex.knit, bumpScale: 1.1, sheen: 0.6 }) : cloth(top, worn(o.kind === 'shirt' ? 'shirt' : 'elegant'))],
      [o.shoe, cloth(o.shoes, { roughness: o.shoe === 'shoes' ? 0.35 : 0.6, sheen: 0 })],
    ];
    if (o.skirt) parts.push(['skirt', cloth(o.legs, worn('elegant'))], ['legs', o.tights ? cloth(o.tights, { roughness: 0.6 }) : skin]);
    else parts.push(['jeans', cloth(o.legs, worn('casual'))]);
    return parts;
  }

  bone(name: string) {
    const o = this.bones.get(name);
    if (!o) throw new Error('bone ' + name);
    return o;
  }

  /** Mix of standing, walking and running; they need not add up to one. */
  gait(walk: number, run: number, speed = 1) {
    Object.assign(this.g, { walk, run, speed });
  }

  /** Starts again on the same foot. */
  firstStep() {
    this.g.at = 0;
  }

  update(dt: number) {
    this.clock += dt;
    const { walk, run } = this.g, go = clamp(walk + run), T = this.clock;
    const cycle = go ? (walk * CYCLE.walk + run * CYCLE.run) / (walk + run) : 1;
    this.g.at += (dt * this.g.speed) / cycle;
    const ph = this.g.at;
    for (const [n, o] of this.bones) {
      const s = this.stand.get(n);
      if (s) o.quaternion.copy(s);
      else o.quaternion.identity();
    }
    for (const [n, at] of this.long) this.bone(n).position.copy(at);
    const turn = (n: string, x: number, y = 0, z = 0) => this.bone(n).quaternion.premultiply(q.setFromEuler(eu.set(x, y, z, 'XYZ')));
    // ---- standing: weight on one leg, breath
    const still = 1 - go, breath = Math.sin(T * 1.9) * still, shift = Math.sin(T * 0.55) * still;
    turn('Hips', 0, 0.03 * shift, 0.018 * shift);
    turn('Spine', -0.02 * still, 0, -0.022 * shift);
    turn('Spine1', 0.012 * breath, 0, 0);
    turn('Head', 0, 0.05 * Math.sin(T * 0.43) * still, 0.025 * Math.sin(T * 0.7) * still);
    for (const [side, s] of [['Left', 1], ['Right', -1]] as const) {
      turn(side + 'UpLeg', 0, 0, -s * 0.075 * still);
      turn(side + 'Foot', 0, s * 0.16 * still, s * 0.075 * still);
      turn(side + 'Arm', 0.03 * breath, 0, s * 0.02 * breath);
      // ---- walking and running
      if (!go) continue;
      const u = ph + (s > 0 ? 0 : 0.5), legs = (k: 'hip' | 'knee' | 'foot') => (walk * wave(GAIT.walk[k], u) + run * wave(GAIT.run[k], u)) * RAD;
      turn(side + 'UpLeg', -legs('hip'), 0, -s * 0.07 * go);
      turn(side + 'Leg', legs('knee'));
      turn(side + 'Foot', -legs('foot'));
      const swing = Math.cos(u * Math.PI * 2);
      turn(side + 'Arm', swing * (0.42 * walk + 0.75 * run) + 0.15 * run, 0, s * 0.1 * run);
      turn(side + 'ForeArm', -(0.18 * walk + 1.35 * run) + Math.min(0, swing) * 0.3 * walk);
    }
    if (go) {
      const s = Math.cos(ph * Math.PI * 2);
      const over = Math.sin(ph * Math.PI * 2);
      turn('Hips', 0.02 * walk + 0.12 * run, -0.12 * s * go, 0.065 * over * go);
      turn('Spine', 0.02 * walk + 0.05 * run, 0.14 * s * go, -0.07 * over * go);
      turn('Spine1', -0.03 * walk, 0.12 * s * go, -0.02 * over * go);
      turn('Head', -0.1 * run, -0.08 * s * go, 0);
    }
    // the lower foot carries the figure; a run leaves the ground
    const hips = this.bone('Hips');
    hips.position.copy(this.hipsAt);
    this.root.updateMatrixWorld(true);
    if (go) {
      const low = () => Math.min(...['LeftToe', 'RightToe', 'LeftFoot', 'RightFoot'].map((n) => this.root.worldToLocal(this.bone(n).getWorldPosition(a)).y - (n.endsWith('Foot') ? 0.05 : 0)));
      this.sole ||= 0.03;
      const lift = run * 0.055 * Math.max(0, -Math.cos(ph * Math.PI * 4 - 0.5));
      hips.position.y += (this.sole - low() + lift) * go / this.body.scale.y;
      this.root.updateMatrixWorld(true);
    }
    if (this.plant > 0) {
      hips.position.addScaledVector(this.shift, this.plant / this.body.scale.y);
      this.root.updateMatrixWorld(true);
    }
    // ---- what the show asks for: a leg is bent from the hip down, the back from the bottom up
    this.root.getWorldQuaternion(wq);
    for (const n of BENT) if (this.bend[n]) this.spin(this.bone(n), X, this.bend[n]!);
    if (this.look.x || this.look.y)
      for (const n of ['Neck', 'Head']) {
        this.spin(this.bone(n), X, this.look.x / 2);
        this.spin(this.bone(n), b.set(0, 1, 0), this.look.y / 2);
      }
    for (const n of SWAY) {
      const r = this.sway[n], o = this.bone(n);
      if (r.x) this.spin(o, X, r.x);
      if (r.y) this.spin(o, b.set(0, 1, 0), r.y);
      if (r.z) this.spin(o, b.set(0, 0, 1), -r.z);
    }
    if (this.plant > 0) for (const s of ['Left', 'Right'] as const) this.tread(s);
    this.solve('Left');
    this.solve('Right');
    for (const s of ['Left', 'Right'] as const) {
      const hold = this.arms[s].grip * this.arms[s].w, f = this.fingers[s];
      const bend = [Math.max(f[0], hold * 0.62), Math.max(f[1], hold * 0.62), Math.max(f[2], hold * 0.5)];
      for (const [names, k] of [[['Index', 'Middle'], bend[0]!], [['Ring', 'Pinky'], bend[1]!], [['Thumb'], bend[2]! * 0.5]] as const) if (k)
        for (const name of names) for (const i of [1, 2, 3]) {
          const n = `${s}Hand${name}${i}`;
          this.bone(n).quaternion.multiply(q.setFromAxisAngle(this.curls.get(n)!, k * (i === 3 ? 1 : 1.5)));
        }
    }
    this.root.updateMatrixWorld(true);
    this.carry();
    this.draw();
    this.face.material.color.setScalar(this.lit);
  }

  /** The head sits on the neck and leans with it, but always shows its face: it follows half of the turn. */
  private carry() {
    const n = this.bone('Neck');
    n.getWorldPosition(a);
    this.body.worldToLocal(a);
    this.body.getWorldQuaternion(pq).invert();
    n.getWorldQuaternion(q).premultiply(pq);
    a.add(b.set(0, -SUNK[this.def.she ? 'her' : 'him'], 0).applyQuaternion(q));
    this.bone('Head').getWorldQuaternion(q);
    this.body.getWorldQuaternion(pq);
    q.premultiply(pq.invert());
    eu.setFromQuaternion(q, 'YXZ');
    this.head.position.copy(a);
    let yaw = clamp(eu.y, -1.2, 1.2), tilt = eu.z;
    if (this.watch) {
      this.root.worldToLocal(b.copy(this.watch));
      const eye = Math.atan2(b.x - a.x, b.z - a.z), off = Math.atan2(Math.sin(yaw - eye), Math.cos(yaw - eye));
      yaw = eye + 0.5 * Math.tanh(off / 0.6);
      tilt = eu.z * Math.cos(eye) + eu.x * Math.sin(eye);
    }
    this.head.rotation.set(clamp(eu.x, -0.5, 0.5) * 0.8, yaw, clamp(tilt, -0.6, 0.6), 'YXZ');
    // in front of the neck and of the collar behind it
    this.head.translateZ(0.085).translateY(0.035);
  }

  /** Turns a bone around one of the figure's own axes. */
  private spin(o: THREE.Object3D, axis: THREE.Vector3, r: number) {
    this.turnWorld(o, q.setFromAxisAngle(d.copy(axis).applyQuaternion(wq), r), 1);
  }

  /** Applies a world-space rotation to a bone, partly if w < 1. */
  private turnWorld(o: THREE.Object3D, turn: THREE.Quaternion, w: number) {
    o.parent!.getWorldQuaternion(pq);
    // local' = parent^-1 * turn * parent * local
    const local = pq.clone().invert().multiply(turn).multiply(pq).multiply(o.quaternion);
    o.quaternion.slerp(local, w);
    o.updateMatrixWorld(true);
  }

  /** Bends a leg so that its foot is where `feet` wants it, flat on the floor or on its toes. */
  private tread(side: Side) {
    const f = this.feet[side], up = this.bone(side + 'UpLeg'), low = this.bone(side + 'Leg'), foot = this.bone(side + 'Foot'), toe = this.bone(side + 'Toe');
    const yaw = f.yaw + (side === 'Left' ? 0.16 : -0.16);
    // on its toes the foot turns around the ball, not around the ankle
    const long = 0.125, high = 0.055, c0 = Math.cos(f.pitch), s0 = Math.sin(f.pitch);
    const y = high * c0 + long * s0 - high, z = long - long * c0 + high * s0;
    t.copy(this.ankles[side]).add(u.set(f.x + Math.sin(yaw) * z, f.y + y, f.z + Math.cos(yaw) * z));
    this.root.localToWorld(t);
    up.getWorldPosition(a);
    low.getWorldPosition(b);
    foot.getWorldPosition(c);
    const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
    t.lerpVectors(c, t, this.plant);
    d.subVectors(t, a);
    const dist = Math.min(d.length(), (l1 + l2) * 0.998);
    d.normalize();
    p.set(Math.sin(yaw * 0.7), 0, Math.cos(yaw * 0.7)).applyQuaternion(wq);
    p.addScaledVector(d, -p.dot(d)).normalize();
    const cos = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    e.copy(a).addScaledVector(d, l1 * cos).addScaledVector(p, l1 * Math.sqrt(1 - cos * cos));
    this.turnWorld(up, q.setFromUnitVectors(u.subVectors(b, a).normalize(), v.subVectors(e, a).normalize()), 1);
    low.getWorldPosition(b);
    foot.getWorldPosition(c);
    this.turnWorld(low, q.setFromUnitVectors(u.subVectors(c, b).normalize(), v.subVectors(t, b).normalize()), 1);
    low.getWorldQuaternion(pq);
    q.setFromEuler(eu.set(f.pitch, yaw, 0, 'YXZ')).premultiply(wq).premultiply(pq.invert());
    foot.quaternion.slerp(q, this.plant);
    toe.quaternion.slerp(q.setFromAxisAngle(X, -f.pitch), this.plant);
    foot.updateMatrixWorld(true);
  }

  private solve(side: Side) {
    const pose = this.arms[side];
    if (pose.w <= 0.001) return;
    const arm = this.bone(side + 'Arm'), fore = this.bone(side + 'ForeArm'), hand = this.bone(side + 'Hand'), sh = this.bone(side + 'Shoulder');
    t.copy(pose.to);
    // reaching up lifts the shoulder too
    const high = clamp((pose.to.y - 1.25) / 0.6) * pose.w;
    if (high) this.spin(sh, b.set(0, 0, 1), (side === 'Left' ? 1 : -1) * 0.38 * high);
    this.root.localToWorld(t);
    arm.getWorldPosition(a);
    fore.getWorldPosition(b);
    hand.getWorldPosition(c);
    let l1 = a.distanceTo(b), l2 = b.distanceTo(c);
    // too far: the arm grows a little, as in animated films
    const grow = 1 + (clamp(a.distanceTo(t) / (l1 + l2), 1, 1.4) - 1) * pose.w;
    if (grow > 1) {
      l1 *= grow;
      l2 *= grow;
      for (const [n, o] of [['ForeArm', fore], ['Hand', hand]] as const) o.position.copy(this.long.get(side + n)!).multiplyScalar(grow);
      arm.updateMatrixWorld(true);
      fore.getWorldPosition(b);
      hand.getWorldPosition(c);
    }
    t.lerpVectors(c, t, pose.w);
    d.subVectors(t, a);
    const dist = Math.min(d.length(), (l1 + l2) * 0.995);
    d.normalize();
    p.copy(pose.elbow).transformDirection(this.root.matrixWorld);
    p.addScaledVector(d, -p.dot(d)).normalize();
    const cos = Math.min(1, Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
    e.copy(a).addScaledVector(d, l1 * cos).addScaledVector(p, l1 * Math.sqrt(1 - cos * cos));
    u.subVectors(b, a).normalize();
    v.subVectors(e, a).normalize();
    this.turnWorld(arm, q.setFromUnitVectors(u, v), Math.min(1, pose.w * 1.2));
    fore.getWorldPosition(b);
    hand.getWorldPosition(c);
    u.subVectors(c, b).normalize();
    v.copy(a).addScaledVector(d, dist).sub(b).normalize();
    this.turnWorld(fore, q.setFromUnitVectors(u, v), Math.min(1, pose.w * 1.2));
    // hand: fingers one way, then rolled around them until the palm looks the right way
    const point = () => {
      hand.getWorldPosition(c);
      this.bone(side + 'HandMiddle1').getWorldPosition(b);
      u.subVectors(b, c).normalize();
      v.copy(pose.fingers).transformDirection(this.root.matrixWorld);
      this.turnWorld(hand, q.setFromUnitVectors(u, v), pose.w);
    };
    point();
    const palm = this.palm[side];
    if (!palm) return;
    // half of the roll comes from the forearm, as in a real arm
    const half = this.roll(side, palm) * 0.5 * pose.w;
    fore.getWorldPosition(b);
    hand.getWorldPosition(c);
    this.turnWorld(fore, q.setFromAxisAngle(u.subVectors(c, b).normalize(), half), 1);
    point();
    const angle = this.roll(side, palm) * pose.w;
    this.turnWorld(hand, q.setFromAxisAngle(t, angle), 1);
  }

  /** How far a hand must still roll around its fingers (the axis stays in `t`) until the palm looks towards `want`. */
  private roll(side: Side, want: THREE.Vector3) {
    const hand = this.bone(side + 'Hand');
    hand.getWorldPosition(a);
    this.bone(side + 'HandMiddle1').getWorldPosition(b);
    const along = t.subVectors(b, a).normalize();
    // from the little finger to the forefinger, across the hand
    this.bone(side + 'HandIndex1').getWorldPosition(c);
    this.bone(side + 'HandPinky1').getWorldPosition(d);
    const now = u.crossVectors(c.sub(d).normalize(), along).multiplyScalar(side === 'Left' ? -1 : 1);
    const to = v.copy(want).applyQuaternion(wq);
    now.addScaledVector(along, -now.dot(along)).normalize();
    to.addScaledVector(along, -to.dot(along)).normalize();
    return Math.atan2(p.crossVectors(now, to).dot(along), now.dot(to));
  }

  /** Sets one arm: hand here, fingers that way. */
  arm(s: Side, w: number, to: P3, fingers: P3, elbow?: P3, palm?: P3 | null) {
    const o = this.arms[s];
    o.w = clamp(w);
    o.to.set(...to);
    o.fingers.set(...fingers).normalize();
    if (elbow) o.elbow.set(...elbow).normalize();
    if (palm !== undefined) this.palm[s] = palm && new THREE.Vector3(...palm);
  }

  /** Darker clothes and hands, for places with strong lamps. */
  dim(k: number) {
    for (const m of this.mats) (m as THREE.MeshPhysicalMaterial).color.multiplyScalar(k);
  }

  /** The face; it blinks by itself. `talk`: 0..1, how open the mouth is. */
  mood(m: Mood, talk = 0) {
    this.wanted = m;
    this.open = talk;
  }

  private draw() {
    const since = this.clock - this.blinkAt;
    if (since > 0.13) this.blinkAt = this.clock + 2.1 + ((this.clock * 7.3) % 1.7);
    const m = this.wanted, blink = since > 0 && since <= 0.13;
    const f: 'smile' | Face = m === 'kiss' || m === 'sad' || m === 'wink' ? m : m === 'shut' || blink ? 'blink' : 'smile';
    const talk = m === 'talk' ? Math.round(this.open * 5) : 0, key = f + talk;
    if (key === this.shown) return;
    this.shown = key;
    const g = this.ctx;
    g.clearRect(0, 0, SIZE, SIZE);
    g.drawImage(this.pics.smile, 0, 0, SIZE, SIZE);
    if (f !== 'smile') g.drawImage(this.pics[f], PATCH.x * SIZE, PATCH.y * SIZE, PATCH.w * SIZE, PATCH.w * SIZE);
    if (talk) {
      // the chin goes down with the words
      const y = this.spec.mouth[1]! * SIZE, by = talk * 1.5;
      g.drawImage(g.canvas, 0, y, SIZE, 60, 0, y + 0.01, SIZE, 60 + by);
    }
    this.map.needsUpdate = true;
  }

  /** World place of the mouth or the crown of the head. */
  spot(what: 'mouth' | 'crown', out: THREE.Vector3) {
    const [nx, ny] = this.spec.neck as [number, number], [mx, my] = this.spec.mouth as [number, number];
    this.head.updateWorldMatrix(true, false);
    return this.head.localToWorld(what === 'mouth' ? out.set((mx - nx) * PIC, (ny - my) * PIC, 0.08) : out.set(0, (ny - 0.07) * PIC, 0));
  }

  dispose() {
    this.map.dispose();
    this.face.geometry.dispose();
    this.face.material.dispose();
    this.skeleton.dispose();
    for (const m of this.mats) m.dispose();
  }
}
