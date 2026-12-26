/**
 * A player goes out: their robot appears on the table, the winning dice smash its shield, it holds its
 * head in disbelief, then trudges off under a small rain cloud, kicking a die on the way.
 * The picture is see-through: the game stays visible behind it.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvas, disposeTree, enamel, metal, mix, outBack, outCubic, smooth, span, texture } from '../podium/kit';
import { loadRobot, Robot } from '../podium/robot';
import { Android } from '../avatars/android';
import type { Human } from '../humans/human';
import { humanFor, warmHumans } from '../humans/load';
import { avatarDef } from '../../../shared/avatars';
import { Beam, Sparks } from '../podium/stage';

export const warmUp = () => Promise.all([loadRobot(), warmHumans()]);
export interface ExitOptions {
  /** the player's colour, for the joints and the shield */
  color: string;
  /** the player's android; without one, the plain robot */
  avatar?: string;
  /** what the dice that hit show; 0 = they lost their last points by themselves */
  face: number;
  onDone(): void;
}

/** Who walks off: the only place where the character is made. It must be 1.8 m tall, facing +z. */
export const buildFigure = (gltf: Awaited<ReturnType<typeof loadRobot>>, color: string, avatar?: string, human?: Human): Robot => {
  const def = avatarDef(avatar);
  return def ? new Android(gltf, def, human) : new Robot(gltf, color, Math.random() * 3);
};

const HIT = 0.95, GRIEF = 1.45, SLUMP = 3.05, TURN = 3.4, WALK = 3.85, END = 6.4;
const LEG = 0.88;
const V = () => new THREE.Vector3();

/** Light added on top of a see-through picture must leave its transparency alone. */
function glow(m: THREE.Material) {
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
}

const PIPS: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
/** Every side shows the same number: whichever way it turns, it is the one that hit. */
function die(size: number, face: number, red: boolean) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = red ? '#c5281c' : '#f7f0de';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = red ? '#ffe9b0' : '#2a2016';
  for (const [x, y] of PIPS[face]!) {
    g.beginPath();
    g.arc(64 + x * 32, 64 + y * 32, 12, 0, 7);
    g.fill();
  }
  const m = new THREE.Mesh(new RoundedBoxGeometry(size, size, size, 3, size * 0.13), enamel(0xffffff, { map: texture(c) }));
  m.castShadow = true;
  return m;
}

function shieldShape(s: number) {
  const q = new THREE.Shape();
  q.moveTo(0, 0.5 * s);
  q.quadraticCurveTo(0.2 * s, 0.42 * s, 0.42 * s, 0.4 * s);
  q.lineTo(0.42 * s, 0.05 * s);
  q.quadraticCurveTo(0.38 * s, -0.34 * s, 0, -0.55 * s);
  q.quadraticCurveTo(-0.38 * s, -0.34 * s, -0.42 * s, 0.05 * s);
  q.lineTo(-0.42 * s, 0.4 * s);
  q.quadraticCurveTo(-0.2 * s, 0.42 * s, 0, 0.5 * s);
  return q;
}

export class Exit {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
  private bot: Robot;
  private shield = new THREE.Group();
  private shards: { m: THREE.Mesh; v: THREE.Vector3; s: THREE.Vector3 }[] = [];
  private dice: THREE.Mesh[] = [];
  private kicked = die(0.17, 1, false);
  private kickV = V();
  private cloud = new THREE.Group();
  private rain: THREE.InstancedMesh;
  private puffs: THREE.MeshStandardMaterial;
  private sparks = new Sparks(260);
  private beam = new Beam(new THREE.Vector3(0, 5.2, -0.6), '#ffe2a8', 0.75, 6);
  private spot: THREE.SpotLight;
  private bolt = new THREE.PointLight(0xbfd8ff, 0, 5, 1.5);
  private t = 0;
  private last = 0;
  private raf = 0;
  private half = 2;
  private step = 0;
  private x = 0;
  /** on a narrow screen it starts a little to the right, to have room to walk */
  private from = 0;
  private hit = false;
  private kick = false;
  private over = false;
  private ro: ResizeObserver;
  private o3 = new THREE.Object3D();
  private tmp = V();

  static async create(host: HTMLElement, o: ExitOptions) {
    const [gltf, human] = await Promise.all([loadRobot(), humanFor(o.avatar)]);
    return new Exit(host, o, gltf, human);
  }

  private constructor(private host: HTMLElement, private o: ExitOptions, gltf: Awaited<ReturnType<typeof loadRobot>>, human?: Human) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    this.renderer.setClearColor(0, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(this.renderer.domElement);
    const s = this.scene;
    const pm = new THREE.PMREMGenerator(this.renderer);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    s.environmentIntensity = 0.4;
    pm.dispose();

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), new THREE.ShadowMaterial({ opacity: 0.5 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);
    this.spot = new THREE.SpotLight(0xffe7c4, 2.4, 0, 0.42, 0.7, 0);
    this.spot.position.set(1.8, 5.6, 4.6);
    this.spot.castShadow = true;
    this.spot.shadow.mapSize.set(1024, 1024);
    this.spot.shadow.camera.near = 2;
    this.spot.shadow.camera.far = 12;
    this.spot.shadow.bias = -0.0005;
    this.spot.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.1);
    rim.position.set(-3, 4, -3);
    s.add(this.spot, this.spot.target, rim, new THREE.HemisphereLight(0xfff1dc, 0x1a140c, 0.35), this.bolt);
    glow(this.beam.mesh.material);
    glow(this.sparks.points.material as THREE.Material);
    s.add(this.beam.mesh, this.sparks.points);

    this.bot = buildFigure(gltf, o.color, o.avatar, human);
    s.add(this.bot.root);

    // the shield, whole, and the pieces it will break into
    const paint = enamel(o.color, { side: THREE.DoubleSide });
    const gold = metal('gold');
    const ext = (size: number, depth: number, m: THREE.Material) => {
      const q = new THREE.Mesh(new THREE.ExtrudeGeometry(shieldShape(size), { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 }), m);
      q.castShadow = true;
      return q;
    };
    const front = ext(0.62, 0.03, paint);
    front.position.z = 0.02;
    this.shield.add(ext(0.7, 0.02, gold), front);
    s.add(this.shield);
    for (let i = 0; i < 26; i++) {
      const r = 0.05 + Math.random() * 0.09;
      const q = new THREE.Shape();
      q.moveTo(0, r);
      q.lineTo(r * (0.5 + Math.random() * 0.5), -r * Math.random());
      q.lineTo(-r * (0.4 + Math.random() * 0.6), -r * 0.6);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(q, { depth: 0.025, bevelEnabled: false }), i % 3 ? paint : gold);
      m.castShadow = true;
      m.visible = false;
      this.shards.push({ m, v: V(), s: new THREE.Vector3(Math.random() * 9 - 4, Math.random() * 9 - 4, Math.random() * 9 - 4) });
      s.add(m);
    }
    if (o.face)
      for (let i = 0; i < 3; i++) {
        const d = die(0.2, o.face, true);
        d.visible = false;
        this.dice.push(d);
        s.add(d);
      }
    s.add(this.kicked);

    // the cloud that follows the loser
    this.puffs = new THREE.MeshStandardMaterial({ color: 0x8d97a6, roughness: 1, transparent: true, opacity: 0 });
    for (const [x, y, z, r] of [[0, 0, 0, 0.2], [-0.2, -0.03, 0.02, 0.15], [0.21, -0.02, 0, 0.16], [-0.09, 0.1, -0.03, 0.15], [0.11, 0.09, 0.02, 0.14], [0.34, -0.06, 0, 0.1], [-0.33, -0.06, 0, 0.1]] as const) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), this.puffs);
      p.position.set(x, y, z);
      this.cloud.add(p);
    }
    s.add(this.cloud);
    this.rain = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.075, 5), new THREE.MeshBasicMaterial({ color: 0xa9d2ff, transparent: true, opacity: 0.8 }), 46);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    s.add(this.rain);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.from = this.half < 1.1 ? 0.24 : 0;
    this.kicked.position.set(-Math.min(0.95, this.half * 0.6), 0.085, 0.12);
    this.kicked.rotation.y = 0.5;
    // the first picture takes longest: the clock starts after it
    this.pose(0);
    this.renderer.render(s, this.camera);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    // the robot, its cloud, and room for a few steps
    const tall = Math.max(3.1, 1.75 / this.camera.aspect);
    const d = tall / (2 * tan);
    this.half = (tall * this.camera.aspect) / 2;
    this.camera.position.set(0, 1.75, d);
    this.camera.lookAt(0, 1.12, 0);
    this.camera.updateProjectionMatrix();
    (this.sparks.points.material as THREE.ShaderMaterial).uniforms.px!.value = (h * this.renderer.getPixelRatio()) / 2 / tan;
  }

  private frame = (now: number) => {
    if (this.over) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.12, Math.max(0, (now - this.last) / 1000));
    // a device too slow to draw it still ends on time
    this.t += Math.min(0.5, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.pose(Math.min(dt, 0.05));
    this.renderer.render(this.scene, this.camera);
    if (this.t > END) {
      this.over = true;
      this.o.onDone();
    }
  };

  private pose(dt: number) {
    const { t, bot, sparks } = this;
    const { Left: L, Right: R } = bot.arms;
    const come = outBack(span(t, 0, 0.45), 1.4);
    const hurt = t < HIT ? 0 : Math.exp(-(t - HIT) * 3.2);
    const grief = smooth(span(t, GRIEF, GRIEF + 0.4)) * (1 - smooth(span(t, SLUMP - 0.15, SLUMP + 0.35)));
    const slump = smooth(span(t, SLUMP - 0.1, SLUMP + 0.5));
    const turn = smooth(span(t, TURN, TURN + 0.6));
    const walk = smooth(span(t, WALK - 0.1, WALK + 0.35));

    // trudging off to the left; one last look back at the table
    const speed = Math.min(0.95, (this.from + this.half + 0.55) / (END - WALK - 0.2));
    if (t < WALK - 0.1) this.x = this.from;
    this.x -= speed * walk * dt;
    const A = 0.24 + speed * 0.12;
    this.step += ((speed * walk * dt) / (2 * LEG * Math.sin(A))) * Math.PI;
    const back = smooth(span(t, WALK + 0.5, WALK + 0.8)) * (1 - smooth(span(t, WALK + 1.35, WALK + 1.65)));
    bot.root.scale.setScalar(Math.max(0.01, come));
    bot.root.rotation.y = -turn * 1.2;
    bot.root.rotation.x = -hurt * 0.3;
    const legs: Record<string, number> = {};
    for (const [side, ph] of [['Left', 0], ['Right', Math.PI]] as const) {
      const f = this.step + ph;
      const thigh = -Math.sin(f) * A * walk;
      const knee = (0.1 + 0.62 * Math.max(0, Math.cos(f)) ** 1.4) * walk + slump * 0.06;
      legs[side + 'UpLeg'] = thigh - slump * 0.03;
      legs[side + 'Leg'] = knee;
      legs[side + 'Foot'] = -(thigh + knee) * 0.7;
    }
    const sigh = Math.sin((t - SLUMP) * 2.6) * 0.03 * slump;
    legs.Spine = slump * 0.2 - hurt * 0.25 + sigh;
    legs.Spine1 = slump * 0.18;
    bot.bend = legs;
    bot.root.position.set(this.x, -(1 - Math.cos(A)) * LEG * Math.abs(Math.sin(this.step)) * walk - slump * 0.006, -hurt * 0.35);
    bot.look.x = grief * 0.18 + slump * (0.62 - back * 0.4) - hurt * 0.5;
    bot.look.y = grief * Math.sin((t - GRIEF) * 8.5) * 0.42 + back * 1.15;

    for (const [h, q] of [[L, 1], [R, -1]] as const) {
      // 1: behind the shield  2: thrown wide  3: hands on the head  4: hanging
      const hold = t < HIT ? span(t, 0.1, 0.4) : 0;
      h.w = Math.max(hold, Math.min(1, hurt * 1.6), grief, slump * 0.9);
      h.to.set(q * 0.2, 1.12, 0.36);
      h.elbow.set(q, -0.6, -0.2);
      h.fingers.set(q * -0.2, 0.9, 0.3);
      h.grip = hold;
      if (t >= HIT) {
        h.to.lerp(this.tmp.set(q * 0.72, 1.5, 0.15), Math.min(1, hurt * 1.6));
        h.to.lerp(this.tmp.set(q * 0.125, 1.72, 0.06), grief);
        h.elbow.lerp(this.tmp.set(q, 0.25, 0.15), grief);
        h.fingers.lerp(this.tmp.set(q * -0.45, 0.75, -0.35), grief);
        const swing = Math.sin(this.step + (q > 0 ? Math.PI : 0)) * 0.12 * walk;
        h.to.lerp(this.tmp.set(q * 0.2, 0.68, 0.2 + swing), slump);
        h.elbow.lerp(this.tmp.set(q, -0.2, -0.6), slump);
        h.fingers.lerp(this.tmp.set(0, -1, 0.12), slump);
      }
    }
    if (bot instanceof Android) bot.mood(t < HIT ? 'smile' : 'sad');
    bot.update(dt);

    // the shield and the dice that break it
    this.shield.visible = t < HIT;
    this.shield.scale.setScalar(Math.max(0.01, come));
    this.shield.position.set(this.x, 1.15, 0.44);
    this.dice.forEach((d, i) => {
      const from = 0.42 + i * 0.05;
      const k = span(t, from, HIT + i * 0.03);
      d.visible = k > 0 && (k < 1 || this.kick || t < HIT + 0.9);
      if (k < 1) {
        d.position.set(this.x + mix((i - 1) * 1.5, (i - 1) * 0.13, k), mix(0.6 + i * 0.5, 1.2 + (i % 2) * 0.12, k) + Math.sin(k * Math.PI) * 0.35, mix(4.6, 0.5, k));
        if (k > 0) sparks.emit(d.position.x, d.position.y, d.position.z, 0, 0, 0.6, 0.13, 0.28, '#ff7a2a', 0);
      } else {
        const u = t - HIT;
        d.position.set(this.x + (i - 1) * (0.13 + u * 1.5), Math.max(0.1, 1.2 + u * 1.6 - u * u * 4.4), 0.5 + u * (0.7 + i * 0.2));
        d.scale.setScalar(Math.max(0.01, 1 - span(u, 0.55, 0.85)));
      }
      d.rotation.set(t * 11 + i, t * 9, i * 2);
    });
    if (t >= HIT && !this.hit) {
      this.hit = true;
      for (const q of this.shards) {
        const a = Math.random() * 6.3, r = Math.random() * 0.28;
        q.m.visible = true;
        q.m.position.set(this.x + Math.cos(a) * r, 1.15 + Math.sin(a) * r, 0.46);
        q.v.set(Math.cos(a) * (1 + Math.random() * 2), 1 + Math.sin(a) * 1.8 + Math.random() * 1.4, 0.4 + Math.random() * 1.6);
      }
      for (let i = 0; i < 110; i++) {
        const a = Math.random() * 6.3, v = 0.8 + Math.random() * 3;
        sparks.emit(this.x, 1.15, 0.5, Math.cos(a) * v, Math.sin(a) * v + 0.4, Math.random() * 1.5, 0.03 + Math.random() * 0.07, 0.4 + Math.random() * 0.7, ['#ffd070', '#ff8a2a', '#ff5a24', '#fff3c4'][i % 4]!, 3);
      }
      sparks.emit(this.x, 1.15, 0.55, 0, 0, 0, 2.6, 0.22, '#ffd9a0', 0);
    }
    if (this.hit)
      for (const q of this.shards) {
        q.v.y -= 7 * dt;
        q.m.position.addScaledVector(q.v, dt);
        if (q.m.position.y < 0.03) {
          q.m.position.y = 0.03;
          q.v.set(q.v.x * 0.5, Math.abs(q.v.y) > 1 ? -q.v.y * 0.3 : 0, q.v.z * 0.5);
          q.s.multiplyScalar(0.5);
        }
        q.m.rotation.x += q.s.x * dt;
        q.m.rotation.y += q.s.y * dt;
        q.m.rotation.z += q.s.z * dt;
        q.m.scale.setScalar(Math.max(0.01, 1 - span(t, END - 1.2, END - 0.5)));
      }

    // a sulky kick at the die in the way
    const k = this.kicked;
    k.scale.setScalar(Math.max(0.01, outCubic(span(t, 0.1, 0.5))));
    if (!this.kick && walk > 0 && this.x - 0.3 < k.position.x) {
      this.kick = true;
      this.kickV.set(-2.6, 2.1, 0.5);
      for (let i = 0; i < 12; i++) sparks.emit(k.position.x, 0.1, 0.2, -Math.random() * 1.5, Math.random() * 1.2, Math.random() - 0.3, 0.04, 0.4, '#ffe2a8', 3);
    }
    if (this.kick) {
      this.kickV.y -= 7 * dt;
      k.position.addScaledVector(this.kickV, dt);
      k.rotation.z += 9 * dt;
      k.rotation.x += 5 * dt;
      if (k.position.y < 0.085) {
        k.position.y = 0.085;
        this.kickV.y = Math.abs(this.kickV.y) * 0.45;
      }
    }

    // its own bad weather
    const grey = smooth(span(t, SLUMP - 0.35, SLUMP + 0.35));
    this.cloud.visible = grey > 0;
    this.puffs.opacity = grey * 0.96;
    this.cloud.scale.setScalar(mix(0.4, 1, grey));
    this.cloud.position.set(this.x * 0.98 + 0.03 * Math.sin(t * 2), 2.1 + Math.sin(t * 1.7) * 0.025, 0.05);
    this.rain.visible = grey > 0.6;
    if (this.rain.visible) {
      for (let i = 0; i < this.rain.count; i++) {
        const f = (t * 1.7 + i * 0.618) % 1;
        this.o3.position.set(this.cloud.position.x + ((i * 0.37) % 1 - 0.5) * 0.66, 2 - f * 1.97, 0.05 + ((i * 0.73) % 1 - 0.5) * 0.3);
        this.o3.updateMatrix();
        this.rain.setMatrixAt(i, this.o3.matrix);
      }
      this.rain.instanceMatrix.needsUpdate = true;
    }
    const zap = [SLUMP + 0.45, SLUMP + 0.6, WALK + 1.2].some((z) => t > z && t < z + 0.07);
    this.puffs.emissive.set(zap ? 0xbcd6ff : 0x000000);
    this.bolt.position.set(this.cloud.position.x, 2, 0.5);
    this.bolt.intensity = zap ? 7 : 0;

    // the light stays with it, then goes out
    const dark = 1 - smooth(span(t, END - 0.8, END - 0.1));
    this.spot.target.position.set(this.x, 0.9, 0);
    this.spot.intensity = 2.4 * mix(1, 0.75, grey) * dark;
    this.beam.mesh.position.x = this.x * 0.7;
    this.beam.point(this.x, 0, 0, Math.min(1, come) * mix(0.8, 0.45, grey) * dark);
    this.host.style.opacity = String(dark);
    sparks.update(dt);
  }

  dispose() {
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.bot.dispose();
    disposeTree(this.scene);
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
