/**
 * Five dances everybody knows, as social dance styles: written here from the steps, not copied from anybody's choreography.
 * `b` counts beats. A dance only says where the hips, feet and hands go; the figure does the rest.
 */
import * as THREE from 'three';
import { clamp, mix, smooth } from '../podium/kit';
import type { Figure } from './figure';

export const DANCES = ['shake', 'twist', 'disco', 'robot', 'salsa'] as const;
export type DanceName = (typeof DANCES)[number];
/** seconds per beat (about 128 a minute), and beats per show */
export const BEAT = 0.47, BEATS = 12;
/** The same show picks the same dance on every device. */
export function pickDance(key: string | number): DanceName {
  let h = 7;
  for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return DANCES[((h ^ (h >>> 15)) >>> 0) % DANCES.length]!;
}

type P3 = [number, number, number];
interface Hand { to: P3; fingers: P3; elbow: P3; palm: P3 | null; bent?: P3 }
const wave = (x: number) => Math.sin(x * Math.PI * 2);
const lerp = (a: P3, b: P3, k: number): P3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const flip = (p: P3): P3 => [-p[0], p[1], p[2]];
const mirror = (h: Hand): Hand => ({ to: flip(h.to), fingers: flip(h.fingers), elbow: flip(h.elbow), palm: h.palm && flip(h.palm), bent: h.bent });
const HIP: Hand = { to: [0.225, 0.93, 0], fingers: [-0.6, -0.5, 0.6], elbow: [1, 0.1, -0.35], palm: null, bent: [0.12, 0.2, 0] };

/** Poses the figure for this moment; `k` = how much of the dance (0..1). Returns how far the whole body turns. */
export function dance(f: Figure, name: DanceName, b: number, k: number): number {
  const S = f.sway, L = f.feet.Left, R = f.feet.Right, at = f.shift;
  const add = (n: keyof typeof S, x: number, y: number, z: number) => {
    S[n].x += x * k;
    S[n].y += y * k;
    S[n].z += z * k;
  };
  for (const o of [L, R]) o.x = o.y = o.z = o.yaw = o.pitch = 0;
  at.set(0, 0, 0);
  f.plant = k;
  let yaw = 0;
  let left = HIP, right = mirror(HIP);

  if (name === 'shake') {
    // shake your body: the shoulders shiver, the hips answer on every beat
    const side = wave(b / 2), fast = wave(b * 2), low = 0.5 - 0.5 * Math.cos((b / 8) * Math.PI * 2);
    at.set(0.075 * side, -0.05 - 0.09 * low - 0.022 * Math.cos(b * Math.PI * 2), 0);
    add('Hips', 0.06, 0.12 * side, 0.2 * side);
    add('Spine', 0.1 * low, 0.1 * fast, -0.16 * side);
    add('Spine1', -0.06, 0.26 * fast, -0.06 * side + 0.03 * fast);
    add('Head', -0.1 * low, -0.2 * fast + 0.1 * side, 0.1 * side);
    L.x = 0.07;
    R.x = -0.07;
    L.yaw = 0.15;
    R.yaw = -0.15;
    L.pitch = 0.38 * Math.max(0, -side);
    R.pitch = 0.38 * Math.max(0, side);
    const arm = (s: number): Hand => ({ to: [0.4 + 0.02 * s * fast, 1.17 - 0.1 * low + 0.05 * side * s, 0.2 + 0.055 * fast * s], fingers: [0.35, 0.75, 0.6], elbow: [1, -0.5, -0.5], palm: [-0.2, -0.5, 1], bent: [0.25, 0.35, 0.1] });
    left = arm(1);
    right = mirror(arm(-1));
  } else if (name === 'twist') {
    // the twist: on the balls of the feet, hips against shoulders, down to the floor and up again
    const tw = wave(b / 2), low = smooth(0.5 - 0.5 * Math.cos((b / 6) * Math.PI * 2));
    at.set(0.03 * tw, -0.05 - 0.2 * low, -0.03 * low);
    add('Hips', 0.05 + 0.1 * low, 0.5 * tw, 0.05 * tw);
    add('Spine', 0.1 * low, -0.45 * tw, -0.05 * tw);
    add('Spine1', 0, -0.4 * tw, 0);
    add('Head', -0.16 * low, 0.3 * tw, 0.08 * tw);
    L.x = 0.03;
    R.x = -0.03;
    L.yaw = R.yaw = 0.62 * tw;
    L.pitch = 0.32 + 0.2 * low;
    R.pitch = 0.32 + 0.2 * low;
    const arm = (s: number): Hand => ({ to: [0.27 - 0.1 * s * tw, 1.08 + 0.05 * s * tw, 0.27 - 0.16 * s * tw], fingers: [-0.25, 0.35, 1], elbow: [1, -0.6, -0.4], palm: [-1, -0.2, 0], bent: [0.75, 0.8, 0.5] });
    left = arm(1);
    right = mirror(arm(-1));
  } else if (name === 'disco') {
    // disco: the finger points to the sky, then down across the body, with a push of the hip
    const turn = Math.floor(b / 6) % 2, q = turn ? 1 : -1;
    const up = smooth(clamp(0.5 + 0.95 * Math.cos(b * Math.PI))), low = 1 - up;
    const bounce = 0.02 * Math.cos(b * Math.PI * 2);
    at.set(q * (-0.09 * up + 0.06 * low), -0.045 - 0.03 * low - bounce, 0);
    add('Hips', 0, q * 0.12 * (up - low), q * (-0.18 * up + 0.12 * low));
    add('Spine', 0.08 * low - 0.06 * up, q * (0.12 * up - 0.3 * low), q * (0.16 * up - 0.12 * low));
    add('Spine1', -0.06 * up, q * -0.12 * low, q * 0.08 * up);
    add('Head', -0.2 * up + 0.14 * low, q * (0.32 * up - 0.25 * low), q * 0.08 * up);
    L.x = 0.09;
    R.x = -0.09;
    L.yaw = 0.25;
    R.yaw = -0.25;
    (q > 0 ? L : R).pitch = 0.5 * up;
    (q > 0 ? R : L).pitch = 0.3 * low;
    const high: Hand = { to: lerp([-0.27, 1.02, 0.29], [0.5, 1.72, 0.12], up), fingers: lerp([-0.9, -0.3, 0.35], [0.5, 1, 0.05], up), elbow: [1, -0.1, -0.1], palm: [0, 0, 1], bent: [0, 1, 0.9] };
    // on its way it passes in front of the chest
    high.to[2] += 0.16 * Math.sin(up * Math.PI);
    if (turn) left = high;
    else right = mirror(high);
    yaw = q * -0.18;
  } else if (name === 'robot') {
    // the robot: one stiff move per beat, then nothing moves
    const i = Math.floor(b), t = clamp((b - i) / 0.26), snap = 1 - (1 - t) ** 3 * Math.cos(t * 5);
    const pick = (v: number[]) => mix(v[(i + v.length - 1) % v.length]!, v[i % v.length]!, snap);
    const UP: Hand = { to: [0.4, 1.36, 0.16], fingers: [0, 1, 0.1], elbow: [1, 0, -0.1], palm: [-1, 0, 0], bent: [-0.12, -0.13, 0] };
    const FRONT: Hand = { to: [0.27, 1.0, 0.33], fingers: [0, 0.02, 1], elbow: [0.6, -1, -0.6], palm: [-1, 0, 0], bent: [-0.12, -0.13, 0] };
    const DOWN: Hand = { to: [0.42, 0.9, 0.08], fingers: [0, -1, 0.1], elbow: [1, 0.3, -0.1], palm: [0, 0, -1], bent: [-0.12, -0.13, 0] };
    const seqL = [FRONT, UP, UP, DOWN, FRONT, FRONT, DOWN, UP], seqR = [FRONT, DOWN, UP, UP, DOWN, FRONT, UP, DOWN];
    const move = (v: Hand[]): Hand => {
      const p = v[(i + 7) % 8]!, n = v[i % 8]!;
      return { to: lerp(p.to, n.to, snap), fingers: lerp(p.fingers, n.fingers, snap), elbow: lerp(p.elbow, n.elbow, snap), palm: lerp(p.palm!, n.palm!, snap), bent: n.bent };
    };
    left = move(seqL);
    right = mirror(move(seqR));
    const turn = pick([0, 0.42, 0.42, -0.42, -0.42, 0, 0.3, -0.3]);
    at.set(0, pick([-0.03, -0.09, -0.03, -0.09]), 0);
    add('Hips', 0, turn * 0.4, 0);
    add('Spine', pick([0, 0.16, 0, 0.1, 0, 0.2, 0, 0]), turn * 0.6, pick([0, 0.12, 0, -0.12, 0, 0, 0.12, -0.12]));
    add('Head', 0, pick([0.45, -0.3, -0.45, 0.45, 0.1, -0.45, 0.4, 0]), pick([0, 0.14, -0.14, 0, 0.14, 0, -0.14, 0]));
    const foot = Math.sin(t * Math.PI) * 0.06;
    (i % 2 ? L : R).y = foot;
    L.x = 0.05;
    R.x = -0.05;
  } else {
    // salsa: forward, replace, close, wait; back, replace, close, wait; the hips follow the weight
    const n = ((b % 8) + 8) % 8, go = (from: number) => smooth(clamp((n - from) / 0.55));
    const fwd = go(0) - go(2), back = go(4) - go(6);
    const air = (from: number) => Math.sin(clamp((n - from) / 0.55) * Math.PI) * 0.045;
    // 1 left, 2 right, 3 left, 4 wait, 5 right, 6 left, 7 right, 8 wait
    const seq = [1, -1, 1, 1, -1, 1, -1, -1], i = Math.floor(n), w = mix(seq[(i + 7) % 8]!, seq[i]!, smooth(clamp((n - i) / 0.7)));
    L.z = 0.21 * fwd;
    L.y = air(0) + air(2);
    R.z = -0.21 * back;
    R.y = air(4) + air(6);
    L.pitch = 0.3 * clamp(-w);
    R.pitch = 0.3 * clamp(w);
    L.yaw = 0.1;
    R.yaw = -0.1;
    at.set(0.075 * w, -0.045 - 0.015 * Math.abs(w), 0.1 * fwd - 0.1 * back);
    add('Hips', 0.04, 0.2 * w, 0.22 * w);
    add('Spine', 0, -0.2 * w, -0.2 * w);
    add('Spine1', -0.06, -0.12 * w, -0.04 * w);
    add('Head', 0, 0.12 * w, 0.06 * w);
    const roll = b * Math.PI, arm = (s: number): Hand => ({ to: [0.36, 1.1 + 0.05 * Math.sin(roll + s), 0.25 + 0.09 * Math.cos(roll) * s], fingers: [-0.15, 0.5, 1], elbow: [1, -0.6, -0.5], palm: [-1, -0.35, 0], bent: [0.55, 0.65, 0.35] });
    left = arm(1);
    right = mirror(arm(-1));
    // now and then a hand goes over the head
    const high = smooth(clamp(Math.sin((b / 8) * Math.PI * 2 - 1.2) * 1.6));
    right.to = lerp(right.to, [-0.34 + 0.07 * Math.cos(roll), 1.86, 0.06 + 0.07 * Math.sin(roll)], high);
    right.fingers = lerp(right.fingers, [0.25, 1, 0], high);
    right.palm = lerp(right.palm!, [0, 0, 1], high);
    right.bent = lerp(right.bent!, [-0.05, 0, 0], high);
    yaw = 0.45 * wave(b / 16 + 0.02);
  }

  for (const [side, h] of [['Left', left], ['Right', right]] as const) {
    const o = f.arms[side], from = o.w;
    o.w = Math.max(k, from * (1 - k));
    v.set(h.to[0] + at.x, h.to[1] + at.y, h.to[2] + at.z);
    from > 0.01 ? o.to.lerp(v, k) : o.to.copy(v);
    o.fingers.lerp(v.set(...h.fingers), from > 0.01 ? k : 1).normalize();
    o.elbow.lerp(v.set(...h.elbow), from > 0.01 ? k : 1).normalize();
    f.palm[side] = h.palm && k > 0.3 ? new THREE.Vector3(...h.palm) : null;
    f.fingers[side] = lerp(f.fingers[side], h.bent ?? [0, 0, 0], k);
  }
  return yaw * k;
}
const v = new THREE.Vector3();
