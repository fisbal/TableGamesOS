/**
 * Wood Blocks, one player: drop wooden pieces on the board; full lines
 * (and full squares on the 9 × 9 board) clear away. The game ends when none
 * of the pieces in hand fits.
 *
 * Levels change how often big pieces come and how many moves can be taken
 * back. On Expert nothing makes sure that the three pieces fit.
 */
import type { GameModule, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';
import { isLevel, LEVELS, puzzleLevel, type Level } from '../../shared/level';

export interface Piece {
  id: number;
  shape: number;
  wood: number; // 1..5, which wood it is cut from
}
interface Snap {
  grid: number[];
  hand: (Piece | null)[];
  score: number;
  streak: number;
  cleared: number;
}
export interface BState extends Snap {
  pid: string;
  deal: number;
  size: 8 | 9;
  /** missing in games saved by older versions */
  level?: Level;
  seq: number;
  past: Snap | null;
  undos: number;
  moves: number;
  /** last move, for the animation */
  last: { cells: number[]; cleared: number[]; gain: number; streak: number } | null;
  hint: { slot: number; cell: number } | null;
}
export type BAction = { t: 'place'; slot: number; cell: number } | { t: 'undo' } | { t: 'hint' };
export interface BView extends Omit<Snap, never> {
  deal: number;
  size: 8 | 9;
  level: Level;
  undos: number;
  canUndo: boolean;
  moves: number;
  fits: boolean[];
  last: BState['last'];
  hint: BState['hint'];
  over: boolean;
  solo: { won: boolean; key: string; score: number; moves: number };
}

const base: string[][] = [
  ['X'],
  ['XX'],
  ['XXX'],
  ['XXXX'],
  ['XXXXX'],
  ['XX', 'XX'],
  ['XXX', 'XXX'],
  ['XXX', 'XXX', 'XXX'],
  ['X.', 'XX'],
  ['X.', 'X.', 'XX'],
  ['.X', '.X', 'XX'],
  ['X..', 'X..', 'XXX'],
  ['XXX', '.X.'],
  ['XX.', '.XX'],
  ['.XX', 'XX.'],
  ['X.', '.X'],
  ['XXX', '.X.', '.X.'],
  ['.X.', 'XXX', '.X.'],
];
const WEIGHT = [2, 3, 4, 3, 2, 5, 2, 1, 5, 3, 3, 2, 3, 2, 2, 2, 1, 1];

const turn = (s: string[]) => Array.from({ length: s[0].length }, (_, c) => s.map((r) => r[c]).reverse().join(''));

export interface Shape {
  w: number;
  h: number;
  cells: [number, number][]; // row, col
}
/** Every piece in every rotation. */
export const SHAPES: Shape[] = [];
/** Piece numbers, each as often as it should come up. */
const BAGS: Record<Level, number[]> = { easy: [], medium: [], hard: [], expert: [] };
/** A piece of n blocks comes up this many times as often as on Medium. */
const LEAN: Record<Level, (n: number) => number> = {
  easy: (n) => (n <= 3 ? 1.6 : n === 4 ? 1 : 0.35),
  medium: () => 1,
  hard: (n) => (n <= 2 ? 0.5 : n <= 4 ? 1 : 2),
  expert: (n) => (n <= 2 ? 0.25 : n <= 4 ? 1 : 2.5),
};
const UNDOS: Record<Level, number> = { easy: 5, medium: 3, hard: 1, expert: 0 };
base.forEach((b, i) => {
  const seen = new Set<string>();
  let s = b;
  const ids: number[] = [];
  for (let k = 0; k < 4; k++, s = turn(s)) {
    if (seen.has(s.join('/'))) continue;
    seen.add(s.join('/'));
    ids.push(SHAPES.length);
    SHAPES.push({ w: s[0].length, h: s.length, cells: s.flatMap((r, y) => [...r].flatMap((ch, x) => (ch === 'X' ? [[y, x] as [number, number]] : []))) });
  }
  const size = SHAPES[ids[0]].cells.length;
  for (const l of LEVELS) for (let n = 0; n < (WEIGHT[i] * 20 * LEAN[l](size)) / ids.length; n++) BAGS[l].push(...ids);
});

export function cellsAt(size: number, shape: number, cell: number): number[] | null {
  const s = SHAPES[shape];
  const r = Math.floor(cell / size);
  const c = cell % size;
  if (r + s.h > size || c + s.w > size) return null;
  return s.cells.map(([y, x]) => (r + y) * size + c + x);
}
export function canPlace(grid: number[], size: number, shape: number, cell: number): boolean {
  if (!Number.isInteger(cell) || cell < 0 || cell >= size * size) return false;
  const at = cellsAt(size, shape, cell);
  return !!at && at.every((i) => !grid[i]);
}

const GROUPS: Record<number, number[][]> = {};
for (const n of [8, 9]) {
  const idx = Array.from({ length: n * n }, (_, i) => i);
  GROUPS[n] = [
    ...Array.from({ length: n }, (_, r) => idx.filter((i) => Math.floor(i / n) === r)),
    ...Array.from({ length: n }, (_, c) => idx.filter((i) => i % n === c)),
    ...(n === 9 ? Array.from({ length: 9 }, (_, b) => idx.filter((i) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3) === b)) : []),
  ];
}
/** Groups that would be full once these cells are filled. */
export function fullGroups(grid: number[], size: number, extra: number[] = []): number[][] {
  const e = new Set(extra);
  return GROUPS[size].filter((g) => g.every((i) => grid[i] || e.has(i)));
}

function drop(grid: number[], size: number, p: { shape: number; wood: number }, cell: number) {
  const at = cellsAt(size, p.shape, cell)!;
  const g = grid.slice();
  for (const i of at) g[i] = p.wood;
  const groups = fullGroups(g, size);
  const cleared = [...new Set(groups.flat())];
  for (const i of cleared) g[i] = 0;
  return { grid: g, at, groups: groups.length, cleared };
}

const spots = (grid: number[], size: number, shape: number) => {
  const out: number[] = [];
  for (let i = 0; i < size * size; i++) if (canPlace(grid, size, shape, i)) out.push(i);
  return out;
};

/** Can all these pieces go down, in some order? Gives up (true) past a budget. */
function allFit(grid: number[], size: number, shapes: number[], budget: { n: number }): boolean {
  if (!shapes.length) return true;
  for (let k = 0; k < shapes.length; k++) {
    if (shapes.indexOf(shapes[k]) < k) continue;
    const rest = shapes.filter((_, i) => i !== k);
    for (const c of spots(grid, size, shapes[k])) {
      if (budget.n-- < 0) return false;
      if (allFit(drop(grid, size, { shape: shapes[k], wood: 1 }, c).grid, size, rest, budget)) return true;
    }
  }
  return false;
}

/** Three new pieces, chosen (except on Expert) so that there is a way to play all three. */
function newHand(grid: number[], size: number, seq: number, rng: Rng, level: Level): Piece[] {
  const bag = BAGS[level];
  const pick = () => [0, 1, 2].map(() => bag[Math.floor(rng() * bag.length)]);
  let shapes = pick();
  for (let i = 0; level !== 'expert' && i < 40 && !allFit(grid, size, shapes, { n: 600 }); i++) shapes = pick();
  const woods = shuffle([1, 2, 3, 4, 5], rng);
  return shapes.map((shape, i) => ({ id: seq + i, shape, wood: woods[i] }));
}

const isOver = (s: Snap & { size: number }) => s.hand.every((p) => !p || !spots(s.grid, s.size, p.shape).length);

export const blocks: GameModule<BState, BAction, BView> = {
  id: 'blocks',
  solo: true,
  minPlayers: 1,
  maxPlayers: 1,
  options: [puzzleLevel, { key: 'size', label: 'opt.size', choices: [{ value: 9, label: 'opt.size.9' }, { value: 8, label: 'opt.size.8' }], default: 9 }],
  setup(players, options, rng) {
    const size = options.size === 8 ? 8 : 9;
    const level = isLevel(options.level) ? options.level : 'easy';
    const grid = new Array(size * size).fill(0);
    return { pid: players[0].id, deal: Math.floor(rng() * 1e9), size, level, grid, hand: newHand(grid, size, 1, rng, level), seq: 4, score: 0, streak: 0, cleared: 0, past: null, undos: UNDOS[level], moves: 0, last: null, hint: null };
  },
  apply(s, pid, a, rng) {
    const bad = { ok: false as const, error: 'err.badMove' };
    if (pid !== s.pid) return bad;
    if (a?.t === 'undo') {
      if (!s.past || !s.undos) return bad;
      return { ok: true, state: { ...s, ...s.past, past: null, undos: s.undos - 1, last: null, hint: null } };
    }
    if (isOver(s)) return { ok: false, error: 'err.gameOver' };
    if (a?.t === 'hint') {
      let best: { slot: number; cell: number } | null = null;
      let top = -1e9;
      s.hand.forEach((p, slot) => {
        if (!p) return;
        for (const cell of spots(s.grid, s.size, p.shape)) {
          const d = drop(s.grid, s.size, p, cell);
          const w = rate(d.grid, s.size) + d.groups * 14 + SHAPES[p.shape].cells.length;
          if (w > top) {
            top = w;
            best = { slot, cell };
          }
        }
      });
      return best ? { ok: true, state: { ...s, hint: best } } : bad;
    }
    if (a?.t !== 'place') return bad;
    const p = s.hand[a.slot];
    if (!p || !canPlace(s.grid, s.size, p.shape, a.cell)) return bad;
    const d = drop(s.grid, s.size, p, a.cell);
    const streak = d.groups ? s.streak + 1 : 0;
    // one point a block; clears pay more together, and more when they follow each other
    const gain = d.at.length + (d.groups ? 18 * d.groups * ((d.groups + 1) / 2) + 10 * (streak - 1) : 0);
    let hand = s.hand.map((x, i) => (i === a.slot ? null : x));
    let seq = s.seq;
    if (hand.every((x) => !x)) {
      hand = newHand(d.grid, s.size, seq, rng, s.level ?? 'medium');
      seq += 3;
    }
    const past: Snap = { grid: s.grid, hand: s.hand, score: s.score, streak: s.streak, cleared: s.cleared };
    return {
      ok: true,
      state: { ...s, grid: d.grid, hand, seq, score: s.score + gain, streak, cleared: s.cleared + d.groups, past, moves: s.moves + 1, hint: null, last: { cells: d.at, cleared: d.cleared, gain, streak } },
    };
  },
  view(s) {
    const over = isOver(s);
    return {
      deal: s.deal,
      size: s.size,
      level: s.level ?? 'medium',
      grid: s.grid,
      hand: s.hand,
      score: s.score,
      streak: s.streak,
      cleared: s.cleared,
      undos: s.undos,
      canUndo: !!s.past && s.undos > 0,
      moves: s.moves,
      fits: s.hand.map((p) => !!p && spots(s.grid, s.size, p.shape).length > 0),
      last: s.last,
      hint: s.hint,
      over,
      solo: { won: false, key: 'size' + s.size + ((s.level ?? 'medium') === 'medium' ? '' : '.' + s.level), score: s.score, moves: s.moves },
    };
  },
  activePlayers: (s) => (isOver(s) ? [] : [s.pid]),
  result: (s) => (isOver(s) ? { winners: [] } : null),
};

/** A tidy board has few edges between filled and empty cells. */
function rate(grid: number[], size: number): number {
  let edges = 0;
  let filled = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) filled++;
    if (i % size < size - 1 && !grid[i] !== !grid[i + 1]) edges++;
    if (i + size < grid.length && !grid[i] !== !grid[i + size]) edges++;
  }
  return -edges * 1.5 - filled;
}
