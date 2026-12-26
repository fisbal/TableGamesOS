/**
 * Where everything lies on the Petits Chevaux board, for any number of arms (units = one square).
 * x = right, z = towards the player looking at it. `seat` is the arm drawn at the bottom.
 * Play goes clockwise: out of the stable beside an arm, down that arm's side, up the side of the next one.
 */
import { perArm, sideOf, STEPS, lapOf } from '../../../games/chevaux/logic';

export type P2 = { x: number; z: number };

export interface Layout {
  arms: number;
  /** distance from the middle to the end of an arm, and to the inner corners (along the arm) */
  tip: number;
  corner: number;
  /** how far apart the steps are */
  step: number;
  /** middle and radius of a stable */
  paddock: { r: number; size: number };
  /** half the width of the playing surface; round boards use it as their radius */
  half: number;
  square: boolean;
  /** outward direction of an arm, and the sideways direction play leaves it by */
  out(arm: number): P2;
  side(arm: number): P2;
  cell(cell: number): P2;
  stair(arm: number, k: number): P2;
  stable(arm: number): P2;
  slot(arm: number, i: number, n: number): P2;
  /** a horse's place: `at` as in the game's logic, on the track or the staircase */
  spot(arm: number, at: number): P2;
}

export function layout(arms: number, seat = 0): Layout {
  const a = sideOf(arms), per = perArm(arms), lap = lapOf(arms);
  const turn = (Math.PI * 2) / arms;
  const corner = 1 / Math.tan(turn / 2);
  // where many arms meet, the first squares after an inner corner move out until they do not touch
  const first = Math.max(1, 0.9 / (2 * Math.sin(turn / 2)));
  const along = (k: number) => corner + (k ? first + k - 1 : 0);
  const tip = along(a);
  const inner = Math.max(1, 0.64 / (2 * Math.sin(turn / 2)));
  const step = (tip - inner) / STEPS;
  const size = arms === 4 ? 2.35 : arms === 5 ? 1.35 : arms === 6 ? 1.2 : 0.98;

  const phi = (arm: number) => -(arm - seat) * turn;
  const out = (arm: number): P2 => ({ x: Math.sin(phi(arm)), z: Math.cos(phi(arm)) });
  const side = (arm: number): P2 => ({ x: -Math.cos(phi(arm)), z: Math.sin(phi(arm)) });
  const on = (arm: number, rho: number, lat: number): P2 => {
    const u = out(arm), v = side(arm);
    return { x: u.x * rho + v.x * lat, z: u.z * rho + v.z * lat };
  };

  // the stable sits between two arms, as close to the middle as it fits
  const gap = (r: number) => {
    const rho = r * Math.cos(turn / 2), lat = r * Math.sin(turn / 2);
    return Math.hypot(Math.max(0, rho - tip - 0.5), Math.max(0, lat - 1.5));
  };
  let r = 2;
  while (gap(r) < size + 0.12) r += 0.02;
  if (arms === 4) r = 4.5 * Math.SQRT2;
  const square = arms === 4;
  const half = square ? tip + 0.72 : Math.max(tip + 0.5, r + size) + 0.22;

  const cell = (n: number): P2 => {
    const c = ((n % lap) + lap) % lap;
    const arm = Math.floor(c / per), k = c % per;
    if (k < a) return on(arm, along(a - k), 1);
    if (k === a) return on(arm, corner, 1);
    if (k <= 2 * a) return on(arm + 1, along(k - a), -1);
    return on(arm + 1, tip, 0);
  };
  const stair = (arm: number, k: number) => on(arm, tip - k * step, 0);
  const stable = (arm: number): P2 => {
    const p = phi(arm) - turn / 2;
    return { x: Math.sin(p) * r, z: Math.cos(p) * r };
  };
  const slot = (arm: number, i: number, n: number): P2 => {
    const c = stable(arm);
    if (n === 1) return c;
    const p = phi(arm) - turn / 2;
    const d = size * (n === 2 ? 0.44 : 0.5);
    const ang = n === 2 ? p + Math.PI / 2 + i * Math.PI : p + (i * Math.PI * 2) / n + (n === 4 ? Math.PI / 4 : 0);
    return { x: c.x + Math.sin(ang) * d, z: c.z + Math.cos(ang) * d };
  };
  return {
    arms, tip, corner, step, half, square, out, side, cell, stair, stable, slot,
    paddock: { r, size },
    spot: (arm, at) => (at < lap ? cell(arm * per + at) : stair(arm, at - lap + 1)),
  };
}

/** Height of the top of step `k` (0 = the board). */
export const riseOf = (k: number) => (k <= 0 ? 0 : 0.03 + k * 0.055);
/** Width of a step at a distance from the middle: narrower where many staircases meet. */
export const stairWidth = (arms: number, rho: number) => Math.min(0.86, 2 * rho * Math.tan(Math.PI / arms) * 0.94);
