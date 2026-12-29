/**
 * Table effects for Finalo: sparks, shock waves and big signs drawn over the
 * game. Purely visual: nothing here can be tapped or holds up a move.
 * One canvas for all particles, removed when the last one fades.
 */
import { sfx } from '../../sound/sound';
import { writeDrawn } from '../../ui/icons';

const COLOURS = ['#ff6d86', '#ffc14d', '#35d3d0', '#a68bff'];
export const GOLD = ['#fff3c4', '#f6dc86', '#d8ae3c', '#ffb84d'];
export const paint = (c: number) => (c < 0 ? COLOURS : [COLOURS[c]!, COLOURS[c]!, '#fff6df']);

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
type Box = { x: number; y: number; w: number; h: number };
export function boxOf(el: Element | null | undefined): Box | null {
  const r = el?.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } : null;
}

interface Bit { x: number; y: number; vx: number; vy: number; g: number; drag: number; life: number; age: number; size: number; spin: number; a: number; colour: string; shape: number }
let bits: Bit[] = [];
let canvas: HTMLCanvasElement | null = null;
let last = 0;

function frame(now: number) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d')!;
  const dt = Math.min(0.04, (now - last) / 1000);
  last = now;
  const r = canvas.width / innerWidth;
  ctx.setTransform(r, 0, 0, r, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  bits = bits.filter((b) => (b.age += dt) < b.life);
  for (const b of bits) {
    if (b.age < 0) continue;
    b.vx *= 1 - b.drag * dt;
    b.vy = b.vy * (1 - b.drag * dt) + b.g * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.a += b.spin * dt;
    const k = 1 - b.age / b.life;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 2);
    ctx.translate(b.x, b.y);
    ctx.rotate(b.a);
    ctx.fillStyle = b.colour;
    const s = b.size * (0.5 + k * 0.5);
    ctx.beginPath();
    if (b.shape === 0) ctx.arc(0, 0, s * 0.5, 0, 7);
    else if (b.shape === 1) {
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.28, -s * 0.28);
      ctx.lineTo(s, 0);
      ctx.lineTo(s * 0.28, s * 0.28);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.28, s * 0.28);
      ctx.lineTo(-s, 0);
      ctx.lineTo(-s * 0.28, -s * 0.28);
    } else ctx.rect(-s * 0.5, -s * 0.3 * Math.abs(Math.cos(b.a * 1.7)), s, s * 0.6 * Math.abs(Math.cos(b.a * 1.7)) + 1);
    ctx.fill();
    ctx.restore();
  }
  if (bits.length) requestAnimationFrame(frame);
  else {
    canvas.remove();
    canvas = null;
  }
}

function add(list: Bit[]) {
  if (calm() || document.hidden) return;
  bits.push(...list);
  if (bits.length > 700) bits = bits.slice(-700);
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.className = 'fo-fx';
  const r = Math.min(2, devicePixelRatio || 1);
  canvas.width = innerWidth * r;
  canvas.height = innerHeight * r;
  document.body.appendChild(canvas);
  last = performance.now();
  requestAnimationFrame(frame);
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Sparks flying out in every direction. */
export function burst(at: Box | null, colours: string[], n = 26, power = 1, wait = 0) {
  if (!at) return;
  add(
    Array.from({ length: n }, () => {
      const a = rnd(0, Math.PI * 2);
      const v = rnd(120, 460) * power;
      return { x: at.x + Math.cos(a) * at.w * 0.3, y: at.y + Math.sin(a) * at.h * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 260, drag: 2.6, life: rnd(0.5, 1.05), age: -wait / 1000, size: rnd(4, 11) * Math.sqrt(power), spin: rnd(-6, 6), a, colour: colours[Math.floor(Math.random() * colours.length)]!, shape: Math.random() < 0.55 ? 1 : 0 };
    }),
  );
}
/** Paper and stars thrown up, falling slowly. */
export function fountain(at: Box | null, colours: string[], n = 110) {
  sfx('pop', { gap: 400 });
  if (!at) return;
  add(
    Array.from({ length: n }, () => {
      const a = -Math.PI / 2 + rnd(-0.85, 0.85);
      const v = rnd(380, 980);
      return { x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 720, drag: 0.9, life: rnd(1.4, 2.5), age: -rnd(0, 0.35), size: rnd(7, 14), spin: rnd(-8, 8), a, colour: colours[Math.floor(Math.random() * colours.length)]!, shape: Math.random() < 0.65 ? 2 : 1 };
    }),
  );
}

function overlay(cls: string, at: Box, html = ''): HTMLElement {
  const el = document.createElement('div');
  el.className = 'fo-over ' + cls;
  el.style.left = at.x + 'px';
  el.style.top = at.y + 'px';
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}
function run(el: HTMLElement, frames: Keyframe[], ms: number, wait = 0, easing = 'cubic-bezier(.2,.8,.2,1)') {
  const a = el.animate(frames, { duration: ms, delay: wait, easing, fill: 'both' });
  a.onfinish = a.oncancel = () => el.remove();
  setTimeout(() => el.remove(), ms + wait + 500);
}

/** A ring of light that spreads over the felt. */
export function wave(at: Box | null, colour: string, size = 1, wait = 0) {
  if (!at || calm()) return;
  const el = overlay('fo-wave', at);
  el.style.setProperty('--c', colour);
  run(el, [{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 0.95 }, { transform: `translate(-50%,-50%) scale(${2.4 * size})`, opacity: 0 }], 750, wait);
}
/** Golden rays turning behind a player. */
export function rays(at: Box | null, wait = 0) {
  sfx('shine', { wait, gap: 500 });
  if (!at || calm()) return;
  const el = overlay('fo-rays', at);
  run(el, [{ transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1) rotate(50deg)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-50%) scale(1.15) rotate(150deg)', opacity: 0 }], 1500, wait, 'ease-out');
}

const SIGNS = {
  pause: '<svg viewBox="0 0 40 40"><rect x="9" y="7" width="8" height="26" rx="3"/><rect x="23" y="7" width="8" height="26" rx="3"/></svg>',
  turn: '<svg viewBox="0 0 100 100"><path d="M50 12a38 38 0 0 1 36 26" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round"/><path d="M96 33L88 56 72 38z"/><path d="M50 88a38 38 0 0 1-36-26" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round"/><path d="M4 67l8-23 16 18z"/></svg>',
};
/** A big sign over the table: Pause drops on the skipped player, the U-turn spins the way play now goes. */
export function sign(kind: keyof typeof SIGNS, at: Box | null, dir = 1, wait = 0) {
  sfx('whoosh', { wait });
  if (!at || calm()) return;
  const el = overlay('fo-sign is-' + kind, at, SIGNS[kind]);
  if (kind === 'turn') {
    if (dir < 0) (el.firstElementChild as HTMLElement).style.transform = 'scaleX(-1)';
    run(el, [{ transform: `translate(-50%,-50%) scale(.3) rotate(${-200 * dir}deg)`, opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.1) rotate(0deg)', opacity: 1, offset: 0.4 }, { transform: `translate(-50%,-50%) scale(1.35) rotate(${260 * dir}deg)`, opacity: 0 }], 1150, wait, 'ease-in-out');
  } else run(el, [{ transform: 'translate(-50%,-50%) scale(3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(.92)', opacity: 1, offset: 0.28 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-50%) scale(.8)', opacity: 0 }], 1150, wait);
}
/** "+4" slams on the table; `sound` = what it sounds like. */
export function slam(text: string, at: Box | null, colour: string, wait = 0, sound = 'slam') {
  sfx(sound, { wait: wait + 110 });
  if (!at || calm()) return;
  const el = overlay('fo-slam', at);
  writeDrawn(el, text);
  // a long word must fit the phone
  if (text.length > 5) el.style.fontSize = `min(110px, ${Math.round(140 / text.length)}vw)`;
  el.style.setProperty('--c', colour);
  run(el, [{ transform: 'translate(-50%,-50%) scale(4.5) rotate(-14deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1) rotate(-6deg)', opacity: 1, offset: 0.24 }, { transform: 'translate(-50%,-50%) scale(1.06) rotate(-6deg)', opacity: 1, offset: 0.62 }, { transform: 'translate(-50%,-90%) scale(.8) rotate(-6deg)', opacity: 0 }], 1050, wait);
}
/** The table shakes under a heavy card. */
export function shake(el: Element | null, force = 1, wait = 0) {
  sfx('thud', { wait, vol: Math.min(1, 0.35 + force * 0.4) });
  if (!el || calm()) return;
  const p = [0, -9, 8, -6, 5, -3, 2, 0].map((d, i) => ({ transform: `translate(${d * force}px, ${(i % 2 ? 4 : -3) * force * (1 - i / 7)}px)` }));
  el.animate(p, { duration: 420, delay: wait, easing: 'linear' });
}
/** Hit reaction on one player's place. */
export function jolt(el: Element | null, wait = 0) {
  if (!el || calm()) return;
  el.animate([{ transform: 'none' }, { transform: 'scale(.93) rotate(-2deg)', filter: 'brightness(1.8)' }, { transform: 'scale(1.04) rotate(1.500deg)' }, { transform: 'none' }], { duration: 380, delay: wait });
}
