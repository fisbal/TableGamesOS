/**
 * The robot of the show: the same walking figure as in GPS OS ("X Bot" from mixamo.com, as shipped
 * with the three.js examples), kept to its idle animation and made lighter.
 * Arms are posed on top of the idle by a small two-bone solver, so hands can hold a cup, wave or clap.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
// Inlined: works the same on the website, in the Android and desktop apps, and with no network.
import robotData from './robot.glb?inline';
import { mix } from './kit';

let loading: Promise<GLTF> | null = null;
export function loadRobot(): Promise<GLTF> {
  return (loading ??= (async () => {
    const raw = atob(robotData.slice(robotData.indexOf(',') + 1));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new GLTFLoader().parseAsync(bytes.buffer, '');
  })().catch((e) => {
    loading = null;
    throw e;
  }));
}

type Side = 'Left' | 'Right';
export interface ArmPose {
  /** hand position, in the robot's own space (metres, facing +z) */
  to: THREE.Vector3;
  /** which way the elbow points */
  elbow: THREE.Vector3;
  /** which way the fingers point */
  fingers: THREE.Vector3;
  /** 0 = the idle animation, 1 = this pose */
  w: number;
  /** 0 = open hand, 1 = closed on something */
  grip: number;
}

const V = () => new THREE.Vector3();
const a = V(), b = V(), c = V(), t = V(), d = V(), p = V(), e = V(), u = V(), v = V();
const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), wq = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);

const BENT = ['Spine', 'Spine1', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];

export class Robot {
  root = new THREE.Group();
  arms: Record<Side, ArmPose>;
  /** head turn: up/down and left/right, on top of the idle */
  look = { x: 0, y: 0 };
  /** bones bent forwards (+) or backwards, in radians, on top of the idle: legs, feet and spine */
  bend: Record<string, number> = {};
  /** which way each palm looks, in the robot's own space; null = as it falls */
  palm: Record<Side, THREE.Vector3 | null> = { Left: null, Right: null };
  chest: THREE.Object3D;
  neck: THREE.Object3D;
  protected mixer: THREE.AnimationMixer;
  protected bones = new Map<string, THREE.Object3D>();
  protected rest = new Map<THREE.Object3D, THREE.Quaternion>();
  protected posed: THREE.Object3D[] = [];
  protected mats: THREE.Material[] = [];

  constructor(gltf: GLTF, joints: THREE.ColorRepresentation, phase: number) {
    const body = cloneSkinned(gltf.scene);
    body.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(body).getSize(V());
    body.scale.multiplyScalar(1.8 / size.y);
    this.root.add(body);
    const jc = new THREE.Color(joints);
    const skin = new THREE.MeshPhysicalMaterial({ color: 0xf4f6fa, metalness: 0.1, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
    const joint = new THREE.MeshPhysicalMaterial({ color: jc, metalness: 0.35, roughness: 0.3, clearcoat: 1, emissive: jc.clone().multiplyScalar(0.5), emissiveIntensity: 0.35 });
    this.mats.push(skin, joint);
    body.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) {
        m.material = /joint/i.test((m.material as THREE.Material).name) ? joint : skin;
        m.frustumCulled = false;
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData.keep = true;
      }
      const name = o.name.replace(/^mixamorig:?/, '');
      if ((o as THREE.Bone).isBone) this.bones.set(name, o);
    });
    for (const s of ['Left', 'Right']) for (const n of ['Shoulder', 'Arm', 'ForeArm', 'Hand']) this.posed.push(this.bone(s + n));
    for (const [n, o] of this.bones) if (/Hand(Index|Middle|Ring|Pinky|Thumb)[123]$/.test(n)) this.posed.push(o);
    for (const n of BENT) this.posed.push(this.bone(n));
    this.posed.push(this.bone('Neck'), this.bone('Head'));
    this.chest = this.bone('Spine2');
    this.neck = this.bone('Neck');
    const arm = (s: number): ArmPose => ({ to: new THREE.Vector3(s * 0.3, 0.9, 0.1), elbow: new THREE.Vector3(s, -0.6, -0.3), fingers: new THREE.Vector3(0, -1, 0), w: 0, grip: 0 });
    this.arms = { Left: arm(1), Right: arm(-1) };
    this.mixer = new THREE.AnimationMixer(body);
    const idle = this.mixer.clipAction(gltf.animations[0]!);
    idle.play();
    this.mixer.update(phase);
    for (const o of this.posed) this.rest.set(o, o.quaternion.clone());
  }

  bone(name: string) {
    const o = this.bones.get(name);
    if (!o) throw new Error('robot bone ' + name);
    return o;
  }

  update(dt: number) {
    // hand the idle its own pose back before it moves on
    for (const o of this.posed) o.quaternion.copy(this.rest.get(o)!);
    this.mixer.update(dt);
    for (const o of this.posed) this.rest.get(o)!.copy(o.quaternion);
    this.root.updateMatrixWorld(true);
    // a leg is bent from the hip down, the back from the bottom up
    for (const n of BENT)
      if (this.bend[n]) {
        this.root.getWorldQuaternion(wq);
        this.turnWorld(this.bone(n), q.setFromAxisAngle(u.copy(X).applyQuaternion(wq), this.bend[n]!), 1);
      }
    if (this.look.x || this.look.y)
      for (const n of ['Neck', 'Head']) {
        const o = this.bone(n);
        // turn around the robot's own axes, half in the neck and half in the head
        this.root.getWorldQuaternion(wq);
        this.turnWorld(o, q.setFromAxisAngle(u.copy(X).applyQuaternion(wq), this.look.x / 2), 1);
        this.turnWorld(o, q.setFromAxisAngle(u.set(0, 1, 0), this.look.y / 2), 1);
      }
    this.solve('Left', 1);
    this.solve('Right', -1);
  }

  /** Applies a world-space rotation to a bone, partly if w < 1. */
  private turnWorld(o: THREE.Object3D, turn: THREE.Quaternion, w: number) {
    o.parent!.getWorldQuaternion(pq);
    // local' = parent^-1 * turn * parent * local
    const local = pq.clone().invert().multiply(turn).multiply(pq).multiply(o.quaternion);
    o.quaternion.slerp(local, w);
    o.updateMatrixWorld(true);
  }

  protected solve(side: Side, s: number) {
    const pose = this.arms[side];
    if (pose.w <= 0.001) return;
    const arm = this.bone(side + 'Arm'), fore = this.bone(side + 'ForeArm'), hand = this.bone(side + 'Hand');
    arm.getWorldPosition(a);
    fore.getWorldPosition(b);
    hand.getWorldPosition(c);
    const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
    // reaching up lifts the shoulder too
    t.copy(pose.to);
    this.root.localToWorld(t);
    t.lerpVectors(c, t, pose.w);
    d.subVectors(t, a);
    const dist = Math.min(d.length(), (l1 + l2) * 0.995);
    d.normalize();
    p.copy(pose.elbow).transformDirection(this.root.matrixWorld);
    p.addScaledVector(d, -p.dot(d)).normalize();
    const cos = Math.min(1, Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
    e.copy(a).addScaledVector(d, l1 * cos).addScaledVector(p, l1 * Math.sqrt(1 - cos * cos));
    // keep the idle's own elbow while the pose is fading in
    u.subVectors(b, a).normalize();
    v.subVectors(e, a).normalize();
    this.turnWorld(arm, q.setFromUnitVectors(u, v), Math.min(1, pose.w * 1.2));
    fore.getWorldPosition(b);
    hand.getWorldPosition(c);
    u.subVectors(c, b).normalize();
    v.copy(a).addScaledVector(d, dist).sub(b).normalize();
    this.turnWorld(fore, q.setFromUnitVectors(u, v), Math.min(1, pose.w * 1.2));
    // hand: fingers one way, then rolled around them until the palm looks the right way
    hand.getWorldPosition(c);
    this.bone(side + 'HandMiddle1').getWorldPosition(b);
    u.subVectors(b, c).normalize();
    v.copy(pose.fingers).transformDirection(this.root.matrixWorld);
    this.turnWorld(hand, q.setFromUnitVectors(u, v), pose.w);
    if (this.palm[side]) this.roll(side, this.palm[side]!, pose.w);
    const curl = pose.grip * pose.w;
    if (curl > 0)
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky'])
        for (const n of [1, 2, 3]) {
          const o = this.bone(`${side}Hand${f}${n}`);
          o.quaternion.multiply(q.setFromAxisAngle(Z, -s * curl * mix(0.75, 1.0, n / 3)));
        }
  }

  /** Rolls a hand around its own fingers until the palm looks towards `want`. */
  private roll(side: Side, want: THREE.Vector3, w: number) {
    const hand = this.bone(side + 'Hand');
    hand.getWorldPosition(a);
    this.bone(side + 'HandMiddle1').getWorldPosition(b);
    const along = t.subVectors(b, a).normalize();
    // from the little finger to the forefinger, across the hand
    this.bone(side + 'HandIndex1').getWorldPosition(c);
    this.bone(side + 'HandPinky1').getWorldPosition(d);
    const now = u.crossVectors(c.sub(d).normalize(), along).multiplyScalar(side === 'Left' ? -1 : 1);
    this.root.getWorldQuaternion(wq);
    const to = v.copy(want).applyQuaternion(wq);
    now.addScaledVector(along, -now.dot(along)).normalize();
    to.addScaledVector(along, -to.dot(along)).normalize();
    const angle = Math.atan2(p.crossVectors(now, to).dot(along), now.dot(to));
    this.turnWorld(hand, q.setFromAxisAngle(along, angle * w), 1);
  }

  dispose() {
    this.mixer.stopAllAction();
    for (const m of this.mats) m.dispose();
  }
}
