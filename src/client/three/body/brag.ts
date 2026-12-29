/**
 * The brag: someone walks in over the table, says it is the best, kisses two fingers and throws the kiss in the air,
 * dances, and runs back where it came from. Drawn on a see-through canvas: the game stays visible and playable.
 */
import { sharp } from '../../light';
import * as THREE from 'three';
import { clamp, mix, outBack, outCubic, seeded, smooth, span } from '../podium/kit';
import type { AvatarDef } from '../../../shared/avatars';
import { CYCLE, Figure, loadPerson, STRIDE } from './figure';
import { BEAT, BEATS, dance, type DanceName } from './dance';
import { litScene, tuned } from './scene';

export { loadPerson };
export type BragBeat = 'walk' | 'say' | 'kiss' | 'party' | 'run' | 'gone';
export interface BragOptions {
  /** who */
  avatar: string;
  dance: DanceName;
  /** how long it dances, and starting with the dance (the preview page) */
  beats?: number;
  danceNow?: boolean;
  /** the side it comes from: -1 left, 1 right */
  from: -1 | 1;
  onBeat(b: BragBeat): void;
  /** the device draws too slowly for a show worth watching: it stops by itself */
  onSlow?(): void;
  /** where the top of the head is, in pixels of the host, every frame */
  onHead?(x: number, y: number): void;
}

const WALK = STRIDE.walk / CYCLE.walk, RUN = STRIDE.run / CYCLE.run;
const TALL = 2.95; // metres of picture height: hats, raised arms and jumps fit in
const COLORS = ['#ffd75e', '#ff5f8f', '#5ad1ff', '#7dff9b', '#c79bff', '#ffffff'];

interface Bit { s: THREE.Sprite; v: THREE.Vector3; born: number; life: number; spin: number; size: number; heart: boolean }

function pic(draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const heart = () => pic((g) => {
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(32, 56);
  g.bezierCurveTo(-8, 30, 8, 4, 32, 20);
  g.bezierCurveTo(56, 4, 72, 30, 32, 56);
  g.fill();
});
const star = () => pic((g) => {
  g.fillStyle = '#fff';
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? 9 : 30; g.lineTo(32 + Math.sin(a) * r, 32 - Math.cos(a) * r); }
  g.fill();
});


export class Brag {
  private r: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private key: THREE.DirectionalLight;
  private cam = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
  private who: Figure;
  private T: { say: number; kiss: number; fling: number; party: number; run: number; end: number };
  private t = 0;
  private last = 0;
  private raf = 0;
  private dead = false;
  private beat: BragBeat | '' = '';
  private x0 = -2;
  private x1 = 0;
  private bits: Bit[] = [];
  private tex = [heart(), star()];
  private rnd = seeded(3);
  private flung = false;
  private bursts = 0;
  private frames = 0;
  private slow = 0;
  private crawl = 0;
  private ro: ResizeObserver;
  private tmp = new THREE.Vector3();
  private readonly turn: number;
  private readonly def: AvatarDef;

  static async create(host: HTMLElement, o: BragOptions) {
    const b = new Brag(host, o, await loadPerson(o.avatar));
    await b.r.compileAsync(b.scene, b.cam).catch(() => {});
    b.go();
    return b;
  }

  private constructor(private host: HTMLElement, private o: BragOptions, person: Awaited<ReturnType<typeof loadPerson>>) {
    this.def = person.def;
    this.r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }));
    this.r.setPixelRatio(sharp(2));
    // the graphics chip gave up: the painted portrait goes on with the show
    this.r.domElement.addEventListener('webglcontextlost', () => {
      if (this.dead) return;
      this.dispose();
      this.o.onSlow?.();
    });
    this.r.setClearColor(0, 0);
    host.appendChild(this.r.domElement);
    const { scene, key } = litScene(this.r);
    this.scene = scene;
    this.key = key;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 6), new THREE.ShadowMaterial({ opacity: 0.42 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    this.who = new Figure(person);
    this.who.watch = this.cam.position;
    this.who.root.position.x = -50;
    scene.add(this.who.root);
    this.turn = o.from;
    this.T = { say: 0, kiss: 0, fling: 0, party: 0, run: 0, end: 0 };
    this.resize();
    const say = (Math.abs(this.x1 - this.x0) / WALK) + 0.1;
    const run = say + 3.95 + (o.beats ?? BEATS) * BEAT;
    this.T = { say, kiss: say + 1.75, fling: say + 2.75, party: say + 3.95, run, end: run + 0.2 + Math.abs(this.x1 - this.x0) / RUN + 0.12 };
    if (o.danceNow) this.t = this.T.party;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.who.update(0);
  }

  private go() {
    this.last = performance.now();
    if (!this.dead) this.raf = requestAnimationFrame(this.frame);
  }

  get length() { return this.T.end; }
  get beats() { return this.T; }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.r.setSize(w, h);
    this.cam.aspect = w / h;
    const dist = TALL / 2 / Math.tan((this.cam.fov * Math.PI) / 360);
    const half = (TALL / 2) * this.cam.aspect;
    this.cam.position.set(0, 1.45, dist);
    this.cam.lookAt(0, 1.33, 0);
    this.cam.updateProjectionMatrix();
    // it stops near its side on a wide screen, in the middle of a phone
    this.x0 = this.o.from * (half + 0.75);
    this.x1 = this.o.from * Math.max(0, half - 1.75);
  }

  private frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const was = this.last, dt = clamp((now - was) / 1000, 0, 0.12);
    this.last = now;
    if (++this.frames > 5 && this.frames < 60) {
      this.slow += dt > 0.034 ? 1 : 0;
      if (this.slow === 14) this.r.setPixelRatio(1);
    }
    // well under ten pictures a second, even with the simpler drawing: the portrait does it better
    this.crawl = now - was > 170 ? this.crawl + 1 : 0;
    if (this.crawl > 7 && this.o.onSlow) {
      this.dispose();
      return this.o.onSlow();
    }
    this.seek(this.t + dt, dt);
  };

  /** Shows the moment `t`. */
  seek(t: number, dt: number) {
    this.t = t;
    const T = this.T;
    const b: BragBeat = t < T.say ? 'walk' : t < T.kiss ? 'say' : t < T.party ? 'kiss' : t < T.run ? 'party' : t < T.end ? 'run' : 'gone';
    if (b !== this.beat) this.o.onBeat((this.beat = b));
    if (b === 'gone') return this.dispose();
    this.act(dt);
    this.fly(dt);
    this.r.render(this.scene, this.cam);
    if (this.o.onHead) {
      this.who.spot('crown', this.tmp).project(this.cam);
      this.o.onHead(((this.tmp.x + 1) / 2) * this.host.clientWidth, ((1 - this.tmp.y) / 2) * this.host.clientHeight);
    }
  }

  private act(dt: number) {
    const { t, T, who, turn } = this, d = this.def, sw = 1;
    const root = who.root;
    const inK = 1 - smooth(span(t, T.say - 0.28, T.say + 0.12));
    const runK = smooth(span(t, T.run + 0.02, T.run + 0.24));
    const partyK = smooth(span(t, T.party, T.party + 0.3)) * (1 - smooth(span(t, T.run - 0.2, T.run)));
    // ---- where it is and where it looks
    const inside = this.x1;
    if (t < T.run) root.position.x = mix(this.x0, inside, clamp(t / T.say));
    else root.position.x = inside + turn * Math.max(0, t - T.run - 0.16) * RUN;
    const facing = -turn * 1.25; // walking in, seen three-quarters
    let yaw = facing * (1 - smooth(span(t, T.say - 0.25, T.say + 0.25)));
    yaw = mix(yaw, turn * 1.42, runK);
    root.position.y = 0;
    root.position.z = 0;
    who.gait(inK * (1 - runK), runK);

    // ---- swagger: the hips and shoulders answer each other
    const ph = (t / 0.9667) * Math.PI * 2;
    const S = who.sway;
    S.Hips.set(0, 0, Math.sin(ph) * 0.05 * sw * inK);
    S.Spine.set(-0.03 * inK, Math.sin(ph) * 0.07 * sw * inK, -Math.sin(ph) * 0.045 * sw * inK);
    S.Spine1.set(-0.03 * inK, 0, 0);
    S.Head.set(-0.05 * inK, (turn * 0.75) * inK * smooth(span(t, 0.25, 0.8)), 0);
    S.Neck.set(0, 0, 0);

    // ---- "I'm the best": thumb to the chest, chin up, the other hand on the hip
    const say = smooth(span(t, T.say, T.say + 0.35)) * (1 - smooth(span(t, T.kiss, T.kiss + 0.3)));
    const hip = smooth(span(t, T.say, T.say + 0.4)) * (1 - smooth(span(t, T.party - 0.05, T.party + 0.25)));
    const tap = Math.sin(span(t, T.say + 0.35, T.say + 1.25) * Math.PI * 4) * 0.5 + 0.5;
    S.Hips.z += -0.06 * hip * sw;
    S.Spine.z += 0.07 * hip * sw;
    S.Spine1.x -= 0.07 * say;
    S.Head.x -= 0.1 * say;
    S.Head.z += (0.1 * Math.sin(t * 5) * say + 0.1 * hip) * sw * 0.8;
    who.arm('Left', hip, [0.225, 0.92, 0.0], [-0.6, -0.5, 0.6], [1, 0.1, -0.35], [0, -0.4, 0]);
    who.palm.Left = null;
    who.fingers.Left = [0.12 * hip, 0.2 * hip, 0];

    // ---- the kiss: two fingers to the lips, then up in the air
    const up = smooth(span(t, T.kiss + 0.05, T.kiss + 0.5));
    const flingT = span(t, T.fling, T.fling + 0.34);
    const fling = outBack(flingT, 1.2);
    const kissing = up * (1 - smooth(span(t, T.party, T.party + 0.2)));
    who.fingers.Right = [mix(0.95 * say, 0, up) , Math.max(0.95 * say, kissing), mix(0, 1, kissing)];
    if (t < T.kiss + 0.05) {
      who.arm('Right', say, [-0.115, 1.2 + 0.012 * tap, 0.245 - 0.028 * tap], [0.8, 0.12, -0.35], [-1, -0.35, 0.1], [0, 0, -1]);
    } else {
      who.spot('mouth', this.tmp);
      root.worldToLocal(this.tmp);
      const m = this.tmp;
      // the wrist, so that the finger tips land on the lips
      const lip: [number, number, number] = [m.x - 0.08, m.y - 0.165, m.z + 0.05];
      const air: [number, number, number] = [-0.4, 1.86, 0.24];
      const from: [number, number, number] = [-0.115, 1.2, 0.23];
      const k = up, f = fling;
      const p = [0, 1, 2].map((i) => mix(mix(from[i]!, lip[i]!, k), air[i]!, f)) as [number, number, number];
      p[2] += Math.sin(flingT * Math.PI) * 0.2;
      const dir: [number, number, number] = [mix(mix(0.8, 0.34, k), -0.16, f), mix(mix(0.12, 0.93, k), 1, f), mix(mix(-0.35, -0.12, k), 0.05, f)];
      who.arm('Right', 1, p, dir, [-1, mix(-0.5, 0.1, f), mix(0.25, 0, f)], [mix(0.1, 0, f), 0, mix(-1, 1, f)]);
    }
    const lean = Math.sin(clamp((t - T.kiss - 0.4) / 0.55) * Math.PI) * 0.12;
    S.Head.x += lean;
    S.Head.y += 0.12 * kissing * (1 - fling);
    S.Spine1.x -= 0.09 * fling * kissing;
    S.Head.x -= 0.16 * fling * kissing;
    if (!this.flung && t > T.fling + 0.2) {
      this.flung = true;
      this.tip(this.tmp);
      this.burst(this.tmp, 26, true);
    }

    // ---- the party: one of the five dances
    who.plant = 0;
    if (partyK > 0) {
      const beat = (t - T.party) / BEAT;
      yaw += turn * dance(who, this.o.dance, beat, partyK);
      if (beat >= this.bursts * 4 && t < T.run - 0.4) {
        this.bursts++;
        this.burst(this.tmp.set(root.position.x, 1.95, -0.45), this.bursts === 1 ? 46 : 22, false);
      }
    }
    if (t >= T.run) {
      who.arm('Left', 0, [0.3, 1, 0], [0, -1, 0]);
      who.arm('Right', 0, [-0.3, 1, 0], [0, -1, 0]);
      who.palm.Right = null;
      who.fingers.Left = who.fingers.Right = [0.55 * runK, 0.6 * runK, 0.4 * runK];
    }
    root.rotation.y = yaw;
    this.key.target.position.set(root.position.x, 0.9, 0);
    this.key.position.set(root.position.x + 1.6, 3.4, 3.4);

    // ---- face
    const talking = t > T.say + 0.2 && t < T.say + 1.45;
    const talk = talking ? Math.abs(Math.sin((t - T.say) * 12.5)) * (0.55 + 0.45 * Math.sin((t - T.say) * 5)) : 0;
    who.mood(t < T.say ? 'smile' : talking ? 'talk' : t < T.kiss + 0.3 ? 'grin' : t < T.fling + 0.12 ? 'kiss' : t < T.party ? 'wink' : 'grin', talk);
    who.update(dt);
  }

  private tip(out: THREE.Vector3) {
    return this.who.bone('RightHandMiddle3').getWorldPosition(out);
  }

  private burst(at: THREE.Vector3, n: number, hearts: boolean) {
    for (let i = 0; i < n; i++) {
      const h = hearts ? i % 3 !== 2 : false;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex[h ? 0 : 1], color: h ? ['#ff3d6e', '#ff7aa6', '#ff2f5b'][i % 3] : COLORS[i % COLORS.length], transparent: true, depthWrite: false, toneMapped: false }));
      const a = this.rnd() * Math.PI * 2, v = hearts ? 0.5 + this.rnd() * 1.1 : 1 + this.rnd() * 1.6;
      s.position.copy(at);
      this.scene.add(s);
      this.bits.push({ s, heart: h, v: new THREE.Vector3(Math.cos(a) * v, Math.sin(a) * v * 0.7 + (hearts ? 0.7 : 0.9), (this.rnd() - 0.3) * 0.8), born: this.t, life: 1.1 + this.rnd() * 0.9, spin: (this.rnd() - 0.5) * 5, size: h ? 0.09 + this.rnd() * 0.11 : 0.06 + this.rnd() * 0.09 });
    }
  }

  private fly(dt: number) {
    this.bits = this.bits.filter((b) => {
      const k = (this.t - b.born) / b.life;
      if (k >= 1) {
        this.scene.remove(b.s);
        b.s.material.dispose();
        return false;
      }
      b.v.multiplyScalar(1 - 1.6 * dt);
      b.v.y += (b.heart ? 0.35 : -1.5) * dt;
      b.s.position.addScaledVector(b.v, dt);
      b.s.scale.setScalar(b.size * outCubic(clamp(k * 6)) * (b.heart ? 1 + 0.12 * Math.sin(this.t * 9 + b.spin) : 0.6 + 0.4 * Math.abs(Math.sin(this.t * 7 + b.spin * 3))));
      b.s.material.rotation = b.heart ? Math.sin(this.t * 3 + b.spin) * 0.25 : b.spin * this.t;
      b.s.material.opacity = 1 - smooth(clamp((k - 0.6) / 0.4));
      return true;
    });
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.who.dispose();
    for (const b of this.bits) b.s.material.dispose();
    for (const t of this.tex) t.dispose();
    this.scene.environment?.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
    this.r.domElement.remove();
  }
}
