/**
 * The Petits Chevaux table in 3D: an inlaid wooden board (a square one with four arms, a round one with up to ten),
 * raised staircases, a stable for each player and the horses. It only draws: the game tells it which move to play.
 */
import { sharp } from '../../light';
import { sfx } from '../../sound/sound';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { hasShelters, HIT_MS, HOME_MS, HOP_MS, EXIT_MS, isShelter, lapOf, perArm, STEPS } from '../../../games/chevaux/logic';
import { woodGrain } from '../Board3D';
import { Stud } from './horse';
import { layout, riseOf, stairWidth, type Layout, type P2 } from './layout';

export interface Rider {
  id: string;
  arm: number;
  color: string;
  horses: number[];
}
type Tween = { t0: number; dur: number; step(k: number): void; done?(): void };
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const WOOD = { field: '#a9713a', track: '#3a1f11', cell: '#e2bf86', frame: '#43281a', idle: '#8a6a48' };

export class RaceBoard {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 1, 0.1, 300);
  private controls: OrbitControls;
  private L: Layout;
  private lap: number;
  private studs = new Map<string, Stud>();
  private herd = new Map<string, THREE.Group[]>();
  private riders: Rider[];
  private marks = new THREE.Group();
  private picks: { horse: number; mesh: THREE.Object3D; ring: THREE.Mesh; goal: THREE.Mesh }[] = [];
  private turnGlow: THREE.Mesh;
  private tweens: Tween[] = [];
  private textures: THREE.Texture[] = [];
  private ringTex: THREE.Texture;
  private glowTex: THREE.Texture;
  private dirty = true;
  private raf = 0;
  private ro: ResizeObserver;
  private view: '3d' | 'top' = '3d';
  /** horses are a little larger on a small screen */
  private big = 1;
  locked = false;
  onPick: (horse: number) => void = () => {};
  onFrame: () => void = () => {};

  constructor(private host: HTMLElement, arms: number, seat: number, riders: Rider[]) {
    this.L = layout(arms, seat);
    this.lap = lapOf(arms);
    this.riders = riders.map((r) => ({ ...r, horses: r.horses.slice() }));
    const S = this.L.half;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(sharp(2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.domElement.className = 'board3d-canvas';
    host.appendChild(r.domElement);

    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.environmentIntensity = 0.34;
    const room = new THREE.Color(0x0b0906);
    this.scene.background = room;
    this.scene.fog = new THREE.Fog(room, S * 4, S * 9);
    this.scene.add(new THREE.HemisphereLight(0xfff1dc, 0x241a10, 0.2));
    const spot = new THREE.SpotLight(0xffe4bd, 1.55, 0, Math.atan(0.52), 0.55, 0);
    spot.position.set(-S * 0.6, S * 4, S * 0.9);
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.camera.near = S * 2;
    spot.shadow.camera.far = S * 7;
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.03;
    spot.shadow.radius = 4;
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.5);
    fill.position.set(S, S * 0.8, -S * 0.6);
    this.scene.add(spot, spot.target, fill);

    this.ringTex = this.keep(mark('ring'));
    this.glowTex = this.keep(mark('glow'));
    this.buildBoard();
    this.scene.add(this.marks);
    this.turnGlow = this.flat(this.keep(mark('halo')), 0xffd66b, this.L.paddock.size * 2.7);
    this.turnGlow.visible = false;
    this.scene.add(this.turnGlow);
    for (const p of riders) {
      const stud = new Stud(p.color);
      this.studs.set(p.id, stud);
      this.herd.set(p.id, p.horses.map(() => {
        const h = stud.horse();
        this.scene.add(h);
        return h;
      }));
    }
    this.sync(riders);

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = 1.25;
    this.controls.minDistance = S * 0.8;
    this.controls.maxDistance = S * 7;
    this.controls.addEventListener('change', () => (this.dirty = true));
    this.setView('3d', false);
    this.restoreLock();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.bindPointer();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.tick(now);
    };
    this.raf = requestAnimationFrame(loop);
    (host as unknown as { race?: RaceBoard }).race = this; // lets the live checks find horses on screen
  }

  /* ---------------------------------------------------------------- places */

  private rider(id: string) {
    return this.riders.find((p) => p.id === id)!;
  }
  /** Where a horse stands, and which way it looks. */
  private place(p: Rider, horse: number, at: number): { pos: THREE.Vector3; yaw: number } {
    const home = at >= this.lap - 1 + STEPS;
    if (at < 0 || home) {
      const s = this.L.slot(p.arm, horse, p.horses.length);
      // resting horses all look the same way, a little towards the player
      return { pos: new THREE.Vector3(s.x, 0.03, s.z), yaw: -0.5 };
    }
    const s = this.L.spot(p.arm, at);
    const n = at + 1 > this.lap - 1 ? { x: 0, z: 0 } : this.L.spot(p.arm, at + 1);
    return { pos: new THREE.Vector3(s.x, riseOf(at - this.lap + 1), s.z), yaw: yawTo(s, n) };
  }
  private mesh(id: string, horse: number) {
    return this.herd.get(id)![horse]!;
  }
  private put(p: Rider, i: number) {
    const m = this.mesh(p.id, i), at = p.horses[i]!;
    const { pos, yaw } = this.place(p, i, at);
    m.position.copy(pos);
    m.rotation.set(0, yaw, 0);
    m.scale.setScalar(this.big);
    this.studs.get(p.id)!.crown(m, at >= this.lap - 1 + STEPS);
  }

  /** Every horse to its place, at once. */
  sync(riders: Rider[]) {
    this.tweens = this.tweens.filter((t) => t.t0 < 0);
    for (const r of riders) {
      const p = this.rider(r.id);
      if (!p) continue;
      p.horses = r.horses.slice();
      p.horses.forEach((_, i) => this.put(p, i));
    }
    this.dirty = true;
  }
  /** Takes the horses of somebody who left off the table. */
  retire(id: string) {
    for (const m of this.herd.get(id) ?? []) m.visible = false;
    this.dirty = true;
  }

  /** On the page: the middle of a stable, a horse, or a square of the track (for effects, names and tests). */
  screen(x: number, y: number, z: number) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }
  boxOf(x: number, y: number, z: number, size = 1.4) {
    const a = this.screen(x, y, z);
    const r = this.renderer.domElement.getBoundingClientRect();
    const w = (r.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.length())) * size;
    return { ...a, w, h: w };
  }
  horseBox(id: string, horse: number) {
    const m = this.mesh(id, horse).position;
    return this.boxOf(m.x, m.y + 0.6, m.z);
  }
  stableBox(arm: number) {
    const s = this.L.stable(arm);
    return this.boxOf(s.x, 0.4, s.z, this.L.paddock.size * 2);
  }
  /** Where a name goes: the outer edge of the stable, as seen from the table's bottom side. */
  nameSpot(arm: number) {
    const s = this.L.stable(arm);
    const p = this.screen(s.x, 0, s.z + this.L.paddock.size * 0.93);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: p.x - r.left, y: p.y - r.top };
  }
  middleBox() {
    return this.boxOf(0, 0.5, 0, 3);
  }

  /* ----------------------------------------------------------------- moves */

  /** One hop per square, from the stable onto the track, or up the stairs. */
  move(id: string, horse: number, from: number, to: number) {
    const p = this.rider(id), m = this.mesh(id, horse);
    this.setMoves(id, []);
    p.horses[horse] = to;
    const hop = (a: { pos: THREE.Vector3; yaw: number }, b: { pos: THREE.Vector3; yaw: number }, ms: number, lift: number, next?: () => void) => {
      const start = m.position.clone(), y0 = m.rotation.y, dy = angle(y0, yawTo({ x: start.x, z: start.z }, { x: b.pos.x, z: b.pos.z }));
      this.tween(ms, (k) => {
        m.position.lerpVectors(start, b.pos, k);
        m.position.y += Math.sin(Math.PI * k) * lift;
        m.rotation.y = y0 + dy * Math.min(1, k * 2.5);
        // the nose goes up, then down, like a rocking horse
        m.rotation.z = Math.cos(Math.PI * k) * 0.2 * Math.min(1, lift * 3);
      }, () => {
        m.rotation.z = 0;
        sfx('hoof', { gap: 30 });
        next?.();
      });
    };
    if (from < 0) return hop(this.place(p, horse, -1), this.place(p, horse, to), EXIT_MS - 60, 1.3, () => this.settle(m, this.place(p, horse, to).yaw));
    const step = (x: number) => {
      const k = x > this.lap - 1 ? x - this.lap + 1 : 0;
      const b = this.stairPlace(p, x, k);
      hop(this.place(p, horse, x - 1), b, HOP_MS, k ? 0.4 : 0.3, () => (x < to ? step(x + 1) : this.settle(m, b.yaw)));
    };
    step(from + 1);
  }
  /** Like place(), but the sixth step is really climbed before the horse goes back to its stable. */
  private stairPlace(p: Rider, at: number, k: number) {
    if (k < STEPS) return this.place(p, 0, at);
    const s = this.L.stair(p.arm, STEPS);
    return { pos: new THREE.Vector3(s.x, riseOf(STEPS), s.z), yaw: yawTo(s, { x: 0, z: 0 }) };
  }
  private settle(m: THREE.Object3D, yaw: number) {
    const y0 = m.rotation.y, d = angle(y0, yaw);
    this.tween(180, (k) => {
      m.rotation.y = y0 + d * k;
      m.scale.set(1 + Math.sin(Math.PI * k) * 0.08, 1 - Math.sin(Math.PI * k) * 0.12, 1 + Math.sin(Math.PI * k) * 0.08).multiplyScalar(this.big);
    });
  }

  /** A horse that was caught flies back to its stable, head over heels. */
  sendBack(id: string, horse: number) {
    sfx('hit', { vol: 0.8 });
    sfx('fall', { wait: 120 });
    const p = this.rider(id), m = this.mesh(id, horse);
    p.horses[horse] = -1;
    const { pos, yaw } = this.place(p, horse, -1);
    const a = m.position.clone(), y0 = m.rotation.y;
    this.tween(HIT_MS - 250, (k) => {
      const e = ease(k);
      m.position.lerpVectors(a, pos, e);
      m.position.y += Math.sin(Math.PI * e) * 3;
      m.rotation.set(0, y0 + angle(y0, yaw) * e, Math.PI * 4 * e);
    }, () => {
      m.rotation.set(0, yaw, 0);
      this.settle(m, yaw);
    });
  }

  /** The sixth step: a leap to the middle, a proud turn, then back to the stable on a golden base. */
  comeHome(id: string, horse: number) {
    sfx('great', { wait: 250 });
    const p = this.rider(id), m = this.mesh(id, horse);
    const a = m.position.clone(), top = new THREE.Vector3(0, riseOf(STEPS) + 0.14, 0), y0 = m.rotation.y;
    const back = this.place(p, horse, this.lap - 1 + STEPS);
    this.tween(320, (k) => {
      m.position.lerpVectors(a, top, k);
      m.position.y += Math.sin(Math.PI * k) * 0.9;
    }, () => {
      this.studs.get(id)!.crown(m, true);
      this.tween(560, (k) => {
        m.rotation.y = y0 + ease(k) * Math.PI * 2;
        m.scale.setScalar(this.big * (1 + Math.sin(Math.PI * k) * 0.5));
        m.rotation.z = Math.sin(Math.PI * k) * 0.35;
      }, () => {
        const y1 = m.rotation.y;
        this.tween(HOME_MS - 960, (k) => {
          const e = ease(k);
          m.position.lerpVectors(top, back.pos, e);
          m.position.y += Math.sin(Math.PI * e) * 2.2;
          m.rotation.y = y1 + angle(y1, back.yaw) * e;
        }, () => m.rotation.set(0, back.yaw, 0));
      });
    });
  }

  /** The horses their owner may move now, each with a ring under it and another where it would land. */
  setMoves(id: string, moves: { horse: number; to: number }[]) {
    for (const c of [...this.marks.children]) {
      this.marks.remove(c);
      (c as THREE.Mesh).geometry.dispose();
      ((c as THREE.Mesh).material as THREE.Material).dispose();
    }
    this.picks.forEach((x) => (x.mesh.position.y = x.mesh.userData.y));
    this.picks = moves.map(({ horse, to }) => {
      const p = this.rider(id), mesh = this.mesh(id, horse);
      const home = to >= this.lap - 1 + STEPS;
      const goalAt = home ? this.stairPlace(p, to, STEPS).pos : this.place(p, horse, to).pos;
      const ring = this.flat(this.glowTex, 0xffe9a8, 1.9), goal = this.flat(this.ringTex, 0x3dff86, 1.1);
      ring.position.copy(mesh.position).y += 0.02;
      goal.position.copy(goalAt).y += 0.035;
      this.marks.add(ring, goal);
      mesh.userData.y = mesh.position.y;
      return { horse, mesh, ring, goal };
    });
    this.dirty = true;
  }

  /** A warm light around the stable of the player to move. */
  setTurn(arm: number | null) {
    this.turnGlow.visible = arm !== null;
    if (arm !== null) {
      const s = this.L.stable(arm);
      this.turnGlow.position.set(s.x, 0.012, s.z);
    }
    this.dirty = true;
  }

  private bindPointer() {
    const el = this.renderer.domElement;
    let down: { x: number; y: number; id: number } | null = null;
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, id: e.pointerId }));
    el.addEventListener('pointerup', (e) => {
      if (!down || down.id !== e.pointerId) return;
      const far = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (far > 8) return; // that was a drag to turn the board
      const horse = this.pick(e.clientX, e.clientY);
      if (horse !== null) this.onPick(horse);
    });
  }
  /** The movable horse nearest to a tap, by itself or by the square it would reach: small screens need the room. */
  private pick(x: number, y: number): number | null {
    let best = 46, who: number | null = null;
    for (const p of this.picks)
      for (const [o, lift] of [[p.mesh, 0.55], [p.goal, 0]] as const) {
        const s = this.screen(o.position.x, o.position.y + lift, o.position.z);
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < best) (best = d), (who = p.horse);
      }
    return who;
  }

  /* ---------------------------------------------------------------- camera */

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 40 : 32;
    this.camera.updateProjectionMatrix();
    this.big = w < 600 ? 1.22 : 1;
    this.herd.forEach((l) => l.forEach((m) => m.scale.setScalar(this.big)));
    if (!this.locked) this.setView(this.view, false);
    this.dirty = true;
  }
  /** As close as possible with the whole board in the frame: where the camera goes, and the point it looks at. */
  private viewPos(view: '3d' | 'top') {
    const S = this.L.half + 0.42;
    const narrow = this.camera.aspect < 1.1;
    const dir = (view === 'top' ? new THREE.Vector3(0, 1, 0.0008) : new THREE.Vector3(0, narrow ? 1.9 : 1.35, 0.92)).normalize();
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      let x = Math.sin(a), z = Math.cos(a);
      if (this.L.square) {
        const m = Math.max(Math.abs(x), Math.abs(z));
        (x /= m), (z /= m);
      }
      pts.push(new THREE.Vector3(x * S, 0, z * S), new THREE.Vector3(x * S * 0.9, 1, z * S * 0.9));
    }
    const cam = this.camera.clone();
    const aim = new THREE.Vector3();
    const span = (d: number) => {
      cam.position.copy(dir).multiplyScalar(d).add(aim);
      cam.lookAt(aim);
      cam.updateMatrixWorld();
      let x = 0, lo = 9, hi = -9;
      for (const p of pts) {
        const q = p.clone().project(cam);
        x = Math.max(x, Math.abs(q.x));
        lo = Math.min(lo, q.y);
        hi = Math.max(hi, q.y);
      }
      return { x, lo, hi };
    };
    let d = S * 5;
    for (let turn = 0; turn < 12; turn++) {
      let lo = S, hi = S * 9;
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2, f = span(mid);
        if (f.x < 0.985 && f.hi - f.lo < 1.94) hi = mid;
        else lo = mid;
      }
      d = hi;
      // the far side looks smaller: aim a little nearer so that the board sits in the middle
      const f = span(d);
      aim.z -= ((f.hi + f.lo) / 2) * d * 0.3;
    }
    return { pos: dir.multiplyScalar(d).add(aim), aim };
  }
  setView(view: '3d' | 'top', animate = true) {
    if (this.locked && view === this.view) return;
    if (this.locked) this.setLocked(false);
    this.view = view;
    const { pos: goal, aim } = this.viewPos(view), start = this.camera.position.clone(), look = this.controls.target.clone();
    if (!animate) {
      this.camera.position.copy(goal);
      this.controls.target.copy(aim);
      this.controls.update();
      this.dirty = true;
      return;
    }
    this.tween(700, (k) => {
      this.camera.position.lerpVectors(start, goal, ease(k));
      this.controls.target.lerpVectors(look, aim, ease(k));
      this.controls.update();
    });
  }
  private get lockKey() {
    return `tgos.cam3d.chevaux.${this.L.arms}`;
  }
  /** Freezes the camera where the player likes it, for the next games too. */
  setLocked(on: boolean) {
    this.locked = on;
    this.controls.enabled = !on;
    try {
      if (on) localStorage.setItem(this.lockKey, JSON.stringify([...this.camera.position.toArray(), ...this.controls.target.toArray()]));
      else localStorage.removeItem(this.lockKey);
    } catch {
      /* private mode: the lock still works for this game */
    }
  }
  private restoreLock() {
    try {
      const p = JSON.parse(localStorage.getItem(this.lockKey) || 'null') as number[] | null;
      if (p?.length !== 6 || !p.every(Number.isFinite)) return;
      this.camera.position.set(p[0]!, p[1]!, p[2]!);
      this.controls.target.set(p[3]!, p[4]!, p[5]!);
      this.controls.update();
      this.locked = true;
      this.controls.enabled = false;
    } catch {
      /* nothing saved */
    }
  }

  /* ----------------------------------------------------------------- frame */

  private tween(dur: number, step: (k: number) => void, done?: () => void) {
    this.tweens.push({ t0: performance.now(), dur, step, done });
    this.dirty = true;
  }
  private tick(now: number) {
    if (this.tweens.length) {
      const live = this.tweens;
      this.tweens = [];
      const rest: Tween[] = [];
      for (const t of live) {
        const k = Math.min(1, Math.max(0, (now - t.t0) / t.dur));
        t.step(k);
        if (k < 1) rest.push(t);
        else t.done?.();
      }
      this.tweens = rest.concat(this.tweens);
      this.dirty = true;
    }
    if (this.picks.length) {
      const b = Math.sin(now / 190);
      for (const p of this.picks) {
        p.mesh.position.y = p.mesh.userData.y + 0.09 + b * 0.09;
        p.goal.scale.setScalar(1 + b * 0.09);
        (p.ring.material as THREE.MeshBasicMaterial).opacity = 0.75 + b * 0.25;
      }
      this.dirty = true;
    }
    if (!this.locked && this.controls.update()) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    const fog = this.scene.fog as THREE.Fog, d = this.camera.position.length();
    fog.near = d + this.L.half * 1.2;
    fog.far = d + this.L.half * 5;
    this.renderer.render(this.scene, this.camera);
    this.onFrame();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
    });
    this.studs.forEach((s) => s.dispose());
    this.textures.forEach((t) => t.dispose());
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /* ----------------------------------------------------------------- board */

  private keep<T extends THREE.Texture>(t: T): T {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.textures.push(t);
    return t;
  }
  private flat(map: THREE.Texture, color: number, size: number) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, toneMapped: false }),
    );
    m.renderOrder = 2;
    return m;
  }
  private outline(r: number): THREE.Shape {
    const s = new THREE.Shape();
    if (!this.L.square) return s.absarc(0, 0, r, 0, Math.PI * 2) as unknown as THREE.Shape;
    const q = 0.55;
    s.moveTo(-r + q, -r);
    s.lineTo(r - q, -r).quadraticCurveTo(r, -r, r, -r + q);
    s.lineTo(r, r - q).quadraticCurveTo(r, r, r - q, r);
    s.lineTo(-r + q, r).quadraticCurveTo(-r, r, -r, r - q);
    s.lineTo(-r, -r + q).quadraticCurveTo(-r, -r, -r + q, -r);
    return s;
  }

  private paintTop(): THREE.Texture {
    const L = this.L, arms = L.arms, S = L.half, px = 2048;
    const cv = document.createElement('canvas');
    cv.width = cv.height = px;
    const g = cv.getContext('2d')!;
    const u = px / (S * 2);
    const by = new Map(this.riders.map((p) => [p.arm, p.color]));
    const color = (arm: number) => by.get((arm + arms) % arms) ?? WOOD.idle;
    // a warm veneer field, its grain running across
    g.fillStyle = WOOD.field;
    g.fillRect(0, 0, px, px);
    for (let i = 0; i < 6; i++) woodGrain(g, 0, (i * px) / 6, px, px / 6, 0.16, i + 3);
    const shade = g.createRadialGradient(px / 2, px / 2, px * 0.2, px / 2, px / 2, px * 0.72);
    shade.addColorStop(0, 'rgba(255,235,190,.16)');
    shade.addColorStop(1, 'rgba(60,25,5,.34)');
    g.fillStyle = shade;
    g.fillRect(0, 0, px, px);
    g.setTransform(u, 0, 0, u, px / 2, px / 2);
    const disc = (p: P2, r: number, fill: string) => {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(p.x, p.z, r, 0, Math.PI * 2);
      g.fill();
    };
    const line = (p: P2, r: number, style: string, w: number) => {
      g.strokeStyle = style;
      g.lineWidth = w;
      g.beginPath();
      g.arc(p.x, p.z, r, 0, Math.PI * 2);
      g.stroke();
    };

    // stables: a painted ring around a round of the owner's colour
    for (let a = 0; a < arms; a++) {
      const p = L.stable(a), r = L.paddock.size;
      disc(p, r, '#2b170c');
      disc(p, r * 0.95, '#d9b064');
      disc(p, r * 0.92, '#2b170c');
      disc(p, r * 0.89, color(a));
      const v = g.createRadialGradient(p.x, p.z, r * 0.2, p.x, p.z, r * 0.89);
      v.addColorStop(0, 'rgba(255,255,255,.2)');
      v.addColorStop(1, 'rgba(0,0,0,.34)');
      disc(p, r * 0.89, v as unknown as string);
      const mine = this.riders.find((x) => x.arm === a);
      for (let i = 0; i < (mine?.horses.length ?? 0); i++) {
        const s = L.slot(a, i, mine!.horses.length);
        disc(s, 0.44, 'rgba(0,0,0,.28)');
        line(s, 0.44, 'rgba(255,226,150,.85)', 0.035);
      }
      if (!mine) horseshoe(g, p, r * 0.4, 0, 'rgba(43,23,12,.55)', 0.16);
    }

    // the way round: a dark walnut ribbon with a brass line on each side, then a maple round for each square
    const ribbon = (w: number, style: string) => {
      g.strokeStyle = style;
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.beginPath();
      for (let c = 0; c < this.lap; c++) {
        const p = L.cell(c);
        if (c) g.lineTo(p.x, p.z);
        else g.moveTo(p.x, p.z);
      }
      g.closePath();
      g.stroke();
    };
    ribbon(1.06, '#1c0f07');
    ribbon(1.02, '#d9b064');
    ribbon(0.96, '#1c0f07');
    ribbon(0.92, WOOD.track);
    const per = perArm(arms);
    for (let c = 0; c < this.lap; c++) {
      const p = L.cell(c), k = c % per, arm = Math.floor(c / per);
      const own = k === 0 ? arm : k === per - 1 ? arm + 1 : -1;
      disc(p, 0.43, '#1c0f07');
      disc(p, 0.4, own >= 0 ? color(own) : WOOD.cell);
      if (own < 0) {
        g.save();
        g.beginPath();
        g.arc(p.x, p.z, 0.4, 0, Math.PI * 2);
        g.clip();
        for (let i = 0; i < 9; i++) {
          g.strokeStyle = `rgba(120,70,25,${0.1 + ((c * 7 + i * 5) % 9) * 0.018})`;
          g.lineWidth = 0.02;
          g.beginPath();
          const y = p.z - 0.4 + i * 0.1;
          g.moveTo(p.x - 0.4, y);
          g.quadraticCurveTo(p.x, y + (((c * 3 + i) % 5) - 2) * 0.03, p.x + 0.4, y);
          g.stroke();
        }
        g.restore();
      }
      line(p, 0.335, own >= 0 ? 'rgba(255,240,200,.7)' : 'rgba(110,62,22,.4)', 0.02);
      if (k === 0) {
        // the way out of the stable
        const n = L.cell(c + 1), a = Math.atan2(n.z - p.z, n.x - p.x);
        g.save();
        g.translate(p.x, p.z);
        g.rotate(a);
        g.fillStyle = '#fff3cf';
        g.beginPath();
        g.moveTo(0.23, 0);
        g.lineTo(-0.02, 0.2);
        g.lineTo(-0.02, 0.075);
        g.lineTo(-0.22, 0.075);
        g.lineTo(-0.22, -0.075);
        g.lineTo(-0.02, -0.075);
        g.lineTo(-0.02, -0.2);
        g.fill();
        g.restore();
      }
      if (hasShelters(arms) && isShelter(arms, c) && k !== 0) horseshoe(g, p, 0.2, Math.atan2(-p.x, p.z), own >= 0 ? '#fff3cf' : '#a8741d', 0.085);
    }
    return this.keep(new THREE.CanvasTexture(cv));
  }

  private buildBoard() {
    const L = this.L, S = L.half, arms = L.arms;
    const wood = (over: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.32, ...over });
    const add = (m: THREE.Mesh, cast = true) => {
      m.castShadow = cast;
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    // the painted top
    const geo = new THREE.ShapeGeometry(this.outline(S), 64);
    const pos = geo.attributes.position!, uv = geo.attributes.uv!;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / (2 * S) + 0.5, pos.getY(i) / (2 * S) + 0.5);
    geo.rotateX(-Math.PI / 2);
    add(new THREE.Mesh(geo, wood({ map: this.paintTop() })), false);

    // a raised walnut frame
    const fc = document.createElement('canvas');
    fc.width = fc.height = 512;
    const fg = fc.getContext('2d')!;
    fg.fillStyle = WOOD.frame;
    fg.fillRect(0, 0, 512, 512);
    woodGrain(fg, 0, 0, 512, 512, 0.3, 4);
    const ftex = this.keep(new THREE.CanvasTexture(fc));
    ftex.wrapS = ftex.wrapT = THREE.RepeatWrapping;
    ftex.repeat.set(0.16, 0.16);
    const rim = this.outline(S + 0.42);
    rim.holes.push(new THREE.Path(this.outline(S - 0.01).getPoints(64)));
    const frame = new THREE.ExtrudeGeometry(rim, { depth: 0.17, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 72 });
    frame.rotateX(-Math.PI / 2);
    add(new THREE.Mesh(frame, wood({ map: ftex, clearcoat: 0.5 }))).position.y = -0.06;
    const brass = new THREE.MeshStandardMaterial({ color: 0xd9a94a, metalness: 0.9, roughness: 0.3 });
    const base = new THREE.ExtrudeGeometry(this.outline(S + 0.55), { depth: 0.36, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 4, curveSegments: 72 });
    base.rotateX(-Math.PI / 2);
    add(new THREE.Mesh(base, wood({ map: ftex, color: 0xa08a80 }))).position.y = -0.46;

    // staircases rising to the middle, each step marked with the number it asks for
    const byArm = new Map(this.riders.map((p) => [p.arm, p.color]));
    for (let a = 0; a < arms; a++) {
      const o = L.out(a), v = L.side(a);
      const c = new THREE.Color(byArm.get(a) ?? WOOD.idle);
      const paint = wood({ color: c, roughness: 0.36, clearcoat: 0.7, side: THREE.DoubleSide });
      for (let k = 1; k <= STEPS; k++) {
        const mid = L.tip - k * L.step, r1 = mid + L.step / 2, r0 = mid - L.step / 2;
        const w1 = stairWidth(arms, r1) / 2, w0 = stairWidth(arms, r0) / 2;
        const last = k === STEPS;
        const at = (r: number, w: number, y: number) => [o.x * r + v.x * w, y, o.z * r + v.z * w];
        const y = riseOf(k), e = 0.025;
        const side = new THREE.BufferGeometry();
        const q = [at(r1, -w1, 0), at(r1, w1, 0), at(r0, w0, 0), at(r0, -w0, 0), at(r1, -w1, y), at(r1, w1, y), at(r0, w0, y), at(r0, -w0, y)];
        const tri = [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 3, 0, 4, 3, 4, 7, 2, 3, 7, 2, 7, 6, 4, 5, 6, 4, 6, 7];
        side.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((i) => q[i]!), 3));
        side.computeVertexNormals();
        add(new THREE.Mesh(side, last ? brass.clone() : paint.clone()));
        // the tread, with its number
        const tread = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshPhysicalMaterial({ map: this.keep(numberTexture(last && w0 < 0.3 ? '' : String(k), last ? '#5a3506' : '#fff6dc', last ? '#ffd873' : '#' + c.clone().multiplyScalar(0.62).getHexString())), roughness: 0.4, clearcoat: 0.6 }),
        );
        const tg = tread.geometry as THREE.PlaneGeometry;
        const t = [at(r0 + e, -w0 + e, y + 0.004), at(r0 + e, w0 - e, y + 0.004), at(r1 - e, -w1 + e, y + 0.004), at(r1 - e, w1 - e, y + 0.004)];
        t.forEach((p, i) => tg.attributes.position!.setXYZ(i, p[0]!, p[1]!, p[2]!));
        // numbers read from their owner's side
        tg.setAttribute('uv', new THREE.Float32BufferAttribute([1, 1, 0, 1, 1, 0, 0, 0], 2));
        tg.computeVertexNormals();
        (tread.material as THREE.Material).side = THREE.DoubleSide;
        add(tread, false);
      }
    }
    // the middle: a turned dais topped with gold
    const inner = L.tip - STEPS * L.step - L.step / 2;
    const R = Math.max(0.42, Math.min(inner + 0.02, 0.9)), h = riseOf(STEPS) + 0.12;
    const profile: [number, number][] = [[0, 0], [R + 0.06, 0], [R + 0.06, h - 0.08], [R + 0.03, h - 0.04], [R - 0.04, h - 0.02], [R - 0.07, h], [0, h]];
    add(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 64), brass));
    const star = document.createElement('canvas');
    star.width = star.height = 256;
    const sg = star.getContext('2d')!;
    sg.fillStyle = '#5b1420';
    sg.fillRect(0, 0, 256, 256);
    horseshoe(sg, { x: 128, z: 132 }, 66, 0, '#f3cf74', 27);
    const lid = add(new THREE.Mesh(new THREE.CircleGeometry(R - 0.1, 48), wood({ map: this.keep(new THREE.CanvasTexture(star)), clearcoat: 0.8 })), false);
    lid.rotation.x = -Math.PI / 2;
    lid.position.y = h + 0.004;

    // the table under it all
    const tc = document.createElement('canvas');
    tc.width = tc.height = 1024;
    const g = tc.getContext('2d')!;
    ['#22150c', '#1e1209', '#25170d', '#1c1108', '#21140b', '#1b1007'].forEach((c, i) => {
      const y = (i * 1024) / 6;
      g.fillStyle = c;
      g.fillRect(0, y, 1024, 1024 / 6 + 1);
      woodGrain(g, 0, y, 1024, 1024 / 6, 0.14, i + 2);
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.fillRect(0, y, 1024, 2);
    });
    const tt = this.keep(new THREE.CanvasTexture(tc));
    tt.wrapS = tt.wrapT = THREE.RepeatWrapping;
    tt.repeat.set(3, 3);
    const table = add(new THREE.Mesh(new THREE.PlaneGeometry(S * 14, S * 14), wood({ map: tt, roughness: 0.62, clearcoat: 0.2 })), false);
    table.rotation.x = -Math.PI / 2;
    table.rotation.z = 0.12;
    table.position.y = -0.54;
  }
}

/* ------------------------------------------------------------------ helpers */

/** Turn around y so that a horse (made looking along +x) looks from a to b. */
const yawTo = (a: P2, b: P2) => Math.atan2(-(b.z - a.z), b.x - a.x);
/** Shortest way from one angle to another. */
const angle = (a: number, b: number) => {
  const d = (b - a) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

function horseshoe(g: CanvasRenderingContext2D, p: P2, r: number, turn: number, color: string, w: number) {
  g.save();
  g.translate(p.x, p.z);
  g.rotate(turn);
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = 'butt';
  g.beginPath();
  g.ellipse(0, 0, r * 0.86, r, 0, Math.PI * 0.68, Math.PI * 2.32);
  g.stroke();
  g.restore();
}

function numberTexture(n: string, ink: string, ground: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = ground;
  g.fillRect(0, 0, 96, 96);
  g.fillStyle = ink;
  g.font = "700 64px Cinzel, Georgia, serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(n, 48, 52);
  return new THREE.CanvasTexture(c);
}

function mark(kind: 'ring' | 'glow' | 'halo') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  if (kind === 'ring') {
    g.fillStyle = 'rgba(255,255,255,.28)';
    g.strokeStyle = '#fff';
    g.lineWidth = 11;
    g.beginPath();
    g.arc(64, 64, 50, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  } else if (kind === 'halo') {
    // a ring of light just around the stable, which keeps its colour
    const r = g.createRadialGradient(64, 64, 42, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,0)');
    r.addColorStop(0.1, 'rgba(255,255,255,1)');
    r.addColorStop(0.36, 'rgba(255,255,255,.6)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  } else {
    const r = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.55, 'rgba(255,255,255,.6)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}
