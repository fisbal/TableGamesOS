/** One avatar: the robot of the winners' show, reshaped, dressed, given a face, and able to walk and run. */
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { Robot, type ArmPose } from '../podium/robot';
import { clamp } from '../podium/kit';
import { outfit, shapedGeometry, SHAPES, widen } from './body';
import type { AvatarDef } from '../../../shared/avatars';
import { Face, type Mood } from './face';
import type { Human } from '../humans/human';
import type { FilmPerson } from '../film/people';
import { tie } from '../film/body';
import { buildHair, SKULL } from './hair';
import { buildCape, chestGear, headGear, hipCloth } from './gear';
import { moves, type MoveName } from './moves';

type Side = 'Left' | 'Right';
const HEAD = 1.2; // a slightly larger head reads better on a phone
const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), rq = new THREE.Quaternion();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();

export class Android extends Robot {
  face: Face | Human | FilmPerson;
  /** extra turns, radians, around the figure's own axes: x forwards, y left, z towards its left */
  sway: Record<'Hips' | 'Spine' | 'Spine1' | 'Neck' | 'Head', THREE.Vector3> = { Hips: new THREE.Vector3(), Spine: new THREE.Vector3(), Spine1: new THREE.Vector3(), Neck: new THREE.Vector3(), Head: new THREE.Vector3() };
  /** bent fingers, 0..1, per hand: index + middle, ring + little, thumb */
  fingers: Record<Side, [number, number, number]> = { Left: [0, 0, 0], Right: [0, 0, 0] };
  /** how hard the air pushes the cape, 0..1 */
  wind = 0;
  private acts: Record<MoveName, THREE.AnimationAction>;
  private idle: THREE.AnimationAction;
  private capeBones: THREE.Bone[] = [];
  private clock = 0;
  private own: THREE.Object3D[] = [];
  private blinkAt = 1.6;
  private enlarged: THREE.Group;

  constructor(gltf: GLTF, readonly def: AvatarDef, private human?: Human | FilmPerson) {
    super(gltf, def.look.joints, def.pitch * 3);
    const l = human ? { ...def.look, ...human.look(def.look) } : def.look;
    const meshes: THREE.SkinnedMesh[] = [];
    this.root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && meshes.push(o as THREE.SkinnedMesh));
    const source: THREE.SkinnedMesh[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && source.push(o as THREE.SkinnedMesh));
    const shell = source.find((m) => !/joint/i.test((m.material as THREE.Material).name))!;
    meshes.forEach((m) => {
      const from = source.find((s) => s.name === m.name)!;
      m.geometry = shapedGeometry(from, l.build);
      m.material = outfit(l, from === shell ? 'shell' : 'joints', !!human);
      this.mats.push(m.material as THREE.Material);
    });
    if (human && 'body' in human) {
      // our own body, clothes and hands instead of the robot's
      const sk = shell.skeleton, body = meshes.find((m) => m.name === shell.name)!;
      for (const m of meshes) m.visible = false;
      for (const m of tie(human.body(), body, new THREE.Matrix4().multiplyMatrices(sk.bones[0]!.matrixWorld, sk.boneInverses[0]!).invert())) this.own.push(m);
      // relaxed shoulders: the arms start a little lower
      for (const s of ['Left', 'Right']) {
        const arm = this.bone(s + 'Arm');
        arm.parent!.updateWorldMatrix(true, false);
        const p = arm.getWorldPosition(new THREE.Vector3());
        p.y -= 0.028;
        arm.position.copy(arm.parent!.worldToLocal(p));
      }
    }
    widen((n) => this.bone(n), l.build);

    this.face = human ?? new Face(shell, l, def.she);
    const head = this.mount('Head', new THREE.Vector3(0, 1.596, -0.01));
    const bigger = new THREE.Group();
    head.add(bigger);
    bigger.add(this.face.mesh, ...(human ? human.hair() : buildHair(l)), ...headGear(l));
    this.bone('Head').scale.setScalar(human ? 1 : HEAD);
    this.enlarged = bigger;
    if (human) {
      // around the top of the neck
      const k = 1.06;
      bigger.scale.setScalar(k);
      bigger.position.set(0, 1.56 * (1 - k), -0.02 * (1 - k));
    }
    const wide = SHAPES[l.build].shoulders;
    { const parts = chestGear(l, wide); if (parts.length) this.mount('Spine2', new THREE.Vector3(0, 1.334, -0.002)).add(...parts); }

    // cloth that follows the legs shares the body's own skeleton
    const cl = hipCloth(l);
    if (cl) {
      const sk = shell.skeleton, body = meshes.find((m) => m.name === shell.name)!;
      const back = new THREE.Matrix4().multiplyMatrices(sk.bones[0]!.matrixWorld, sk.boneInverses[0]!).invert();
      cl.g.applyMatrix4(back);
      cl.g.computeVertexNormals();
      const at = cl.bones.map((n) => body.skeleton.bones.findIndex((o) => o.name.replace(/^mixamorig:?/, '') === n));
      cl.g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(cl.index.map((i) => at[i]!), 4));
      cl.g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(cl.weight, 4));
      const m = new THREE.SkinnedMesh(cl.g, cl.m);
      body.parent!.add(m);
      m.bind(body.skeleton, body.bindMatrix);
      m.frustumCulled = false;
      m.castShadow = true;
      this.own.push(m);
    }
    if (l.extras?.includes('cape')) {
      const cape = buildCape(l, wide);
      this.capeBones = cape.bones;
      this.mount('Spine2', new THREE.Vector3(0, 1.334, -0.002)).add(cape.mesh);
    }
    for (const o of this.own) o.traverse((x) => ((x as THREE.Mesh).isMesh ? (x.castShadow = !((x as THREE.Mesh).material as THREE.Material).transparent) : 0));

    this.idle = this.mixer.existingAction(gltf.animations[0]!)!;
    const mv = moves();
    this.acts = { walk: this.mixer.clipAction(mv.walk), run: this.mixer.clipAction(mv.run) };
    for (const x of Object.values(this.acts)) x.setEffectiveWeight(0).play();
    // these move on top of the clips too, so they need their own pose back each frame
    for (const n of ['Hips', 'Spine', 'Spine1']) {
      const o = this.bone(n);
      this.posed.push(o);
      this.rest.set(o, o.quaternion.clone());
    }
  }

  /** A holder on a bone, in which one unit is a metre and the origin is the resting figure's. */
  private mount(bone: string, at: THREE.Vector3) {
    const g = new THREE.Group();
    g.scale.setScalar(100);
    g.position.copy(at).multiplyScalar(-100);
    this.bone(bone).add(g);
    this.own.push(g);
    return g;
  }

  /** Mix of standing, walking and running; they need not add up to one. */
  gait(walk: number, run: number, speed = 1) {
    const still = Math.max(0, 1 - walk - run);
    this.idle.setEffectiveWeight(still);
    this.acts.walk.setEffectiveWeight(walk).setEffectiveTimeScale(speed);
    this.acts.run.setEffectiveWeight(run).setEffectiveTimeScale(speed);
  }

  /** Restarts both gaits on the same foot. */
  firstStep() {
    this.acts.walk.time = this.acts.run.time = 0;
  }

  /** The plain robot closes its hand its own way; here the fingers have their own joints to follow. */
  protected solve(side: Side, s: number) {
    const p = this.arms[side], grip = p.grip;
    p.grip = 0;
    super.solve(side, s);
    p.grip = grip;
  }

  update(dt: number) {
    super.update(dt);
    this.clock += dt;
    this.root.getWorldQuaternion(rq);
    for (const [n, r] of Object.entries(this.sway)) {
      if (!r.x && !r.y && !r.z) continue;
      const o = this.bone(n);
      for (const [axis, v] of [[a.set(1, 0, 0), r.x], [b.set(0, 1, 0), r.y], [c.set(0, 0, 1), -r.z]] as const) if (v) this.spin(o, axis, v);
    }
    // the arms were solved before the body swayed: once more, from where the shoulders are now
    for (const s of ['Left', 'Right'] as const) this.solve(s, s === 'Left' ? 1 : -1);
    for (const s of ['Left', 'Right'] as const) {
      const hold = this.arms[s].grip * this.arms[s].w * 0.6;
      const f = this.fingers[s].map((v, i) => Math.max(v, i < 2 ? hold : hold * 0.5)), z = s === 'Left' ? -1 : 1;
      if (!f.some((v) => v)) continue;
      for (const [names, k] of [[['Index', 'Middle'], f[0]!], [['Ring', 'Pinky'], f[1]!]] as const)
        for (const name of names) for (const i of [1, 2, 3]) this.bone(`${s}Hand${name}${i}`).quaternion.multiply(q.setFromAxisAngle(d.set(0, 0, z), k * (i === 3 ? 1 : 1.5)));
      if (f[2]) {
        this.bone(`${s}HandThumb2`).quaternion.multiply(q.setFromAxisAngle(d.set(0, -z, z * 0.8).normalize(), f[2]! * 0.75));
        this.bone(`${s}HandThumb3`).quaternion.multiply(q.setFromAxisAngle(d.set(0, -z, z * 0.5).normalize(), f[2]! * 0.8));
      }
    }
    this.root.updateMatrixWorld(true);
    // cape: hangs, breathes, and flies behind when there is speed
    this.capeBones.forEach((o, i) => {
      const w = this.wind, t = this.clock;
      o.rotation.x = (i === 0 ? 0.1 + 0.55 * w : 0.02 + 0.16 * w) + Math.sin(t * (2 + 7 * w) - i * 0.9) * (0.02 + 0.09 * w) * (i ? 1 : 0.5);
      o.rotation.z = Math.sin(t * 1.7 - i * 0.6) * 0.012;
    });
  }

  private spin(o: THREE.Object3D, axis: THREE.Vector3, v: number) {
    q.setFromAxisAngle(d.copy(axis).applyQuaternion(rq), v);
    o.parent!.getWorldQuaternion(pq);
    o.quaternion.copy(pq.clone().invert().multiply(q).multiply(pq).multiply(o.quaternion));
    o.updateMatrixWorld(true);
  }

  /** Sets one arm: hand here, fingers that way. */
  arm(s: Side, w: number, to: [number, number, number], fingers: [number, number, number], elbow?: [number, number, number], palm?: [number, number, number] | null) {
    const p: ArmPose = this.arms[s];
    p.w = clamp(w);
    p.to.set(...to);
    p.fingers.set(...fingers).normalize();
    if (elbow) p.elbow.set(...elbow).normalize();
    if (palm !== undefined) this.palm[s] = palm && new THREE.Vector3(...palm);
  }

  /** Face, with blinks of its own. */
  mood(m: Mood, talk = 0) {
    let shut = 0;
    const t = this.clock - this.blinkAt;
    if (t > 0) {
      shut = Math.sin(clamp(t / 0.2) * Math.PI);
      if (t > 0.2) this.blinkAt = this.clock + 2.1 + ((this.clock * 7.3) % 1.7);
    }
    if (m === 'kiss') shut = 1;
    this.face.draw(m, shut, talk);
  }

  /** World place of the mouth or the crown of the head. */
  spot(what: 'mouth' | 'crown', out: THREE.Vector3) {
    if (this.human) return this.enlarged.localToWorld(what === 'mouth' ? out.copy(this.human.mouthAt) : out.set(0, SKULL.y + 0.12, 0));
    out.set(0, (what === 'mouth' ? 1.632 : SKULL.y + 0.12) - 1.596, what === 'mouth' ? 0.142 : 0.01).multiplyScalar(100);
    return this.bone('Head').localToWorld(out);
  }

  dispose() {
    super.dispose();
    this.face.dispose();
    for (const o of this.own) {
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        if (!m.userData.keepGeometry && !m.geometry.userData.keep) m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      o.removeFromParent();
    }
  }
}
