/**
 * The winners' show, from the dark stage to the raised cup:
 *   lights up → bronze medal → silver medal → the cup comes down, the winner's name is
 *   engraved on it → the winner raises it under confetti → the camera leaves room for the results.
 * Everything follows one clock, so the show can be skipped or started at its last picture.
 */
import { sharp } from '../../light';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clamp, disposeTree, mix, outBack, outCubic, smooth, span } from './kit';
import { Figure as Body, loadPerson, loadStock } from '../body/figure';
import { FAST, looks, Pace, type Look } from './pace';
import { Beam, buildCurtain, buildFloor, buildRays, buildStep, buildWreath, Confetti, Sparks, STEP_H, STEP_X, Streamers } from './stage';
import { buildMedal, buildTrophy, type Trophy } from './trophy';

export interface PodiumPlayer {
  name: string;
  /** 1, 2 or 3; equal places are allowed */
  place: number;
  /** colour of the robot's joints */
  color: string;
  /** the player's android; without one, the plain robot */
  avatar?: string;
}

export interface ShowOptions {
  gameId: string;
  /** best first, at most three */
  players: PodiumPlayer[];
  /** whose cup the camera shows when several players win */
  focus?: number;
  words: { over: string; plate: [string, string] };
  /** start at the last picture */
  still?: boolean;
  onBeat(beat: Beat): void;
}

export type Beat = { k: 'intro' } | { k: 'medal'; i: number } | { k: 'cup' } | { k: 'raise' } | { k: 'results' };

const CUP = 1.18; // the cup is a little larger than life
const RIBBONS: Record<number, [string, string]> = { 1: ['#0f6b4a', '#f2d98a'], 2: ['#1c4fa0', '#ffffff'], 3: ['#9c2230', '#ffffff'] };

interface Shot {
  t: number;
  at: [number, number, number];
  /** what must fit in the picture, metres */
  w: number;
  h: number;
  yaw: number;
  pitch: number;
}

interface Figure {
  p: PodiumPlayer;
  bot: Body;
  x: number;
  top: number;
  medal?: THREE.Group;
  cup?: Trophy;
  /** when the spotlight reaches them */
  t: number;
}

const V = () => new THREE.Vector3();

/** Palm directions, in the figure's own space: it looks towards +z, its left hand is on the +x side. */
const FRONT = new THREE.Vector3(0, 0, 1), TO_LEFT = new THREE.Vector3(1, 0, 0), TO_RIGHT = new THREE.Vector3(-1, 0, 0);

/** Reads the bodies ahead of time. */
export const warmUp = () => loadStock();

export class Show {
  /** seconds until the results come in */
  readonly length: number;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  private figs: Figure[] = [];
  private beams: Beam[] = [];
  private lamps: THREE.SpotLight[] = [];
  private amb: THREE.HemisphereLight;
  private rays = buildRays();
  private wreath = buildWreath();
  private confetti: Confetti;
  private streamers: Streamers;
  private sparks = new Sparks(520);
  private burin: THREE.Group;
  private burinLight = new THREE.PointLight(0xffb347, 0, 1.6, 2);
  private shots: Shot[] = [];
  private beats: { t: number; b: Beat }[] = [];
  private T: { cup: number; write: number; written: number; take: number; raise: number };
  private t = 0;
  private last = 0;
  private raf = 0;
  private stopped = false;
  private frames = 0;
  private crawl = false;
  private looks: Look[];
  /** which look is used now */
  look = 0;
  /** the show has started: everything is built, compiled and on the graphics chip */
  ready = false;
  private pace: Pace;
  /** seconds from one picture to the next, lately */
  private usual = 0.016;
  private extra = 0;
  private rest = false;
  private since = 0;
  private ro: ResizeObserver;
  private pad = { right: 0, bottom: 0 };
  private fired = new Set<string>();
  private tmp = V();
  private tmp2 = V();

  static async create(host: HTMLElement, o: ShowOptions) {
    const [people] = await Promise.all([
      Promise.all(o.players.map((p) => loadPerson(p.avatar))),
      document.fonts?.load(`700 60px Cinzel`, o.players.map((p) => p.name).join('') + 'A').catch(() => null),
    ]);
    const s = new Show(host, o, people);
    void s.begin();
    return s;
  }

  private constructor(private host: HTMLElement, private o: ShowOptions, people: Awaited<ReturnType<typeof loadPerson>>[]) {
    const small = Math.min(innerWidth, innerHeight) < 600;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.looks = looks(sharp(2));
    this.pace = new Pace(this.looks.length - 1);
    this.renderer.setPixelRatio(this.looks[0]!.dots);
    this.renderer.domElement.style.visibility = 'hidden';
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    host.appendChild(this.renderer.domElement);
    const s = this.scene;
    s.background = new THREE.Color(0x070605);
    s.fog = new THREE.Fog(0x070605, 13, 24);
    const pm = new THREE.PMREMGenerator(this.renderer);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();

    s.add(buildCurtain(), buildFloor());
    this.wreath.position.set(0, 2.35, -2.35);
    this.rays.position.set(0, 2.3, -2.5);
    s.add(this.wreath, this.rays);
    this.amb = new THREE.HemisphereLight(0xfff1dc, 0x1a140c, 0.1);
    s.add(this.amb);

    // who stands where: winner in the middle, second on the left, third on the right
    const n = o.players.length;
    const xs = [0, -STEP_X, STEP_X];
    let t = 1.7;
    const order = o.players.map((p, i) => ({ p, i })).reverse();
    const starts = new Map<number, number>();
    for (const { p, i } of order) {
      if (p.place === 1) continue;
      starts.set(i, t);
      t += 2.7;
    }
    this.T = { cup: t, write: t + 1.25, written: 0, take: 0, raise: 0 };
    const longest = Math.max(...o.players.filter((p) => p.place === 1).map((p) => p.name.length));
    this.T.written = this.T.write + clamp(0.9 + longest * 0.13, 1.6, 2.9);
    this.T.take = this.T.written + 0.75;
    this.T.raise = this.T.take + 1.35;
    this.length = this.T.raise + 3.4;

    o.players.forEach((p, i) => {
      const x = xs[i]!, top = STEP_H[p.place]!;
      const step = buildStep(p.place);
      step.position.x = x;
      s.add(step);
      const bot = new Body(people[i]!, i * 1.37);
      bot.watch = this.camera.position;
      bot.dim(0.72); // the stage lamps are strong
      bot.root.position.set(x, top, 0);
      bot.root.rotation.y = i === 1 ? 0.12 : i === 2 ? -0.12 : 0;
      s.add(bot.root);
      const f: Figure = { p, bot, x, top, t: starts.get(i) ?? this.T.cup };
      if (p.place === 1) {
        f.cup = buildTrophy(o.gameId, { name: p.name, over: o.words.over, plate: o.words.plate });
        f.cup.group.scale.setScalar(CUP);
        f.cup.group.visible = false;
        s.add(f.cup.group);
      } else {
        f.medal = buildMedal(p.place === 2 ? 'silver' : 'bronze', p.place, RIBBONS[p.place]!);
        f.medal.visible = false;
        s.add(f.medal);
      }
      this.figs.push(f);
    });

    // metal needs something bright to mirror: give it a stronger room than the rest of the stage
    s.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.isMeshStandardMaterial && m.metalness > 0.7) {
        m.envMap = s.environment;
        m.envMapIntensity = 0.78;
      }
    });

    // lamps: one key light per player, one shadow-casting light over the podium
    const key = new THREE.SpotLight(0xffe7c4, 0, 0, 0.5, 0.6, 0);
    key.position.set(1.6, 6.2, 5.6);
    key.target.position.set(0, 1.2, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    key.shadow.camera.near = 3;
    key.shadow.camera.far = 14;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    s.add(key, key.target);
    this.lamps.push(key);
    for (const f of this.figs) {
      const l = new THREE.SpotLight(0xfff0d8, 0, 0, 0.16, 0.7, 0);
      l.position.set(f.x * 1.5, 6, 3.4);
      l.target.position.set(f.x, f.top + 0.9, 0);
      s.add(l, l.target);
      this.lamps.push(l);
    }
    const rim = new THREE.DirectionalLight(0x9fc4ff, 0.8);
    rim.position.set(-3, 4, -2.6);
    s.add(rim);

    const lampX = [-2.9, -1.75, -0.6, 0.6, 1.75, 2.9];
    lampX.forEach((x, i) => this.beams.push(new Beam(new THREE.Vector3(x, 5.5, -1.5), ['#ffd98a', '#8fd8ff', '#fff1cf', '#fff1cf', '#8fd8ff', '#ffd98a'][i]!)));
    s.add(...this.beams.map((b) => b.mesh));

    this.confetti = new Confetti(small ? 420 : 620);
    this.streamers = new Streamers(small ? 16 : 26);
    s.add(this.confetti.mesh, this.streamers.group, this.sparks.points);
    this.burin = burin();
    this.burin.visible = false;
    s.add(this.burin, this.burinLight);

    // the camera plan
    const W = n === 1 ? 2.2 : 3.55;
    const mid = 1.42;
    const wide = (tt: number, w = W, yaw = 0, pitch = 0.06, y = mid): Shot => ({ t: tt, at: [n === 2 ? -STEP_X / 2 : 0, y, 0], w, h: 3.45, yaw, pitch });
    this.shots.push(wide(0, W * 1.45, -0.42, 0.2, 1.7), wide(1.5, W, -0.12));
    for (const { i } of order) {
      const f = this.figs[i]!;
      if (f.p.place === 1) continue;
      this.shots.push({ t: f.t + 0.7, at: [f.x * 0.94, f.top + 1.22, 0], w: 1.25, h: 1.65, yaw: f.x > 0 ? 0.2 : -0.2, pitch: 0.02 }, { t: f.t + 2.3, at: [f.x * 0.94, f.top + 1.22, 0], w: 1.2, h: 1.6, yaw: f.x > 0 ? 0.08 : -0.08, pitch: 0.02 });
      this.beats.push({ t: f.t + 0.35, b: { k: 'medal', i } });
    }
    const w0 = this.figs[clamp(o.focus ?? 0, 0, n - 1)]!;
    const win = w0.cup ? w0 : this.figs[0]!;
    const cy = win.top + this.floatY() + 0.44 * CUP;
    const T = this.T;
    this.shots.push(
      { t: T.cup + 1.0, at: [win.x, cy + 0.04, 0.55], w: 0.86, h: 1.35, yaw: -0.24, pitch: 0.05 },
      { t: T.write + 0.1, at: [win.x, cy, 0.55], w: 0.64, h: 1.14, yaw: -0.14, pitch: 0.04 },
      { t: T.written + 0.35, at: [win.x, cy, 0.55], w: 0.62, h: 1.12, yaw: 0.16, pitch: 0.04 },
      { t: T.take + 0.9, at: [win.x, win.top + 1.15, 0], w: 1.7, h: 2.5, yaw: 0.1, pitch: -0.02 },
      { t: T.raise + 0.9, at: [win.x * 0.4, win.top + 1.3, 0], w: n === 1 ? 2.2 : 2.9, h: 3.7, yaw: 0, pitch: -0.07 },
      { t: T.raise + 3.2, at: [n === 2 ? -STEP_X / 2 : 0, 1.93, 0], w: W, h: 4.15, yaw: -0.05, pitch: 0.03 },
    );
    this.beats.push({ t: 0.25, b: { k: 'intro' } }, { t: T.cup + 0.1, b: { k: 'cup' } }, { t: T.raise + 0.25, b: { k: 'raise' } }, { t: this.length, b: { k: 'results' } });
    this.beats.sort((a, b) => a.t - b.t);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    if (o.still) this.skip();
  }

  /**
   * The rehearsal, behind the dark: the fullest picture of the show (cup up, confetti, lights) is drawn before the show starts. Otherwise the
   * graphics chip gets the shaders and shapes it has never seen exactly when the cup goes up, and the picture stops there (Martin's TV,
   * 2026-12-30). It also tells how strong the chip is.
   */
  private async begin() {
    try {
      await this.rehearse();
    } catch (e) {
      console.warn('rehearsal', e);
    }
    if (this.stopped) return;
    this.ready = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private async rehearse() {
    const { renderer, scene, camera } = this, end = this.T.raise + 3.2;
    this.light(end, 1);
    for (const f of this.figs) this.act(f, end, 0, 1);
    this.rays.visible = true;
    (this.rays.material as THREE.ShaderMaterial).uniforms.k!.value = 1;
    this.shoot(end, 0);
    const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) hidden.push(o);
      if (o.frustumCulled) culled.push(o);
      o.visible = true;
      o.frustumCulled = false;
    });
    try {
      // where the browser can, shaders are compiled beside the page, which stays awake
      await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 3000))]);
      if (this.stopped) return;
      const gl = renderer.getContext(), dot = new Uint8Array(4), from = performance.now();
      const draw = () => {
        const a = performance.now();
        renderer.render(scene, camera);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); // waits until it is really drawn
        return performance.now() - a;
      };
      draw();
      let ms = draw();
      if (ms > 400) {
        this.slow();
        draw(); // without shadows the shaders are others
      } else {
        ms = Math.min(ms, draw(), draw());
        while (ms > FAST && this.look < this.looks.length - 1 && performance.now() - from < 1200) {
          this.dress(this.look + 1, true);
          draw();
          ms = Math.min(draw(), draw());
        }
        // even the lightest look is slow: smooth matters more than shadows
        if (ms > 60) {
          this.slow();
          draw();
        }
      }
    } finally {
      for (const o of hidden) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
    }
  }

  /** Changes how the picture is drawn. The varnish is another shader: only the rehearsal has time for that. */
  private dress(i: number, all = false) {
    this.look = i;
    const { dots, shade, varnish } = this.looks[i]!;
    if (all && !varnish)
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
        if (m?.isMeshPhysicalMaterial && m.clearcoat) m.clearcoat = 0;
      });
    this.renderer.shadowMap.autoUpdate = shade === 1;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.renderer.getPixelRatio() === dots) return;
    this.renderer.setPixelRatio(dots);
    this.resize();
  }

  /** No graphics chip: the least there is. */
  private slow() {
    this.crawl = true;
    this.renderer.shadowMap.enabled = false;
    this.lamps[0]!.castShadow = false;
    this.renderer.setPixelRatio(0.6);
    this.resize();
  }


  get time() {
    return this.t;
  }

  /** Jumps to the last picture: everyone has their prize and the cup is up. */
  skip() {
    if (this.t >= this.length) return;
    this.t = this.length;
  }

  /** Part of the picture covered by the results panel (0..1 of the width / height). */
  cover(right: number, bottom: number) {
    if (this.crawl) (this.cam.r = right), (this.cam.b = bottom);
    this.wake();
    this.pad = { right, bottom };
  }

  private wake() {
    this.rest = false;
    this.extra = 0;
  }

  private floatY() {
    return 0.86;
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.wake();
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    (this.sparks.points.material as THREE.ShaderMaterial).uniforms.px!.value = (h * this.renderer.getPixelRatio()) / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
  }

  private frame = (now: number) => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.frame);
    if (this.rest) return;
    const ms = Math.max(0, now - this.last);
    // one late picture must not make everybody jump: the show then goes on from where it was
    const dt = Math.min(0.25, ms / 1000, Math.max(0.05, this.usual * 3));
    this.usual += (Math.min(0.25, ms / 1000) - this.usual) * 0.2;
    this.last = now;
    // without a graphics chip, the last picture stands still so that the buttons keep answering
    if (++this.frames === 4) this.since = now;
    if (this.frames === 5 || this.frames === 10 || this.frames === 45) {
      const mean = (now - this.since) / (this.frames - 4);
      if (!this.crawl && mean > (this.frames === 5 ? 400 : 110)) this.slow();
    }
    if (!this.crawl && this.frames > 5) {
      const look = this.pace.next(ms, this.look);
      if (look !== this.look) this.dress(look);
    }
    const { shade } = this.looks[this.look]!;
    if (shade > 1 && this.frames % shade === 0) this.renderer.shadowMap.needsUpdate = true;
    this.t += dt;
    this.step(Math.min(dt, 0.05));
    this.renderer.render(this.scene, this.camera);
    if (this.frames === 1) this.renderer.domElement.style.visibility = '';
    if (this.crawl && this.t > this.length && ++this.extra > 6) this.rest = true;
  };

  /** Runs once when the clock passes `t`. */
  private once(key: string, t: number, f: () => void) {
    if (this.t < t || this.fired.has(key)) return;
    this.fired.add(key);
    f();
  }

  private step(dt: number) {
    const { t, T } = this;
    let beat: Beat | null = null;
    this.beats = this.beats.filter((x) => (x.t <= t ? ((beat = x.b), false) : true));
    if (beat) this.o.onBeat(beat);

    const party = smooth(span(t, T.raise, T.raise + 0.7));
    this.light(t, party);
    for (const f of this.figs) this.act(f, t, dt, party);

    this.once('shot1', T.raise + 0.35, () => {
      this.confetti.shoot(-1, Math.round(this.confetti.n * 0.3));
      this.confetti.shoot(1, Math.round(this.confetti.n * 0.3));
      this.streamers.on = true;
    });
    this.once('rain', T.raise + 1.2, () => this.confetti.rain(true));
    this.confetti.update(dt, t);
    this.streamers.update(dt, t);
    this.effects(t, dt, party);
    this.sparks.update(dt);

    (this.rays.material as THREE.ShaderMaterial).uniforms.t!.value = t;
    (this.rays.material as THREE.ShaderMaterial).uniforms.k!.value = party;
    this.rays.visible = party > 0.002;
    (this.wreath.userData.star as THREE.Object3D).rotation.y = Math.sin(t * 0.9) * 0.6;
    this.shoot(t, dt);
  }

  private light(t: number, party: number) {
    const { T } = this;
    const up = smooth(span(t, 0.1, 1.4));
    // the room dims while a prize is given, and opens up at the end
    let focus = 0;
    for (const f of this.figs) if (!f.cup) focus = Math.max(focus, smooth(span(t, f.t - 0.2, f.t + 0.4)) * (1 - smooth(span(t, f.t + 2.5, f.t + 2.9))));
    focus = Math.max(focus, smooth(span(t, T.cup - 0.1, T.cup + 0.6)) * (1 - party));
    this.lamps[0]!.intensity = up * mix(1.9, 0.75, focus) + party * 0.7;
    this.amb.intensity = 0.06 + up * mix(0.3, 0.12, focus) + party * 0.2;
    this.scene.environmentIntensity = 0.05 + up * mix(0.42, 0.3, focus) + party * 0.12;
    this.figs.forEach((f, i) => {
      const end = f.cup ? 1e9 : f.t + 2.8;
      const on = smooth(span(t, f.t - 0.1, f.t + 0.35)) * (1 - 0.75 * smooth(span(t, end - 0.4, end)));
      this.lamps[i + 1]!.intensity = on * (f.cup ? 1.7 : 2);
    });
    this.beams.forEach((b, i) => {
      const s = i < 3 ? -1 : 1;
      const sweep = Math.sin(t * 1.15 + i * 1.3);
      let x = b.mesh.position.x * 0.5 + sweep * 1.3, y = 0.2, z = 0.6 + Math.cos(t * 0.8 + i) * 0.7;
      let k = up * 0.75;
      if (focus > 0) {
        const f = this.figs.find((q) => !q.cup && t >= q.t - 0.2 && t < q.t + 2.8) ?? this.figs[0]!;
        const lead = i === 2 || i === 3;
        x = mix(x, f.x + s * 0.12, focus);
        y = mix(y, f.top, focus);
        z = mix(z, 0, focus);
        k = mix(k, lead ? 0.75 : 0.12, focus);
      }
      if (party) {
        x = mix(x, b.mesh.position.x * 0.9 + Math.sin(t * 1.9 + i * 2.1) * 1.8, party);
        y = mix(y, 0, party);
        k = mix(k, 0.95, party);
      }
      b.point(x, y, z, k);
    });
  }

  private act(f: Figure, t: number, dt: number, party: number) {
    const { bot } = f;
    const { Left: L, Right: R } = bot.arms;
    const { T } = this;
    L.w = R.w = L.grip = R.grip = 0;
    bot.palm.Left = bot.palm.Right = null;
    bot.look.x = bot.look.y = 0;
    let hop = 0;

    if (f.medal) {
      // bows the head as the medal comes down, then waves to the room
      const got = f.t + 1.35;
      const nod = smooth(span(t, f.t + 0.6, f.t + 1.1)) * (1 - smooth(span(t, got, got + 0.45)));
      bot.look.x = nod * 0.55;
      const wave = smooth(span(t, got + 0.2, got + 0.6)) * (1 - smooth(span(t, got + 1.5, got + 2)));
      const s = f.x > 0 ? -1 : 1; // the arm on the winner's side stays free of the neighbour
      const out = s > 0 ? R : L;
      const os = s > 0 ? -1 : 1;
      if (wave > 0) {
        out.w = wave;
        out.to.set(os * (0.42 + Math.sin(t * 9) * 0.09), 1.78, 0.16);
        out.elbow.set(os, -0.5, 0);
        out.fingers.set(os * (0.1 + Math.sin(t * 9) * 0.35), 1, 0.05);
        bot.palm[s > 0 ? 'Right' : 'Left'] = FRONT;
      }
      if (party > 0) {
        // applause for the winner
        const k = party, c = Math.abs(Math.sin(t * 7.5 + f.x));
        for (const [h, q] of [[L, 1], [R, -1]] as const) {
          h.w = Math.max(h.w * (1 - k), k);
          h.to.set(q * (0.035 + c * 0.13), 1.14 + q * 0.012, 0.4);
          h.elbow.set(q, -0.75, -0.1);
          h.fingers.set(q * -0.1, 0.85, 0.5);
          bot.palm[q > 0 ? 'Left' : 'Right'] = q > 0 ? TO_RIGHT : TO_LEFT;
        }
        bot.look.y = party * (f.x > 0 ? -0.5 : 0.5);
        hop = party * Math.max(0, Math.sin(t * 4.2 + f.x)) * 0.02;
      }
    }

    if (f.cup) {
      const c = f.cup, g = c.group;
      const come = outCubic(span(t, T.cup, T.cup + 1.15));
      const take = smooth(span(t, T.take, T.take + 0.9));
      const lift = outBack(span(t, T.raise, T.raise + 0.75), 1.2);
      g.visible = t >= T.cup;
      hop = Math.max(0, Math.sin(span(t, T.raise + 0.1, T.raise + 0.75) * Math.PI)) * 0.2 + (t > T.raise + 1.1 ? Math.max(0, Math.sin((t - T.raise - 1.1) * 5.2)) * 0.09 * (1 - span(t, T.raise + 3, T.raise + 4)) : 0);
      // it hangs in the light, comes to the hands, then goes up
      const fy = this.floatY();
      const x = Math.sin(t * 1.1) * 0.035 * lift;
      const y = mix(mix(fy + 1.9 * (1 - come), 0.82, take), 1.93, lift) + hop + Math.sin(t * 1.8) * 0.006 * come * (1 - take);
      const z = mix(mix(0.55, 0.36, take), -0.03, lift);
      this.tmp.set(x, y, z);
      g.position.set(f.x + this.tmp.x, f.top + this.tmp.y, this.tmp.z);
      g.rotation.set(mix(0, 0.1, lift), (1 - come) * 5.2 + Math.sin(t * 1.1) * 0.1 * lift, Math.sin(t * 2.3) * 0.045 * lift);
      if (c.spin) c.spin.rotation.y = t * 1.1;

      const k = span(t, T.write, T.written);
      const heat = t < T.write ? 0 : k < 1 ? 1 : 1 - span(t, T.written, T.written + 1.1);
      if ((f as any).k !== k || heat > 0 || (f as any).hot) {
        // the name is a picture painted again and again: a slow device does it every other time
        c.engrave(k, heat, !this.look || k === 0 || k === 1 || this.frames % 2 === 0);
        (f as any).k = k;
        (f as any).hot = heat > 0;
      }

      if (take > 0) {
        g.updateMatrixWorld(true);
        bot.root.position.y = f.top + hop;
        bot.root.updateMatrixWorld(true);
        const up = clamp(lift);
        for (const [h, grip, q] of [[L, c.grips.left, 1], [R, c.grips.right, -1]] as const) {
          h.w = take;
          h.grip = mix(take, 0.35, clamp(lift));
          // carried by the handles, then held up by its base
          this.tmp2.set(q * mix(Math.abs(grip.x), c.grips.under.x, up), mix(grip.y, c.grips.under.y, up), 0);
          h.to.copy(bot.root.worldToLocal(g.localToWorld(this.tmp2)));
          h.to.y -= mix(0.05, 0.085, up);
          h.to.x += q * mix(0.035, 0.012, up);
          // the palms face each other, with the cup between them
          bot.palm[q > 0 ? 'Left' : 'Right'] = q > 0 ? TO_RIGHT : TO_LEFT;
          h.elbow.set(q, mix(-0.8, -0.1, lift), mix(-0.2, 0, lift));
          h.fingers.set(q * mix(-0.35, 0.02, lift), mix(0.75, 1, lift), mix(0.55, 0.15, lift));
        }
      }
      const watch = smooth(span(t, T.cup + 0.3, T.cup + 1)) * (1 - take);
      bot.look.x = watch * 0.25 - lift * 0.22;
    }
    bot.root.position.y = f.top + hop;
    const proud = f.cup ? t > T.take : t > f.t + 1.35;
    bot.mood(proud ? 'grin' : 'smile');
    bot.update(dt);

    if (f.medal) {
      const m = f.medal;
      const come = span(t, f.t + 0.55, f.t + 1.35);
      m.visible = come > 0;
      if (m.visible) {
        bot.neck.getWorldPosition(this.tmp);
        const k = outCubic(come);
        m.position.set(this.tmp.x, this.tmp.y - 0.035 + (1 - k) * 0.95, this.tmp.z + 0.075 + Math.sin(k * Math.PI) * 0.16);
        const swing = t > f.t + 1.2 ? Math.exp(-(t - f.t - 1.2) * 1.8) : 0;
        m.rotation.set(Math.sin((t - f.t) * 9) * 0.12 * swing, bot.root.rotation.y + (1 - k) * 1.2, Math.sin((t - f.t) * 7) * 0.12 * swing);
      }
    }
  }

  private effects(t: number, dt: number, party: number) {
    const { T, sparks } = this;
    const rnd = Math.random;
    const many = (perSecond: number) => {
      const x = perSecond * dt;
      return Math.floor(x) + (rnd() < x % 1 ? 1 : 0);
    };
    // gold dust in the light
    for (let i = many(9); i > 0; i--) sparks.emit((rnd() - 0.5) * 4, 0.4 + rnd() * 3, (rnd() - 0.3) * 2, (rnd() - 0.5) * 0.1, 0.05 + rnd() * 0.1, 0, 0.012 + rnd() * 0.016, 2.4, '#c9983c', 0);
    // camera flashes from the dark
    if (t > 1) for (let i = many(1.2 + party * 9); i > 0; i--) sparks.emit((rnd() < 0.5 ? -1 : 1) * (1.7 + rnd() * 3.4), 0.3 + rnd() * 3.6, -2 - rnd() * 0.5, 0, 0, 0, 0.35 + rnd() * 0.35, 0.16, '#dfeaff', 0);
    // a burst when a medal lands
    for (const f of this.figs)
      if (f.medal)
        this.once('medal' + f.x, f.t + 1.3, () => {
          if (t > f.t + 2) return;
          f.medal!.getWorldPosition(this.tmp);
          for (let i = 0; i < 46; i++) {
            const a = rnd() * 6.3, v = 0.5 + rnd() * 1.3;
            sparks.emit(this.tmp.x, this.tmp.y - 0.36, this.tmp.z + 0.08, Math.cos(a) * v, Math.sin(a) * v + 0.4, rnd() * 0.6, 0.02 + rnd() * 0.03, 0.5 + rnd() * 0.5, f.p.place === 2 ? '#cfe0ff' : '#ff9a55', 2);
          }
        });
    // engraving: the tool, its light and its sparks
    const writing = t >= T.write - 0.35 && t < T.written + 0.3;
    this.burin.visible = writing;
    this.burinLight.intensity = 0;
    if (writing) {
      const f = this.figs.find((q) => q.cup)!;
      const main = this.figs[clamp(this.o.focus ?? 0, 0, this.figs.length - 1)]!;
      const w = main.cup ? main : f;
      const p = w.cup!.group.localToWorld(w.cup!.tip(this.tmp));
      const away = Math.max(1 - span(t, T.write - 0.35, T.write), span(t, T.written, T.written + 0.3));
      this.burin.position.copy(p).add(this.tmp2.set(away * 0.35, away * 0.3, away * 0.25 + 0.002));
      if (t >= T.write && t < T.written) {
        this.burinLight.position.copy(p).add(this.tmp2.set(0, 0, 0.1));
        this.burinLight.intensity = 0.5 + rnd() * 0.5;
        sparks.emit(p.x, p.y, p.z + 0.006, 0, 0, 0, 0.09, 0.07, '#ffd890', 0);
        for (let i = many(150); i > 0; i--) {
          const a = -0.4 + rnd() * 2.6, v = 0.25 + rnd() * 0.85;
          sparks.emit(p.x, p.y, p.z + 0.006, Math.cos(a) * v, Math.sin(a) * v, 0.1 + rnd() * 0.5, 0.005 + rnd() * 0.009, 0.25 + rnd() * 0.4, rnd() < 0.5 ? '#ffb648' : '#ff8a2a', 3.2);
        }
      }
    }
    // fountains of gold on both sides
    const jet = party * (1 - 0.55 * span(t, T.raise + 3, T.raise + 5));
    if (jet > 0.05)
      for (const s of [-1, 1])
        for (let i = many(85 * jet); i > 0; i--) sparks.emit(s * 2.05, 0.05, 0.35, (rnd() - 0.5) * 0.9, 3.9 + rnd() * 1.7, (rnd() - 0.5) * 0.8, 0.028 + rnd() * 0.03, 0.8 + rnd() * 0.5, rnd() < 0.7 ? '#ffbf4d' : '#fff0c0', 4.6);
  }

  private cam = { at: V(), w: 3, h: 3, yaw: 0, pitch: 0, r: 0, b: 0 };
  private shoot(t: number, dt: number) {
    const S = this.shots;
    let i = 0;
    while (i < S.length - 1 && S[i + 1]!.t <= t) i++;
    const a = S[i]!, b = S[Math.min(i + 1, S.length - 1)]!;
    const k = smooth(span(t, a.t, b.t));
    const c = this.cam;
    c.at.fromArray(a.at).lerp(this.tmp.fromArray(b.at), k);
    // zooming evenly means mixing sizes on a log scale
    c.w = Math.exp(mix(Math.log(a.w), Math.log(b.w), k));
    c.h = Math.exp(mix(Math.log(a.h), Math.log(b.h), k));
    c.yaw = mix(a.yaw, b.yaw, k);
    c.pitch = mix(a.pitch, b.pitch, k);
    const after = Math.max(0, t - S[S.length - 1]!.t);
    c.yaw += Math.sin(after * 0.22) * 0.13;
    const e = 1 - Math.exp(-dt * 3.5);
    c.r += (this.pad.right - c.r) * (this.o.still ? 1 : e);
    c.b += (this.pad.bottom - c.b) * (this.o.still ? 1 : e);
    const cam = this.camera;
    const W = this.host.clientWidth || 1, H = this.host.clientHeight || 1;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const fw = 1 - c.r, fh = 1 - c.b; // the free part of the picture
    const dist = Math.max(c.h / (2 * tan * fh), c.w / (2 * tan * (W / H) * fw));
    cam.position.set(c.at.x + Math.sin(c.yaw) * Math.cos(c.pitch) * dist, Math.max(0.25, c.at.y + Math.sin(c.pitch) * dist), c.at.z + Math.cos(c.yaw) * Math.cos(c.pitch) * dist);
    cam.lookAt(c.at);
    // slides the picture into the free part
    if (c.r > 0.001 || c.b > 0.001) cam.setViewOffset(W, H, (c.r * W) / 2, (c.b * H) / 2, W, H);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    (this.scene.fog as THREE.Fog).near = dist + 4;
    (this.scene.fog as THREE.Fog).far = dist + 14;
  }

  dispose() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    for (const f of this.figs) f.bot.dispose();
    disposeTree(this.scene);
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** The engraver's tool: a steel point in a gold and black handle. */
function burin() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xdfe5ee, metalness: 1, roughness: 0.15 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf0b93c, metalness: 1, roughness: 0.25 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x14110d, roughness: 0.25, clearcoat: 1 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number) => {
    const o = new THREE.Mesh(geo, m);
    o.position.y = y;
    g.add(o);
  };
  add(new THREE.ConeGeometry(0.005, 0.045, 16).rotateX(Math.PI), steel, 0.0225);
  add(new THREE.CylinderGeometry(0.009, 0.005, 0.02, 20), gold, 0.055);
  add(new THREE.CylinderGeometry(0.0105, 0.009, 0.15, 20), black, 0.14);
  add(new THREE.CylinderGeometry(0.0112, 0.0112, 0.008, 20), gold, 0.217);
  add(new THREE.SphereGeometry(0.0108, 16, 12), gold, 0.224);
  g.rotation.set(0.75, 0, -0.65, 'ZXY');
  return g;
}
