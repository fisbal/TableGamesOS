/** The theatre: curtain, floor, podium steps, moving light beams, confetti, streamers and sparks. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvas, DISPLAY, dotTexture, drawLaurel, metal, mix, seeded, texture } from './kit';
import { starMesh } from './trophy';

export const STEP_W = 1.06;
export const STEP_X = 1.1;
export const STEP_H: Record<number, number> = { 1: 0.92, 2: 0.6, 3: 0.4 };
const STEP_D = 1.1;

export function buildCurtain() {
  const w = 22, h = 9;
  const g = new THREE.PlaneGeometry(w, h, 260, 12);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const k = 0.75 + 0.25 * (1 - (y + h / 2) / h);
    p.setZ(i, (Math.sin(x * 7.2) * 0.17 + Math.sin(x * 3.1 + 1.3) * 0.1 + Math.sin(x * 15 + y * 0.2) * 0.035) * k + (x * x) * 0.022);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x083626, roughness: 0.6, metalness: 0 }));
  m.position.set(0, h / 2 - 0.05, -3.1);
  m.receiveShadow = true;
  return m;
}

export function buildFloor() {
  const g = new THREE.Group();
  const [c, x] = canvas(1024, 1024);
  x.fillStyle = '#17130e';
  x.fillRect(0, 0, 1024, 1024);
  const r = seeded(5);
  for (let i = 0; i < 46; i++) {
    // faint veins, like dark marble
    x.strokeStyle = r() < 0.7 ? 'rgba(200,160,80,.10)' : 'rgba(255,240,210,.09)';
    x.lineWidth = 0.6 + r() * 1.6;
    x.beginPath();
    let px = r() * 1024, py = r() * 1024, a = r() * 6.3;
    x.moveTo(px, py);
    for (let k = 0; k < 30; k++) {
      a += (r() - 0.5) * 0.9;
      px += Math.cos(a) * 18;
      py += Math.sin(a) * 18;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  const marble = texture(c);
  marble.wrapS = marble.wrapT = THREE.MirroredRepeatWrapping;
  marble.repeat.set(2.4, 2.4);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 80), new THREE.MeshStandardMaterial({ map: marble, color: 0x4a443a, roughness: 0.28, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  for (const [a, b] of [[2.55, 2.6], [2.68, 2.695]] as const) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(a, b, 128), metal('gold', { roughness: 0.35 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    g.add(ring);
  }
  return g;
}

export function buildStep(place: number) {
  const g = new THREE.Group();
  const h = STEP_H[place]!;
  const kind = place === 1 ? 'gold' : place === 2 ? 'silver' : 'bronze';
  const stone = new THREE.MeshPhysicalMaterial({ color: 0x15120d, roughness: 0.22, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(STEP_W, h - 0.05, STEP_D, 3, 0.02), stone);
  body.position.y = (h - 0.05) / 2;
  const trim = metal(kind, { roughness: 0.3 });
  const top = new THREE.Mesh(new RoundedBoxGeometry(STEP_W + 0.045, 0.05, STEP_D + 0.045, 3, 0.02), trim);
  top.position.y = h - 0.028;
  const carpet = new THREE.Mesh(new RoundedBoxGeometry(STEP_W - 0.06, 0.012, STEP_D - 0.06, 2, 0.005), new THREE.MeshStandardMaterial({ color: 0x0e4a35, roughness: 0.95 }));
  carpet.position.y = h - 0.002;
  const foot = new THREE.Mesh(new RoundedBoxGeometry(STEP_W + 0.03, 0.035, STEP_D + 0.03, 2, 0.012), trim);
  foot.position.y = 0.018;
  g.add(body, top, carpet, foot);

  const [c, x] = canvas(512, 512);
  const col = { gold: ['#fff0b8', '#d8a433'], silver: ['#ffffff', '#a9b2bf'], bronze: ['#ffd2a8', '#b4683a'] }[kind];
  const f = x.createLinearGradient(0, 80, 0, 430);
  f.addColorStop(0, col[0]!);
  f.addColorStop(1, col[1]!);
  x.fillStyle = f;
  drawLaurel(x, 256, 256, 196, -1, -0.1, 0.8, 10, 0.24);
  drawLaurel(x, 256, 256, 196, 1, -0.1, 0.8, 10, 0.24);
  x.font = `700 250px ${DISPLAY}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(String(place), 256, 272);
  const s = Math.min(0.62, h - 0.09);
  const num = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({ map: texture(c), transparent: true, metalness: 0.4, roughness: 0.35, emissive: 0xffffff, emissiveMap: texture(c), emissiveIntensity: 0.35 }));
  num.position.set(0, (h - 0.03) / 2, STEP_D / 2 + 0.004);
  g.add(num);
  g.traverse((o) => {
    o.castShadow = o !== num;
    o.receiveShadow = true;
  });
  return g;
}

/** The golden wreath on the curtain, with a star between its tips. */
export function buildWreath() {
  const g = new THREE.Group();
  const m = metal('gold', { roughness: 0.3, side: THREE.DoubleSide });
  const leaf = new THREE.SphereGeometry(1, 14, 8);
  leaf.scale(0.17, 0.055, 0.022);
  const n = 17, R = 1.5;
  const inst = new THREE.InstancedMesh(leaf, m, n * 6);
  const o = new THREE.Object3D();
  let k = 0;
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const a = -Math.PI / 2 + s * mix(0.1, 2.72, u);
      const size = mix(1.12, 0.66, u);
      for (const tilt of [-0.62, 0, 0.62]) {
        const r = R + tilt * 0.15;
        o.position.set(Math.cos(a) * r, Math.sin(a) * r, tilt === 0 ? 0.05 : 0);
        o.rotation.set(0, 0, a + (s * Math.PI) / 2 + tilt * -s);
        o.scale.setScalar(size * (tilt ? 1 : 0.85));
        o.updateMatrix();
        inst.setMatrixAt(k++, o.matrix);
      }
    }
    const pts = Array.from({ length: 30 }, (_, i) => {
      const a = -Math.PI / 2 + s * mix(0, 2.72, i / 29);
      return new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0);
    });
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.014, 6), m));
  }
  g.add(inst);
  const star = starMesh(0.2, metal('gold'));
  star.position.set(0, R + 0.06, 0);
  g.add(star);
  g.userData.star = star;
  return g;
}

/** Turning rays of light behind the winner. */
export function buildRays() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, k: { value: 0 } },
    vertexShader: 'varying vec2 p; void main(){ p = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p; uniform float t; uniform float k;
      void main(){ float r = length(p); float a = atan(p.y,p.x);
        float s = smoothstep(.25,1.,sin(a*11.+t*.55)*.5+.5)*.65 + smoothstep(.4,1.,sin(a*7.-t*.35+1.)*.5+.5)*.5;
        float f = smoothstep(1.,.12,r)*smoothstep(.0,.2,r);
        gl_FragColor = vec4(vec3(1.,.78,.36)*s*f*k*.55 + vec3(1.,.85,.5)*k*.32*smoothstep(.75,0.,r), 1.); }`,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(7.5, 7.5), m);
}

/** A visible beam of light: a soft cone from a lamp. */
export class Beam {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private aim = new THREE.Vector3();
  constructor(from: THREE.Vector3, color: THREE.ColorRepresentation, wide = 0.55, len = 7) {
    const g = new THREE.CylinderGeometry(0.05, wide, len, 40, 1, true).translate(0, -len / 2, 0).rotateX(-Math.PI / 2);
    // after the turn the cone runs along +z, the way lookAt() points a mesh
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { c: { value: new THREE.Color(color) }, k: { value: 0 } },
        vertexShader: `varying float l; varying vec3 n; varying vec3 e;
          void main(){ l = uv.y; vec4 q = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); e = normalize(-q.xyz); gl_Position = projectionMatrix*q; }`,
        fragmentShader: `varying float l; varying vec3 n; varying vec3 e; uniform vec3 c; uniform float k;
          void main(){ float s = pow(abs(dot(normalize(n),normalize(e))),2.2); gl_FragColor = vec4(c*s*k*pow(l,1.6)*.42,1.); }`,
      }),
    );
    this.mesh.position.copy(from);
    this.mesh.frustumCulled = false;
  }
  point(x: number, y: number, z: number, k: number) {
    this.mesh.lookAt(this.aim.set(x, y, z));
    this.mesh.material.uniforms.k!.value = k;
    this.mesh.visible = k > 0.003;
  }
}

/* ------------------------------------------------------------ particles */

const PARTY = ['#f6dc86', '#e8b64a', '#ffffff', '#1fa877', '#d4523b', '#2f78c9', '#f06fb4', '#8a5cf0'];

/** Paper confetti: two cannons at the sides, then a slow rain. */
export class Confetti {
  mesh: THREE.InstancedMesh;
  private p: Float32Array;
  private v: Float32Array;
  private spin: Float32Array;
  private born = 0;
  private o = new THREE.Object3D();
  private r = seeded(11);
  private raining = false;
  constructor(readonly n: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.08), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.25, emissive: 0xffffff, emissiveIntensity: 0.04 }), n);
    this.p = new Float32Array(n * 3).fill(-50);
    this.v = new Float32Array(n * 3);
    this.spin = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      this.mesh.setColorAt(i, c.set(PARTY[Math.floor(this.r() * PARTY.length)]!));
      for (let k = 0; k < 3; k++) this.spin[i * 3 + k] = this.r() * 6.3;
    }
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  /** Fires `n` papers from one side (-1, 1). */
  shoot(side: number, n: number) {
    this.mesh.visible = true;
    for (let j = 0; j < n && this.born < this.n; j++, this.born++) {
      const i = this.born * 3, r = this.r;
      this.p.set([side * 2.3 + r() * 0.1, 0.25, 0.7], i);
      const up = 5.2 + r() * 5.2;
      this.v.set([-side * (0.5 + r() * 3.2), up, (r() - 0.6) * 2.2], i);
    }
  }
  rain(on: boolean) {
    this.raining = on;
    this.mesh.visible ||= on;
    if (on) while (this.born < this.n) this.drop(this.born++, true);
  }
  private drop(i: number, spread: boolean) {
    const r = this.r;
    this.p.set([(r() - 0.5) * 6.5, 4.4 + r() * (spread ? 4 : 1), -2 + r() * 4.2], i * 3);
    this.v.set([0, -0.8, 0], i * 3);
  }
  update(dt: number, t: number) {
    if (!this.mesh.visible) return;
    const { p, v, o } = this;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      if (i < this.born) {
        const drag = Math.exp(-1.7 * dt);
        v[k] = v[k]! * drag;
        v[k + 2] = v[k + 2]! * drag;
        v[k + 1] = Math.max(-0.95 - (i % 7) * 0.06, v[k + 1]! * Math.exp(-0.9 * dt) - 5.2 * dt);
        p[k] = p[k]! + (v[k]! + Math.sin(t * 2.1 + i) * 0.25) * dt;
        p[k + 1] = p[k + 1]! + v[k + 1]! * dt;
        p[k + 2] = p[k + 2]! + (v[k + 2]! + Math.cos(t * 1.7 + i * 2) * 0.2) * dt;
        if (p[k + 1]! < 0.012) {
          if (this.raining && i % 3) this.drop(i, false);
          else (p[k + 1] = 0.012), v.fill(0, k, k + 3);
        }
      }
      const flat = p[k + 1]! <= 0.013;
      o.position.set(p[k]!, p[k + 1]!, p[k + 2]!);
      if (flat) o.rotation.set(-Math.PI / 2, 0, this.spin[k]!);
      else o.rotation.set(this.spin[k]! + t * (3 + (i % 5)), this.spin[k + 1]! + t * (2 + (i % 3)), this.spin[k + 2]!);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Glowing points: engraving sparks, side fountains, gold dust and camera flashes. */
export class Sparks {
  points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array; // seconds left, total
  private size: Float32Array;
  private col: Float32Array;
  private grav: Float32Array;
  private at = 0;
  private c = new THREE.Color();
  constructor(readonly n: number) {
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n * 2);
    this.size = new Float32Array(n);
    this.col = new Float32Array(n * 3);
    this.grav = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { map: { value: dotTexture() }, px: { value: 800 } },
        vertexShader: 'attribute float size; attribute vec3 color; varying vec3 c; uniform float px; void main(){ c = color; vec4 q = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*q; gl_PointSize = size*px/-q.z; }',
        fragmentShader: 'varying vec3 c; uniform sampler2D map; void main(){ float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(c*a + vec3(a*a*a)*.6*max(c.r,c.b), 1.); }',
      }),
    );
    this.points.frustumCulled = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color: string, gravity = 4) {
    const i = this.at;
    this.at = (i + 1) % this.n;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life.set([life, life], i * 2);
    this.size[i] = size;
    this.grav[i] = gravity;
    this.c.set(color).toArray(this.col, i * 3);
  }
  update(dt: number) {
    const s = this.points.geometry.attributes.size!;
    for (let i = 0; i < this.n; i++) {
      const left = (this.life[i * 2] = Math.max(0, this.life[i * 2]! - dt));
      if (left > 0) {
        this.vel[i * 3 + 1] = this.vel[i * 3 + 1]! - this.grav[i]! * dt;
        for (let k = 0; k < 3; k++) this.pos[i * 3 + k] = this.pos[i * 3 + k]! + this.vel[i * 3 + k]! * dt;
      }
      s.setX(i, left > 0 ? this.size[i]! * Math.min(1, (left / this.life[i * 2 + 1]!) * 1.6) : 0);
    }
    s.needsUpdate = true;
    this.points.geometry.attributes.position!.needsUpdate = true;
    this.points.geometry.attributes.color!.needsUpdate = true;
  }
}

/** Curly gold ribbons that fall at the end. */
export class Streamers {
  group = new THREE.Group();
  private list: { m: THREE.Mesh; x: number; z: number; y: number; v: number; s: number }[] = [];
  on = false;
  constructor(n: number) {
    const r = seeded(23);
    const geo = [0, 1].map((k) => {
      const pts = Array.from({ length: 50 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.5) * (0.05 + k * 0.02), i * 0.011, Math.sin(i * 0.5) * (0.05 + k * 0.02)));
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 110, 0.012, 4);
      return g;
    });
    const mats = ['gold', 'silver'].map((x) => metal(x as 'gold', { roughness: 0.25 }));
    mats.push(new THREE.MeshStandardMaterial({ color: 0xd13b4e, roughness: 0.35, metalness: 0.3 }));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo[i % 2]!, mats[i % 5 === 4 ? 2 : i % 4 === 3 ? 1 : 0]!);
      const o = { m, x: (r() - 0.5) * 5.4, z: -1.8 + r() * 3.6, y: 4.6 + r() * 4, v: 0.75 + r() * 0.5, s: r() * 6 };
      m.visible = false;
      this.list.push(o);
      this.group.add(m);
    }
  }
  update(dt: number, t: number) {
    if (!this.on) return;
    for (const o of this.list) {
      o.y -= o.v * dt;
      if (o.y < -0.6) o.y = 4.8;
      o.m.visible = true;
      o.m.position.set(o.x + Math.sin(t * 0.8 + o.s) * 0.18, o.y, o.z);
      o.m.rotation.set(Math.sin(t + o.s) * 0.5, t * 1.6 + o.s, Math.cos(t * 0.9 + o.s) * 0.5);
    }
  }
}
