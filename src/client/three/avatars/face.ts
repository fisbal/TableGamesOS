/** The face: a dark glass screen that follows the front of the head, with drawn, glowing features that can blink, smile and kiss. */
import * as THREE from 'three';
import { canvas } from '../podium/kit';
import type { Look } from '../../../shared/avatars';

export type Mood = 'smile' | 'sad' | 'grin' | 'kiss' | 'wink' | 'talk';
const W = 320, H = 384;
/** the part of the head the screen covers, metres on the resting figure */
const X0 = -0.082, X1 = 0.082, Y0 = 1.578, Y1 = 1.772;

let patch: THREE.BufferGeometry | null = null;
/** Front of the head, cut out of the robot's own mesh and lifted by a hair's breadth. */
function facePatch(shell: THREE.SkinnedMesh) {
  if (patch) return patch;
  const g = shell.geometry, p = g.attributes.position!, n = g.attributes.normal!, ix = g.index!;
  const m = new THREE.Matrix4().multiplyMatrices(shell.skeleton.bones[0]!.matrixWorld, shell.skeleton.boneInverses[0]!);
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const seen = new Map<number, number>();
  const v = new THREE.Vector3(), q = new THREE.Vector3();
  const add = (i: number) => {
    let k = seen.get(i);
    if (k !== undefined) return k;
    v.fromBufferAttribute(p, i).applyMatrix4(m);
    q.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
    v.addScaledVector(q, 0.0016);
    k = pos.length / 3;
    pos.push(v.x, v.y, v.z);
    nor.push(q.x, q.y, q.z);
    uv.push((v.x - X0) / (X1 - X0), (v.y - Y0) / (Y1 - Y0));
    seen.set(i, k);
    return k;
  };
  for (let t = 0; t < ix.count; t += 3) {
    let ok = true;
    for (let j = 0; j < 3; j++) {
      const i = ix.getX(t + j);
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      q.fromBufferAttribute(n, i).applyMatrix3(nm);
      if (v.y < 1.56 || v.y > 1.8 || Math.abs(v.x) > 0.1 || v.z < 0.01 || q.z < 0.02) ok = false;
    }
    if (ok) for (let j = 0; j < 3; j++) idx.push(add(ix.getX(t + j)));
  }
  patch = new THREE.BufferGeometry();
  patch.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  patch.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  patch.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  patch.setIndex(idx);
  return patch;
}

export class Face {
  mesh: THREE.Mesh;
  private c: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private glow: HTMLCanvasElement;
  private gg: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private lit: THREE.CanvasTexture;
  private key = '';

  constructor(shell: THREE.SkinnedMesh, private l: Look, private she: boolean) {
    [this.c, this.g] = canvas(W, H);
    [this.glow, this.gg] = canvas(W, H);
    const tex = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    };
    this.tex = tex(this.c);
    this.lit = tex(this.glow);
    const mat = new THREE.MeshPhysicalMaterial({
      map: this.tex, emissiveMap: this.lit, emissive: 0xffffff, emissiveIntensity: l.glass ? 1.15 : 0.5, transparent: true, roughness: l.glass ? 0.18 : 0.4, metalness: 0,
      clearcoat: l.glass ? 0.7 : 0.3, clearcoatRoughness: 0.12, envMapIntensity: l.glass ? 0.55 : 0.8, polygonOffset: true, polygonOffsetFactor: -1,
    });
    this.mesh = new THREE.Mesh(facePatch(shell), mat);
    this.mesh.userData.keepGeometry = true;
    this.draw('smile', 0, 0);
  }

  /** open: 0 = as the mood says; shut: 0..1 eyelids; talk: 0..1 mouth opening */
  draw(mood: Mood, shut: number, talk: number) {
    const key = [mood, Math.round(shut * 6), Math.round(talk * 6)].join();
    if (key === this.key) return;
    this.key = key;
    const { g, gg, l } = this;
    const eye = new THREE.Color(l.eyes);
    g.clearRect(0, 0, W, H);
    gg.fillStyle = '#000';
    gg.fillRect(0, 0, W, H);
    if (l.glass) this.screen(g);
    else this.skin(g);

    const cx = W / 2;
    for (const ctx of [g, gg]) {
      ctx.save();
      ctx.lineCap = ctx.lineJoin = 'round';
      const ey = H * (l.glass ? 0.42 : 0.44), dx = W * (l.glass ? 0.215 : 0.225);
      for (const s of [-1, 1]) {
        const winking = mood === 'wink' && s === 1;
        const k = winking ? 1 : shut;
        ctx.save();
        ctx.translate(cx + s * dx, ey);
        if (!l.glass) ctx.scale(1.2, 1.2);
        if (l.glass) this.eye(ctx, s, k, mood, eye);
        else this.painted(ctx, s, k, mood, eye, ctx === gg);
        ctx.restore();
      }
      if (l.glass || ctx === g) this.mouth(ctx, mood, talk);
      ctx.restore();
    }
    this.tex.needsUpdate = this.lit.needsUpdate = true;
  }

  private screen(g: CanvasRenderingContext2D) {
    const l = this.l, cx = W / 2;
    g.save();
    g.beginPath();
    g.moveTo(cx, 26);
    g.bezierCurveTo(W * 0.86, 26, W * 0.985, H * 0.2, W * 0.965, H * 0.46);
    g.bezierCurveTo(W * 0.94, H * 0.74, W * 0.74, H * 0.965, cx, H * 0.965);
    g.bezierCurveTo(W * 0.26, H * 0.965, W * 0.06, H * 0.74, W * 0.035, H * 0.46);
    g.bezierCurveTo(W * 0.015, H * 0.2, W * 0.14, 26, cx, 26);
    g.closePath();
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b1e29');
    bg.addColorStop(0.55, '#0c0d13');
    bg.addColorStop(1, '#15161f');
    g.fillStyle = bg;
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = l.trim;
    g.globalAlpha = 0.75;
    g.stroke();
    g.restore();
  }

  /** Blush, a nose and the seams of a face plate, on the bare shell. */
  private skin(g: CanvasRenderingContext2D) {
    const cx = W / 2, shell = new THREE.Color(this.l.shell);
    const dark = '#' + shell.clone().multiplyScalar(0.42).getHexString();
    for (const s of [-1, 1]) {
      const b = g.createRadialGradient(cx + s * W * 0.3, H * 0.62, 2, cx + s * W * 0.3, H * 0.62, 40);
      b.addColorStop(0, this.she ? 'rgba(236,84,100,.42)' : 'rgba(214,92,70,.22)');
      b.addColorStop(1, 'rgba(236,84,100,0)');
      g.fillStyle = b;
      g.fillRect(0, 0, W, H);
      // the seams of the face plate
      g.strokeStyle = dark;
      g.globalAlpha = 0.55;
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(cx + s * W * 0.47, H * 0.5);
      g.lineTo(cx + s * W * 0.4, H * 0.66);
      g.lineTo(cx + s * W * 0.37, H * 0.84);
      g.stroke();
      g.fillStyle = this.l.trim;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.arc(cx + s * W * 0.4, H * 0.66, 4.5, 0, 7);
      g.fill();
      g.globalAlpha = 1;
    }
    g.strokeStyle = dark;
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.globalAlpha = 0.55;
    g.beginPath();
    g.arc(cx, H * 0.6, 14, Math.PI * 0.2, Math.PI * 0.8);
    g.stroke();
    g.globalAlpha = 1;
  }

  /** An eye painted like a doll's: white, iris, pupil, lashes. `lit` draws only what glows. */
  private painted(g: CanvasRenderingContext2D, s: number, shut: number, mood: Mood, c: THREE.Color, lit: boolean) {
    const hex = '#' + c.getHexString(), hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    const deep = '#' + new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.1), Math.min(0.32, hsl.l * 0.55)).getHexString();
    const ink = '#1a1216', l = this.l;
    const cat = l.eyeStyle === 'cat', w = this.she ? 38 : 35, h = l.eyeStyle === 'bar' ? 21 : this.she ? 36 : 27;
    const happy = shut > 0.75 || mood === 'grin';
    if (happy) {
      if (lit) return;
      g.strokeStyle = ink;
      g.lineWidth = 9;
      g.beginPath();
      if (mood === 'kiss' || (shut > 0.75 && mood !== 'wink' && mood !== 'grin')) g.arc(0, -20, 34, Math.PI * 0.16, Math.PI * 0.84);
      else g.arc(0, 20, 34, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
    } else {
      const k = Math.max(0.1, 1 - shut);
      const outline = () => {
        g.beginPath();
        const tilt = cat ? 11 : 3;
        g.moveTo(-s * w, 6);
        g.bezierCurveTo(-s * w * 0.5, -h * 1.15, s * w * 0.45, -h * 1.2 - tilt * 0.4, s * w * 1.04, -tilt);
        g.bezierCurveTo(s * w * 0.6, h * 0.95, -s * w * 0.5, h * 0.95, -s * w, 6);
        g.closePath();
      };
      g.save();
      g.scale(1, k);
      outline();
      g.clip();
      if (!lit) {
        g.fillStyle = '#fbfaf6';
        g.fillRect(-60, -60, 120, 120);
        const sh = g.createLinearGradient(0, -h, 0, 0);
        sh.addColorStop(0, 'rgba(60,40,60,.5)');
        sh.addColorStop(1, 'rgba(60,40,60,0)');
        g.fillStyle = sh;
        g.fillRect(-60, -60, 120, 60);
      }
      const r = this.she ? 23 : 19;
      const ir = g.createRadialGradient(0, 5, 2, 0, -1, r);
      ir.addColorStop(0, hex);
      ir.addColorStop(0.6, hex);
      ir.addColorStop(1, deep);
      g.fillStyle = ir;
      g.globalAlpha = lit ? 0.45 : 1;
      g.beginPath();
      if (l.eyeStyle === 'star') for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 14 : 29; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q - 1); }
      else g.arc(0, -1, r, 0, 7);
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = lit ? '#000' : '#0c0a10';
      g.beginPath();
      if (l.eyeStyle === 'diamond') { g.moveTo(0, -13); g.lineTo(9, -1); g.lineTo(0, 11); g.lineTo(-9, -1); }
      else g.arc(0, -1, r * 0.46, 0, 7);
      g.fill();
      if (!lit) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(8, -10, 6.5, 0, 7);
        g.arc(-7, 8, 3, 0, 7);
        g.fill();
      }
      g.restore();
      if (lit) return;
      // upper lid
      g.save();
      g.scale(1, k);
      g.strokeStyle = ink;
      g.lineWidth = this.she ? 9 : 7;
      g.beginPath();
      const tilt = cat ? 11 : 3;
      g.moveTo(-s * w, 6);
      g.bezierCurveTo(-s * w * 0.5, -h * 1.15, s * w * 0.45, -h * 1.2 - tilt * 0.4, s * w * 1.04, -tilt);
      if (this.she) g.lineTo(s * (w + 14), -tilt - 12);
      g.stroke();
      g.lineWidth = 2.5;
      g.globalAlpha = 0.6;
      outline();
      g.stroke();
      g.restore();
    }
    if (lit) return;
    if (this.she) {
      g.strokeStyle = ink;
      g.lineWidth = 5;
      const base = happy && mood !== 'kiss' && shut <= 0.75 ? -2 : happy ? 8 : -8;
      for (let i = 0; i < 2; i++) {
        g.beginPath();
        g.moveTo(s * (24 + i * 9), base - 12 + i * 7);
        g.lineTo(s * (37 + i * 13), base - 29 + i * 10);
        g.stroke();
      }
    }
    // brows; one goes up when it shows off
    const up = mood === 'grin' || mood === 'talk' ? (s > 0 ? -11 : 1) : mood === 'kiss' ? -6 : 0;
    g.strokeStyle = '#' + new THREE.Color(l.hairColor).multiplyScalar(0.62).getHexString();
    g.lineWidth = this.she ? 7 : 12;
    g.beginPath();
    const sad = mood === 'sad' ? 1 : 0;
    g.moveTo(-s * 26, -50 + up + (this.she ? 1 : 5) - sad * 22);
    g.quadraticCurveTo(s * 8, -65 + up, s * 40, -49 + up + sad * 9);
    g.stroke();
  }

  private eye(g: CanvasRenderingContext2D, s: number, shut: number, mood: Mood, c: THREE.Color) {
    const l = this.l, hex = '#' + c.getHexString();
    const hi = '#' + c.clone().lerp(new THREE.Color('#ffffff'), 0.65).getHexString();
    g.strokeStyle = g.fillStyle = hex;
    if (shut > 0.75 || (mood === 'grin' && l.eyeStyle !== 'star')) {
      // a happy, closed arc
      g.lineWidth = 13;
      g.beginPath();
      if (mood === 'kiss' || (shut > 0.75 && mood !== 'wink' && mood !== 'grin')) g.arc(0, -16, 28, Math.PI * 0.17, Math.PI * 0.83);
      else g.arc(0, 18, 30, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
    } else {
      g.save();
      g.scale(1, Math.max(0.12, 1 - shut));
      const grad = g.createRadialGradient(0, 4, 2, 0, 0, 44);
      grad.addColorStop(0, hi);
      grad.addColorStop(0.55, hex);
      grad.addColorStop(1, hex);
      g.fillStyle = grad;
      g.beginPath();
      if (l.eyeStyle === 'round') g.ellipse(0, 0, 30, 37, 0, 0, 7);
      else if (l.eyeStyle === 'soft') g.ellipse(0, 0, 31, 26, 0, 0, 7);
      else if (l.eyeStyle === 'bar') g.roundRect(-36, -13, 72, 26, 12);
      else if (l.eyeStyle === 'diamond') { g.moveTo(0, -36); g.quadraticCurveTo(8, -8, 34, 0); g.quadraticCurveTo(8, 8, 0, 36); g.quadraticCurveTo(-8, 8, -34, 0); g.quadraticCurveTo(-8, -8, 0, -36); }
      else if (l.eyeStyle === 'cat') { g.moveTo(-s * 32, 8); g.quadraticCurveTo(-s * 6, -38, s * 42, -22); g.quadraticCurveTo(s * 26, 30, -s * 32, 8); }
      else for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 18 : 41; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath();
      g.fill();
      if (l.eyeStyle === 'round' || l.eyeStyle === 'soft' || l.eyeStyle === 'cat') {
        g.fillStyle = '#090a10';
        g.beginPath();
        g.ellipse(0, l.eyeStyle === 'cat' ? -4 : 1, 13, 16, 0, 0, 7);
        g.fill();
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(6, -8, 6, 0, 7);
        g.fill();
      }
      g.restore();
    }
    g.strokeStyle = hex;
    if (this.she) {
      // lashes
      g.lineWidth = 6.5;
      for (let i = 0; i < 3; i++) {
        const a = -0.95 + i * 0.36, r0 = 40, r1 = 57 - i * 2;
        g.beginPath();
        g.moveTo(s * Math.cos(a) * r0, Math.sin(a) * (r0 - 3));
        g.lineTo(s * Math.cos(a + 0.07) * r1, Math.sin(a + 0.07) * r1);
        g.stroke();
      }
    } else {
      // brows; one goes up when it shows off
      g.lineWidth = 12;
      const up = mood === 'grin' || mood === 'talk' ? (s > 0 ? -12 : 2) : 0;
      g.beginPath();
      const sad = mood === 'sad' ? 1 : 0;
      g.moveTo(-s * 30, -50 + up + 5 - sad * 20);
      g.quadraticCurveTo(s * 4, -64 + up, s * 36, -48 + up + sad * 9);
      g.stroke();
    }
  }

  private mouth(g: CanvasRenderingContext2D, mood: Mood, talk: number) {
    const l = this.l, cx = W / 2, y = H * 0.745;
    const col = l.lips ?? (l.glass ? l.eyes : '#' + new THREE.Color(l.shell).multiplyScalar(0.3).lerp(new THREE.Color('#7a2a2a'), 0.3).getHexString());
    g.fillStyle = g.strokeStyle = col;
    if (mood === 'kiss') {
      g.beginPath();
      g.ellipse(cx, y - 10, 19, 14, 0, 0, 7);
      g.ellipse(cx, y + 11, 22, 15, 0, 0, 7);
      g.fill();
      g.fillStyle = '#12060a';
      g.beginPath();
      g.ellipse(cx, y, 8, 4, 0, 0, 7);
      g.fill();
    } else if (mood === 'sad') {
      g.lineWidth = l.lips ? 15 : 11;
      g.beginPath();
      g.moveTo(cx - 40, y + 14);
      g.quadraticCurveTo(cx, y - 22, cx + 40, y + 14);
      g.stroke();
    } else {
      const w = mood === 'grin' ? 66 : l.lips ? 46 : 54, open = mood === 'talk' ? 8 + talk * 40 : mood === 'grin' ? 42 : 0;
      g.beginPath();
      if (open) {
        g.moveTo(cx - w, y - 12);
        g.quadraticCurveTo(cx, y - 2, cx + w, y - 12);
        g.quadraticCurveTo(cx + w * 0.55, y + open, cx, y + open);
        g.quadraticCurveTo(cx - w * 0.55, y + open, cx - w, y - 12);
        g.closePath();
        g.save();
        g.fillStyle = '#25060d';
        g.fill();
        g.clip();
        g.fillStyle = '#fff';
        g.fillRect(cx - w, y - 16, w * 2, 6 + open * 0.42);
        g.restore();
        g.lineWidth = l.lips ? 11 : 7;
        g.stroke();
      } else if (l.lips) {
        g.moveTo(cx - w, y - 8);
        g.quadraticCurveTo(cx - 20, y - 14, cx - 8, y - 11);
        g.quadraticCurveTo(cx, y - 6, cx + 8, y - 11);
        g.quadraticCurveTo(cx + 20, y - 14, cx + w, y - 8);
        g.quadraticCurveTo(cx, y + 34, cx - w, y - 8);
        g.fill();
        g.strokeStyle = 'rgba(20,4,10,.75)';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(cx - w + 8, y - 5);
        g.quadraticCurveTo(cx, y + 9, cx + w - 8, y - 5);
        g.stroke();
      } else {
        g.lineWidth = 11;
        g.moveTo(cx - w, y - 10);
        g.quadraticCurveTo(cx, y + 24, cx + w, y - 10);
        g.stroke();
      }
    }
    if (l.beard === 'stubble') {
      g.globalAlpha = 0.5;
      g.fillStyle = l.hairColor;
      for (let i = 0; i < 70; i++) {
        const a = Math.PI * (0.12 + (0.76 * ((i * 37) % 70)) / 70), r = 74 + ((i * 53) % 26);
        g.beginPath();
        g.arc(cx + Math.cos(a) * r * 0.95, y - 24 + Math.sin(a) * r, 2.6, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    }
  }

  dispose() {
    this.tex.dispose();
    this.lit.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
