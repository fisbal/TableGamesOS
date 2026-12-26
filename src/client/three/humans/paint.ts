/** Paints skin, make-up, brows and beard shade on a flat map of the face, seen from the front and unrolled at the sides. */
import * as THREE from 'three';
import { canvas, clamp, mix, seeded, smooth } from '../podium/kit';
import { headData } from './data';
import type { Looks } from './looks';
import type { Person, Style } from './people';

const W = 1024, H = 1024, SIDE = 1.75, Y0 = 6.1, Y1 = 8.42, AXIS = 0.35;
/** Where a point of the neutral head lands on the map, 0..1. */
export function flat(x: number, y: number, z: number): [number, number] {
  return [0.5 + clamp(Math.atan2(x, z - AXIS) / SIDE, -1, 1) / 2, clamp((y - Y0) / (Y1 - Y0))];
}
type P2 = [number, number];
const rgb = (c: THREE.Color, a = 1) => `rgba(${[c.r, c.g, c.b].map((v) => Math.round(THREE.MathUtils.clamp(new THREE.Color(v, v, v).convertLinearToSRGB().r, 0, 1) * 255)).join()},${a})`;

let spots: { eyeIn: P2; eyeOut: P2; upper: P2[]; lower: P2[]; lipU: P2[]; lipL: P2[]; seam: number; nose: P2; chin: P2 } | null = null;
/** The features' places, measured once on the neutral head (right half, x > 0). */
function places() {
  if (spots) return spots;
  const { info, base } = headData();
  const at = (i: number): P2 => {
    const [u, v] = flat(base[i * 3]!, base[i * 3 + 1]!, base[i * 3 + 2]!);
    return [u * W, (1 - v) * H];
  };
  const m = info.marks;
  // the lids: the skin's points nearest to the eyeball's outline
  const [v0, nv] = info.parts.eyeL.verts, c = [0, 0, 0];
  for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) c[j]! += base[(v0 + i) * 3 + j]! / nv;
  const [l0, ln] = info.parts.lashes.verts;
  const bins = 9, up: ([number, P2] | null)[] = Array(bins).fill(null), lo: ([number, P2] | null)[] = Array(bins).fill(null);
  let xa = 9, xb = 0;
  for (let i = l0; i < l0 + ln; i++) { const x = base[i * 3]!; if (x > 0) { xa = Math.min(xa, x); xb = Math.max(xb, x); } }
  xb -= 0.035;
  for (let i = l0; i < l0 + ln; i++) {
    const x = base[i * 3]!, y = base[i * 3 + 1]!, z = base[i * 3 + 2]!;
    if (x <= 0 || x > xb) continue;
    const b = Math.min(bins - 1, Math.floor(((x - xa) / (xb - xa)) * bins)), row = y > c[1]! - 0.005 ? up : lo;
    if (!row[b] || z < row[b]![0]) row[b] = [z, at(i)];
  }
  const pts = (r: typeof up) => r.filter(Boolean).map((x) => x![1]).sort((a, b) => a[0] - b[0]);
  const upper = pts(up), lower = pts(lo);
  const a = m.lipA.map(at), b = m.lipB.map(at);
  const lipL = a.map((p, i): P2 => [mix(p[0], b[i]![0], 0.22), mix(p[1], b[i]![1], 0.22)]);
  const lipU = m.lipU.map(at), end = lipU.at(-1)!;
  lipL.forEach((p, i) => { const k = [0, 0, 0, 0.12, 0.3, 0.5, 0.6, 1][i]!; p[0] = mix(p[0], end[0], k * 0.4); p[1] = mix(p[1], end[1], k); });
  return (spots = { eyeIn: [upper[0]![0], (upper[0]![1] + lower[0]![1]) / 2], eyeOut: upper.at(-1)!, upper, lower, lipU, lipL, seam: lipU.at(-1)![1], nose: at(m.lipU[0]!), chin: at(m.lipB[0]!) });
}

/** A smooth line through points. */
function curve(g: CanvasRenderingContext2D, p: P2[], start = true) {
  if (start) g.moveTo(...p[0]!);
  else g.lineTo(...p[0]!);
  for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(...p[i]!, (p[i]![0] + p[i + 1]![0]) / 2, (p[i]![1] + p[i + 1]![1]) / 2);
  g.lineTo(...p.at(-1)!);
}

export function paintFace(p: Person, she: boolean, style: Style, looks?: Looks) {
  if (looks) return paintReal(p, she, looks);
  const [c, g] = canvas(W, H), [bc, bg] = canvas(W, H), [rc, rg] = canvas(256, 256);
  const s = places(), real = style === 'real', rnd = seeded(3);
  const skin = new THREE.Color(p.skin), hot = skin.clone().lerp(new THREE.Color('#c8372c'), 0.5), deep = skin.clone().multiply(new THREE.Color('#b9806a'));
  const px = W / (2 * SIDE) / 0.92; // pixels in a decimetre, about, at the front
  g.fillStyle = rgb(skin);
  g.fillRect(0, 0, W, H);
  const both = (f: (k: number) => void) => {
    for (const k of [1, -1]) {
      g.save();
      if (k < 0) { g.translate(W, 0); g.scale(-1, 1); }
      f(k);
      g.restore();
    }
  };
  const glow = (x: number, y: number, rx: number, ry: number, col: string, clear: string) => {
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    q.addColorStop(0, col);
    q.addColorStop(0.45, col.replace(/[\d.]+\)$/, (a) => `${parseFloat(a) * 0.6})`));
    q.addColorStop(1, clear);
    g.fillStyle = q;
    g.beginPath();
    g.arc(0, 0, rx, 0, 7);
    g.fill();
    g.restore();
  };
  const cx = W / 2, eyeX = (s.eyeIn[0] + s.eyeOut[0]) / 2, eyeY = (s.eyeIn[1] + s.eyeOut[1]) / 2, eyeW = s.eyeOut[0] - s.eyeIn[0];
  const noseY = mix(eyeY, s.seam, 0.63);
  // living skin: warm where blood is near, cooler and darker in the hollows
  if (real) {
    for (let i = 0; i < 900; i++) {
      const x = rnd() * W, y = rnd() * H, r = 8 + rnd() * 26;
      glow(x, y, r, r, rgb(rnd() < 0.5 ? hot : deep, 0.05), rgb(skin, 0));
    }
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = rgb(rnd() < 0.6 ? deep : skin.clone().multiplyScalar(1.2), 0.1 + rnd() * 0.08);
      g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    }
  }
  both(() => {
    const b = p.blush * (real ? 0.55 : 1);
    glow(eyeX + eyeW * 0.42, mix(eyeY, s.seam, 0.52), eyeW * 1.05, eyeW * 0.72, rgb(hot, 0.62 * b), rgb(hot, 0));
    glow(eyeX, eyeY - eyeW * 0.02, eyeW * 0.86, eyeW * 0.5, rgb(deep, real ? 0.34 : 0.2), rgb(deep, 0));
    glow(cx + eyeW * 0.2, noseY, eyeW * 0.26, eyeW * 0.2, rgb(hot, 0.4 * b), rgb(hot, 0));
  });
  glow(cx, noseY - eyeW * 0.05, eyeW * 0.42, eyeW * 0.36, rgb(hot, 0.42 * p.blush), rgb(hot, 0));
  if (p.freckles)
    for (let i = 0; i < 130; i++) {
      const x = cx + (rnd() + rnd() - 1) * eyeW * 2.3, y = noseY - eyeW * 0.28 + (rnd() + rnd() - 1) * eyeW * 0.5;
      g.fillStyle = rgb(deep, p.freckles * (0.3 + rnd() * 0.4));
      g.beginPath();
      g.arc(x, y, 1.3 + rnd() * 1.8, 0, 7);
      g.fill();
    }

  // the shade of a beard
  if (p.stubble) {
    const col = new THREE.Color(p.hair).lerp(skin, 0.15);
    const inside = (x: number, y: number) => {
      const ax = Math.abs(x - cx) / px, dy = (y - s.seam) / px; // decimetres from the mouth
      const top = mix(-0.24, -0.62, smooth(clamp((ax - 0.3) / 0.62)));
      const cheek = smooth(clamp((dy - top) / 0.16)) * smooth(clamp((1.35 - ax) / 0.2)) * smooth(clamp((0.95 - dy) / 0.3));
      const lip = Math.hypot(ax / 0.33, dy / 0.13);
      const patch = 1 - 0.55 * Math.exp(-(((ax - 0.42) / 0.16) ** 2) - ((dy + 0.12) / 0.14) ** 2);
      return cheek * smooth(clamp((lip - 0.95) / 0.35)) * patch;
    };
    g.save();
    for (let i = 0; i < 26000; i++) {
      const x = cx + (rnd() - 0.5) * px * 2.8, y = s.seam + (rnd() * 1.7 - 0.66) * px, k = inside(x, y);
      if (rnd() > k) continue;
      g.strokeStyle = rgb(col, (real ? 0.34 : 0.2) * p.stubble + 0.05);
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 2.4, y + 2 + rnd() * 3 * p.stubble);
      g.stroke();
    }
    g.restore();
  }

  // lips
  const lip = new THREE.Color(p.lips), lipDark = lip.clone().multiplyScalar(0.5);
  const seam: P2 = [cx, s.seam], corner = s.lipU.at(-1)!;
  both(() => {
    g.save();
    g.beginPath();
    const L = s.lipL.slice().reverse();
    curve(g, [[cx - 3, s.lipU[0]![1]], ...s.lipU]);
    curve(g, [corner, ...L.slice(1), [cx - 3, s.lipL[0]![1]]], false);
    g.closePath();
    g.filter = `blur(${p.lipstick > 0.3 ? 1.6 : 3.4}px)`;
    g.globalAlpha = mix(0.62, 0.95, p.lipstick);
    g.fillStyle = rgb(lip);
    g.fill();
    g.filter = 'none';
    g.clip();
    const q = g.createLinearGradient(0, s.lipU[0]![1], 0, s.lipL[0]![1]);
    q.addColorStop(0, rgb(lipDark, 0.12));
    q.addColorStop(0.46, rgb(lipDark, 0.6));
    q.addColorStop(0.54, rgb(lipDark, 0.45));
    q.addColorStop(0.8, rgb(lip.clone().multiplyScalar(1.35), 0.35));
    q.addColorStop(1, rgb(lipDark, 0.2));
    g.globalAlpha = 1;
    g.fillStyle = q;
    g.fillRect(0, 0, W, H);
    if (real)
      for (let i = 0; i < 60; i++) {
        g.strokeStyle = rgb(lipDark, 0.1);
        const x = cx + rnd() * (corner[0] - cx);
        g.beginPath();
        g.moveTo(x, seam[1] - 30);
        g.lineTo(x + (rnd() - 0.3) * 6, seam[1] + 44);
        g.stroke();
      }
    g.restore();
  });

  // make-up on the lids, the lash line, the crease
  both(() => {
    if (p.shadow) {
      const m = new THREE.Color(p.shadow);
      glow(eyeX + eyeW * 0.12, eyeY - eyeW * 0.17, eyeW * 0.78, eyeW * 0.36, rgb(m, real ? 0.5 : 0.62), rgb(m, 0));
    }
    const ink = new THREE.Color('#160c0a');
    g.lineCap = g.lineJoin = 'round';
    g.filter = 'blur(1.2px)';
    g.strokeStyle = rgb(she ? ink : deep.clone().multiplyScalar(0.35), she ? 0.55 + 0.4 * p.liner : 0.75);
    g.lineWidth = eyeW * (she ? 0.05 + 0.05 * p.liner : 0.05);
    g.beginPath();
    curve(g, s.upper);
    if (she && p.liner > 0.5) g.lineTo(s.eyeOut[0] + eyeW * 0.13 * p.liner, s.eyeOut[1] - eyeW * 0.07 * p.liner);
    g.stroke();
    g.strokeStyle = rgb(she ? ink : deep.clone().multiplyScalar(0.5), 0.35);
    g.lineWidth = eyeW * 0.035;
    g.beginPath();
    curve(g, s.lower);
    g.stroke();
    // the pink corner by the nose
    glow(s.eyeIn[0], s.eyeIn[1], eyeW * 0.09, eyeW * 0.07, 'rgba(196,84,78,0.7)', 'rgba(196,84,78,0)');
  });

  // brows, hair by hair
  const bcol = new THREE.Color(p.brow.color);
  both(() => {
    const T = p.brow.thick * eyeW * (real ? 0.17 : 0.2), y0 = eyeY - eyeW * (she ? 0.68 : 0.54), x0 = s.eyeIn[0] - eyeW * 0.1, x1 = s.eyeOut[0] + eyeW * 0.24;
    const line = (k: number): P2 => [mix(x0, x1, k), y0 - Math.sin(Math.pow(k, 1.35) * Math.PI * 0.86) * eyeW * (0.1 + 0.24 * p.brow.arch) + k * k * eyeW * 0.1];
    const thick = (k: number) => T * (0.72 + 0.4 * Math.sin(Math.min(1, k * 1.7) * Math.PI * 0.5) - 1.0 * Math.max(0, k - 0.42) ** 1.1);
    const area = () => {
      g.beginPath();
      for (let i = 0; i <= 20; i++) { const k = i / 20, [x, y] = line(k); g[i ? 'lineTo' : 'moveTo'](x, y - thick(k) / 2); }
      for (let i = 20; i >= 0; i--) { const k = i / 20, [x, y] = line(k); g.lineTo(x, y + thick(k) / 2); }
      g.closePath();
    };
    g.filter = `blur(${real ? 5 : 2}px)`;
    g.fillStyle = rgb(bcol, real ? 0.5 : 0.92);
    area();
    g.fill();
    g.filter = 'none';
    const n = real ? 330 : 90;
    for (let i = 0; i < n; i++) {
      const k = i / n, [x, y] = line(k), t = thick(k), o = (rnd() - 0.5) * t, a = mix(-1.35, 0.18, smooth(clamp(k * 1.5))) + (o / t) * 0.5, len = eyeW * (0.13 + rnd() * 0.06) * (k > 0.8 ? 0.8 : 1);
      g.strokeStyle = rgb(bcol.clone().multiplyScalar(0.7 + rnd() * 0.5), real ? 0.7 : 0.5);
      g.lineWidth = 1.1 + rnd() * 0.8;
      g.beginPath();
      g.moveTo(x, y + o);
      g.quadraticCurveTo(x + Math.cos(a) * len * 0.5, y + o + Math.sin(a) * len * 0.5, x + Math.cos(a * 0.7) * len, y + o + Math.sin(a * 0.7) * len);
      g.stroke();
    }
  });

  // pores and fine lines, as height; how matt each part is
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, W, H);
  if (real)
    for (let i = 0; i < 42000; i++) {
      const v = 128 + (rnd() - 0.6) * 60;
      bg.fillStyle = `rgba(${v},${v},${v},.5)`;
      bg.fillRect(rnd() * W, rnd() * H, 1.4, 1.4);
    }
  rg.fillStyle = real ? '#969696' : '#909090';
  rg.fillRect(0, 0, 256, 256);
  const q = 256 / W;
  rg.filter = 'blur(2px)';
  rg.fillStyle = p.lipstick > 0.3 ? '#484848' : '#707070';
  rg.beginPath();
  rg.ellipse(cx * q, s.seam * q, (corner[0] - cx) * q, (s.lipL[0]![1] - s.lipU[0]![1]) * q * 0.5, 0, 0, 7);
  rg.fill();
  if (real) {
    rg.filter = 'blur(9px)';
    rg.fillStyle = '#787878';
    rg.fillRect(cx * q - 7, (eyeY - eyeW) * q, 14, eyeW * 1.9 * q);
    rg.fillRect(cx * q - 40, (eyeY - eyeW * 2) * q, 80, eyeW * 0.8 * q);
  }
  return { color: c, bump: bc, rough: rc };
}

/** The realistic face: a skin picture brought to the person's own colour, then make-up, beard shade and brows. */
function paintReal(p: Person, she: boolean, looks: Looks) {
  const [c, g] = canvas(W, H), [bc, bg] = canvas(W, H), [rc, rg] = canvas(256, 256), s = places(), rnd = seeded(3);
  g.drawImage(looks.skin, 0, 0, W, H);
  const im = g.getImageData(0, 0, W, H), px = im.data, lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) lin[i] = i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4;
  const back = new Uint8ClampedArray(4096);
  for (let i = 0; i < 4096; i++) { const v = i / 4095; back[i] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); }
  // the picture's own colour, measured on forehead and cheeks
  const own = [0, 0, 0];
  let n = 0;
  for (const [x0, y0] of [[470, 300], [330, 590], [630, 590]]) for (let y = y0!; y < y0! + 60; y += 3) for (let x = x0!; x < x0! + 70; x += 3) { const o = (y * W + x) * 4; for (let j = 0; j < 3; j++) own[j]! += lin[px[o + j]!]!; n++; }
  const skin = new THREE.Color(p.skin), to = [skin.r, skin.g, skin.b].map((v, j) => v / (own[j]! / n));
  const bi = bg.createImageData(W, H);
  for (let i = 0; i < px.length; i += 4) {
    const grey = px[i]! * 0.35 + px[i + 1]! * 0.45 + px[i + 2]! * 0.2;
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = grey; bi.data[i + 3] = 255;
    for (let j = 0; j < 3; j++) px[i + j] = back[Math.min(4095, (lin[px[i + j]!]! * to[j]! * 4095) | 0)]!;
  }
  g.putImageData(im, 0, 0);
  bg.putImageData(bi, 0, 0);
  const both = (f: () => void) => { for (const k of [1, -1]) { g.save(); if (k < 0) { g.translate(W, 0); g.scale(-1, 1); } f(); g.restore(); } };
  const glow = (x: number, y: number, rx: number, ry: number, col: THREE.Color, a: number, how: GlobalCompositeOperation = 'source-over') => {
    g.save();
    g.globalCompositeOperation = how;
    g.translate(x, y);
    g.scale(1, ry / rx);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    for (let i = 0; i <= 8; i++) q.addColorStop(i / 8, rgb(col, a * (0.5 + 0.5 * Math.cos((i / 8) * Math.PI))));
    g.fillStyle = q;
    g.beginPath();
    g.arc(0, 0, rx, 0, 7);
    g.fill();
    g.restore();
  };
  const cx = W / 2, eyeX = (s.eyeIn[0] + s.eyeOut[0]) / 2, eyeY = (s.eyeIn[1] + s.eyeOut[1]) / 2, eyeW = s.eyeOut[0] - s.eyeIn[0], unit = W / (2 * SIDE) / 0.92;
  const hot = skin.clone().lerp(new THREE.Color('#d8453a'), 0.55), deep = skin.clone().multiply(new THREE.Color('#a8705c'));
  both(() => glow(eyeX + eyeW * 0.5, mix(eyeY, s.seam, 0.5), eyeW * 1.15, eyeW * 0.7, hot, 0.34 * p.blush));
  if (p.freckles)
    for (let i = 0; i < 190; i++) {
      g.fillStyle = rgb(deep, p.freckles * (0.25 + rnd() * 0.4));
      g.beginPath();
      g.arc(cx + (rnd() + rnd() - 1) * eyeW * 2.4, mix(eyeY, s.seam, 0.45) + (rnd() + rnd() - 1) * eyeW * 0.6, 0.9 + rnd() * 1.5, 0, 7);
      g.fill();
    }
  if (p.stubble) {
    const col = new THREE.Color(p.hair).lerp(skin, 0.1).multiplyScalar(0.7);
    const inside = (x: number, y: number) => {
      const ax = Math.abs(x - cx) / unit, dy = (y - s.seam) / unit, top = mix(-0.24, -0.6, smooth(clamp((ax - 0.3) / 0.62)));
      const cheek = smooth(clamp((dy - top) / 0.22)) * smooth(clamp((1.35 - ax) / 0.24)) * smooth(clamp((0.95 - dy) / 0.4));
      return cheek * smooth(clamp((Math.hypot(ax / 0.33, dy / 0.13) - 0.95) / 0.35)) * (1 - 0.6 * Math.exp(-(((ax - 0.42) / 0.16) ** 2) - ((dy + 0.12) / 0.14) ** 2));
    };
    g.lineWidth = 0.9;
    for (let i = 0; i < 30000; i++) {
      const x = cx + (rnd() - 0.5) * unit * 2.8, y = s.seam + (rnd() * 1.7 - 0.66) * unit;
      if (rnd() > inside(x, y)) continue;
      g.strokeStyle = rgb(col, 0.42 * p.stubble);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 2, y + 1.5 + rnd() * 2.5 * p.stubble);
      g.stroke();
    }
  }
  // lipstick keeps the lines of the lips
  const corner = s.lipU.at(-1)!;
  if (p.lipstick > 0)
    both(() => {
      g.beginPath();
      curve(g, [[cx - 3, s.lipU[0]![1]], ...s.lipU]);
      curve(g, [corner, ...s.lipL.slice().reverse().slice(1), [cx - 3, s.lipL[0]![1]]], false);
      g.closePath();
      g.filter = 'blur(3px)';
      g.fillStyle = p.lips;
      g.globalCompositeOperation = 'color';
      g.globalAlpha = p.lipstick;
      g.fill();
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = p.lipstick * 0.35;
      g.fill();
    });
  both(() => {
    if (p.shadow) glow(eyeX + eyeW * 0.14, eyeY - eyeW * 0.2, eyeW * 0.8, eyeW * 0.36, new THREE.Color(p.shadow), 0.5, 'multiply');
    g.lineCap = g.lineJoin = 'round';
    g.filter = 'blur(1.6px)';
    g.strokeStyle = rgb(new THREE.Color(she ? '#120907' : '#2a1610'), she ? 0.45 + 0.4 * p.liner : 0.5);
    g.lineWidth = eyeW * (she ? 0.045 + 0.04 * p.liner : 0.035);
    g.beginPath();
    curve(g, s.upper);
    if (she && p.liner > 0.5) g.lineTo(s.eyeOut[0] + eyeW * 0.12 * p.liner, s.eyeOut[1] - eyeW * 0.06 * p.liner);
    g.stroke();
    g.strokeStyle = rgb(new THREE.Color('#2a1410'), she ? 0.3 : 0.18);
    g.lineWidth = eyeW * 0.03;
    g.beginPath();
    curve(g, s.lower);
    g.stroke();
  });
  // brows: a drawing of single hairs, in the hair's colour
  const [b2, b] = canvas(256, 128), at = (p.brows ?? 1) - 1;
  b.drawImage(looks.brows, (at % 2) * 256, (at >> 1) * 128, 256, 128, 0, 0, 256, 128);
  const bi2 = b.getImageData(0, 0, 256, 128), bc3 = new THREE.Color(p.brow.color).convertLinearToSRGB();
  for (let i = 0; i < bi2.data.length; i += 4) { const a = bi2.data[i]!; bi2.data.set([bc3.r * 255, bc3.g * 255, bc3.b * 255, Math.min(255, a * p.brow.thick)], i); }
  b.putImageData(bi2, 0, 0);
  both(() => g.drawImage(b2, 512, 390));

  rg.fillStyle = '#9c9c9c';
  rg.fillRect(0, 0, 256, 256);
  const q = 256 / W;
  rg.filter = 'blur(3px)';
  rg.fillStyle = p.lipstick > 0.3 ? '#505050' : '#6c6c6c';
  rg.beginPath();
  rg.ellipse(cx * q, s.seam * q, (corner[0] - cx) * q, (s.lipL[0]![1] - s.lipU[0]![1]) * q * 0.5, 0, 0, 7);
  rg.fill();
  rg.filter = 'blur(9px)';
  rg.fillStyle = '#7e7e7e';
  rg.fillRect(cx * q - 7, (eyeY - eyeW) * q, 14, eyeW * 1.9 * q);
  rg.fillRect(cx * q - 40, (eyeY - eyeW * 2) * q, 80, eyeW * 0.8 * q);
  return { color: c, bump: bc, rough: rc };
}

/** One iris, unrolled: across = around the eye, down = from the pupil outwards. */
export function paintEye(color: string, style: Style, art?: HTMLImageElement) {
  const w = 512, h = 256, [c, g] = canvas(w, h), rnd = seeded(9), real = style === 'real';
  const iris = real ? 0.158 : 0.205, pupil = iris * (real ? 0.42 : 0.5); // share of the way to the back
  const col = new THREE.Color(color), light = col.clone().lerp(new THREE.Color('#ffe9c4'), real ? 0.28 : 0.45), dark = col.clone().multiplyScalar(0.25);
  const base = g.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#f6f1ec');
  base.addColorStop(0.35, real ? '#eee4de' : '#f7f3f0');
  base.addColorStop(0.6, '#d9a89c');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const I = iris * h, Q = pupil * h;
  const r = g.createLinearGradient(0, Q, 0, I);
  r.addColorStop(0, rgb(light));
  r.addColorStop(0.5, rgb(col));
  r.addColorStop(0.86, rgb(col.clone().multiplyScalar(0.7)));
  r.addColorStop(1, rgb(dark));
  g.fillStyle = r;
  g.fillRect(0, 0, w, I);
  for (let i = 0; i < (real ? 420 : 120); i++) {
    const x = rnd() * w;
    g.strokeStyle = rgb(rnd() < 0.55 ? light : dark, real ? 0.35 : 0.22);
    g.lineWidth = 0.8 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(x, Q + rnd() * 3);
    g.lineTo(x + (rnd() - 0.5) * 8, mix(Q, I, 0.45 + rnd() * 0.5));
    g.stroke();
  }
  if (art) {
    const [t, k] = canvas(w, 96);
    k.drawImage(art, 0, 0, w, 96);
    const im = k.getImageData(0, 0, w, 96), tone = col.clone().convertLinearToSRGB(), m = Math.max(tone.r, tone.g, tone.b);
    const f = clamp(0.75 / m, 1, 1.7); // eyes seen through the lids' shade need a little more light
    for (let i = 0; i < im.data.length; i += 4) { const v = (im.data[i]! / 255) ** 0.8 * 1.75 * f, y = (i / 4 / w) / 96; im.data.set([Math.min(255, tone.r * v * 255), Math.min(255, tone.g * v * 255), Math.min(255, tone.b * v * 255), 255 * smooth(clamp((1 - y) / 0.08))], i); }
    k.putImageData(im, 0, 0);
    g.drawImage(t, 0, 0, w, 96, 0, 0, w, I * 1.04);
  }
  // light gathers low in the iris, the lid shades the top
  const across = (a: string, b: string, y: number, hh: number) => {
    const f = g.createLinearGradient(0, 0, w, 0);
    f.addColorStop(0, a); f.addColorStop(0.5, a); f.addColorStop(0.75, b); f.addColorStop(1, a);
    g.fillStyle = f;
    g.fillRect(0, y, w, hh);
  };
  across('rgba(20,8,6,0)', 'rgba(24,12,10,.62)', 0, h);
  g.filter = 'blur(1.5px)';
  g.fillStyle = rgb(dark, 0.85);
  g.fillRect(-9, I - 2.5, w + 18, 4);
  g.filter = 'none';
  g.fillStyle = '#060304';
  if (!art) g.fillRect(0, 0, w, Q);
  return c;
}

/** Lashes: dark hairs on a clear ground, tips at the top. */
export function paintLashes(she: boolean, style: Style) {
  const w = 1024, h = 128, [c, g] = canvas(w, h), rnd = seeded(5), real = style === 'real';
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  g.strokeStyle = '#fff';
  const n = she ? (real ? 130 : 46) : 90;
  for (let i = 0; i < n; i++) {
    const x = ((i + rnd() * 0.7) / n) * w, len = h * (she ? 0.62 + 0.36 * rnd() : 0.3 + 0.3 * rnd()), lean = (rnd() - 0.35) * 26;
    for (let j = 0; j < 8; j++) {
      const a = j / 8, b = (j + 1) / 8, at = (k: number): [number, number] => [x + lean * k * k, h - k * len];
      g.lineWidth = (she ? (real ? 5.4 : 13) : 3.6) * (1 - a * 0.88);
      g.beginPath();
      g.moveTo(...at(a));
      g.lineTo(...at(b));
      g.stroke();
    }
  }
  if (she) {
    g.fillStyle = '#fff';
    g.fillRect(0, h - 14, w, 14);
  }
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, 3);
  return c;
}
