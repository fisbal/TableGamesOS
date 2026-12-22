/**
 * Sudoku, one player. Puzzles are made on the spot, always have exactly one
 * solution, and are graded by the reasoning they need, not only by their clues.
 */
import type { GameModule, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';

export type Level = 'easy' | 'medium' | 'hard' | 'expert';
export interface UHint {
  cell: number;
  value: number;
  /** why: 'box' | 'row' | 'col' only place left, 'single' only digit left, 'look' needs a chain of thought */
  why: string;
}
type Snap = { grid: number[]; notes: number[] };
export interface UState {
  pid: string;
  deal: number;
  level: Level;
  check: boolean;
  given: number[];
  solution: number[];
  grid: number[];
  notes: number[]; // bit masks
  past: Snap[];
  moves: number;
  hints: number;
  errors: number;
  hint: UHint | null;
}
export type UAction = { t: 'set'; cell: number; value: number } | { t: 'note'; cell: number; value: number } | { t: 'clear'; cell: number } | { t: 'undo' } | { t: 'hint' } | { t: 'restart' };
export interface UView {
  deal: number;
  level: Level;
  given: number[];
  grid: number[];
  notes: number[];
  wrong: number[]; // cells to show in red
  left: number[]; // how many of each digit remain, index 1..9
  moves: number;
  hints: number;
  errors: number;
  check: boolean;
  canUndo: boolean;
  hint: UHint | null;
  solo: { won: boolean; key: string; moves: number };
}

export const rowOf = (c: number) => Math.floor(c / 9);
export const colOf = (c: number) => c % 9;
export const boxOf = (c: number) => Math.floor(c / 27) * 3 + Math.floor((c % 9) / 3);
const cells = Array.from({ length: 81 }, (_, i) => i);
const UNITS: { kind: 'row' | 'col' | 'box'; cells: number[] }[] = [
  ...Array.from({ length: 9 }, (_, b) => ({ kind: 'box' as const, cells: cells.filter((c) => boxOf(c) === b) })),
  ...Array.from({ length: 9 }, (_, r) => ({ kind: 'row' as const, cells: cells.filter((c) => rowOf(c) === r) })),
  ...Array.from({ length: 9 }, (_, k) => ({ kind: 'col' as const, cells: cells.filter((c) => colOf(c) === k) })),
];
export const PEERS = cells.map((c) => cells.filter((d) => d !== c && (rowOf(c) === rowOf(d) || colOf(c) === colOf(d) || boxOf(c) === boxOf(d))));
const ALL = 0x3fe; // bits 1..9
const bits = (m: number) => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};
const low = (m: number) => 31 - Math.clz32(m & -m);

const masks = (g: number[]) => cells.map((c) => (g[c] ? 0 : PEERS[c].reduce((m, p) => (g[p] ? m & ~(1 << g[p]) : m), ALL)));

/** Counts solutions, up to `max`. With an rng, fills the grid in a random order. */
export function countSolutions(grid: number[], max = 2, rng?: Rng, out?: number[]): number {
  const g = grid.slice();
  let found = 0;
  const go = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestN = 10;
    for (let c = 0; c < 81; c++) {
      if (g[c]) continue;
      let m = ALL;
      for (const p of PEERS[c]) if (g[p]) m &= ~(1 << g[p]);
      const n = bits(m);
      if (n < bestN) {
        best = c;
        bestMask = m;
        bestN = n;
        if (n <= 1) break;
      }
    }
    if (best < 0) {
      found++;
      out?.splice(0, 81, ...g);
      return found >= max;
    }
    let vals = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((v) => bestMask & (1 << v));
    if (rng) vals = shuffle(vals, rng);
    for (const v of vals) {
      g[best] = v;
      if (go()) return true;
    }
    g[best] = 0;
    return false;
  };
  go();
  return found;
}

/** The next cell plain logic can fill. */
export function nextStep(g: number[], cand = masks(g), easyOnly = false): UHint | null {
  for (const u of UNITS)
    if (!easyOnly || u.kind === 'box')
      for (let v = 1; v <= 9; v++) {
        const at = u.cells.filter((c) => cand[c] & (1 << v));
        if (at.length === 1) return { cell: at[0], value: v, why: u.kind };
      }
  if (!easyOnly) for (const c of cells) if (cand[c] && bits(cand[c]) === 1) return { cell: c, value: low(cand[c]), why: 'single' };
  return null;
}

/** Removes candidates with locked digits and naked pairs. True when something changed. */
function prune(cand: number[]): boolean {
  let hit = false;
  const cut = (c: number, m: number) => {
    if (cand[c] & m) {
      cand[c] &= ~m;
      hit = true;
    }
  };
  for (const u of UNITS) {
    for (let v = 1; v <= 9; v++) {
      const at = u.cells.filter((c) => cand[c] & (1 << v));
      if (at.length < 2 || at.length > 3) continue;
      for (const w of UNITS) if (w !== u && at.every((c) => w.cells.includes(c))) for (const c of w.cells) if (!at.includes(c)) cut(c, 1 << v);
    }
    for (const a of u.cells)
      if (bits(cand[a]) === 2)
        for (const b of u.cells)
          if (b > a && cand[b] === cand[a]) {
            const m = cand[a];
            for (const c of u.cells) if (c !== a && c !== b) cut(c, m);
          }
  }
  return hit;
}

/** 1 box scanning, 2 singles everywhere, 3 pairs and locked digits, 4 beyond. */
export function grade(puzzle: number[]): number {
  const g = puzzle.slice();
  let level = 1;
  let cand = masks(g);
  while (g.some((v) => !v)) {
    let s = nextStep(g, cand, true);
    if (!s) {
      s = nextStep(g, cand);
      if (s) level = Math.max(level, 2);
    }
    if (!s) {
      if (!prune(cand)) return 4;
      level = Math.max(level, 3);
      continue;
    }
    g[s.cell] = s.value;
    cand[s.cell] = 0;
    for (const p of PEERS[s.cell]) cand[p] &= ~(1 << s.value);
  }
  return level;
}

const TARGET: Record<Level, { clues: number; min: number; max: number }> = {
  easy: { clues: 40, min: 1, max: 1 },
  medium: { clues: 32, min: 1, max: 2 },
  hard: { clues: 27, min: 3, max: 3 },
  expert: { clues: 24, min: 4, max: 4 },
};

export function makePuzzle(level: Level, rng: Rng): { given: number[]; solution: number[] } {
  const want = TARGET[level];
  let best: { given: number[]; solution: number[]; off: number } | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const solution: number[] = new Array(81).fill(0);
    countSolutions(solution, 1, rng, solution);
    const given = solution.slice();
    let clues = 81;
    // holes come in mirrored pairs, like printed puzzles
    for (const c of shuffle(cells.slice(0, 41), rng)) {
      if (clues <= want.clues) break;
      const d = 80 - c;
      const keep = [given[c], given[d]];
      given[c] = given[d] = 0;
      if (countSolutions(given) !== 1 || (want.max < 3 && grade(given) > want.max)) [given[c], given[d]] = keep;
      else clues -= c === d ? 1 : 2;
    }
    const got = grade(given);
    const off = got < want.min ? want.min - got : got > want.max ? got - want.max : 0;
    if (!best || off < best.off) best = { given, solution, off };
    if (!off) break;
  }
  return best!;
}

const isWon = (s: UState) => s.grid.every((v, i) => v === s.solution[i]);

export const sudoku: GameModule<UState, UAction, UView> = {
  id: 'sudoku',
  solo: true,
  minPlayers: 1,
  maxPlayers: 1,
  options: [
    { key: 'level', label: 'opt.level', choices: (['easy', 'medium', 'hard', 'expert'] as const).map((v) => ({ value: v, label: 'opt.level.' + v })), default: 'easy' },
    { key: 'check', label: 'opt.check', choices: [{ value: 'on', label: 'opt.check.on' }, { value: 'off', label: 'opt.check.off' }], default: 'on' },
  ],
  setup(players, options, rng) {
    const level = (options.level in TARGET ? options.level : 'easy') as Level;
    const { given, solution } = makePuzzle(level, rng);
    return { pid: players[0].id, deal: Math.floor(rng() * 1e9), level, check: options.check !== 'off', given, solution, grid: given.slice(), notes: new Array(81).fill(0), past: [], moves: 0, hints: 0, errors: 0, hint: null };
  },
  apply(s, pid, a) {
    const bad = { ok: false as const, error: 'err.badMove' };
    if (pid !== s.pid) return bad;
    if (isWon(s)) return { ok: false, error: 'err.gameOver' };
    const past = [...s.past.slice(-199), { grid: s.grid, notes: s.notes }];
    const put = (cell: number, value: number): Partial<UState> => {
      const grid = s.grid.slice();
      const notes = s.notes.slice();
      grid[cell] = value;
      notes[cell] = 0;
      if (value) for (const p of PEERS[cell]) notes[p] &= ~(1 << value);
      return { grid, notes, past, moves: s.moves + 1, hint: null };
    };
    if (a?.t === 'undo') {
      const p = s.past[s.past.length - 1];
      return p ? { ok: true, state: { ...s, ...p, past: s.past.slice(0, -1), hint: null } } : bad;
    }
    if (a?.t === 'restart') return { ok: true, state: { ...s, grid: s.given.slice(), notes: new Array(81).fill(0), past: [], moves: 0, hints: 0, errors: 0, hint: null, deal: s.deal + 1 } };
    if (a?.t === 'hint') {
      // a first tap points at the cell and says why; the next one fills it in
      if (s.hint) return { ok: true, state: { ...s, ...put(s.hint.cell, s.hint.value) } };
      const wrong = s.grid.findIndex((v, i) => v && v !== s.solution[i]);
      let hint: UHint | null = null;
      if (wrong >= 0) hint = { cell: wrong, value: 0, why: 'wrong' };
      else {
        hint = nextStep(s.grid);
        if (!hint) {
          const cand = masks(s.grid);
          const open = cells.filter((c) => !s.grid[c]).sort((x, y) => bits(cand[x]) - bits(cand[y]));
          hint = { cell: open[0], value: s.solution[open[0]], why: 'look' };
        }
      }
      return { ok: true, state: { ...s, hint, hints: s.hints + 1 } };
    }
    const cell = (a as { cell: number })?.cell;
    if (!Number.isInteger(cell) || cell < 0 || cell > 80 || s.given[cell]) return bad;
    if (a.t === 'clear') {
      if (!s.grid[cell] && !s.notes[cell]) return bad;
      return { ok: true, state: { ...s, ...put(cell, 0) } };
    }
    const v = (a as { value: number }).value;
    if (!Number.isInteger(v) || v < 1 || v > 9) return bad;
    if (a.t === 'note') {
      if (s.grid[cell]) return bad;
      const notes = s.notes.slice();
      notes[cell] ^= 1 << v;
      return { ok: true, state: { ...s, notes, past, hint: null } };
    }
    if (a.t === 'set') {
      if (s.grid[cell] === v) return { ok: true, state: { ...s, ...put(cell, 0) } };
      return { ok: true, state: { ...s, ...put(cell, v), errors: s.errors + (v === s.solution[cell] ? 0 : 1) } };
    }
    return bad;
  },
  view(s) {
    const clash = (c: number) => PEERS[c].some((p) => s.grid[p] === s.grid[c]);
    const full = s.grid.every(Boolean);
    const wrong = cells.filter((c) => s.grid[c] && !s.given[c] && (s.check || full ? s.grid[c] !== s.solution[c] : clash(c)));
    const left = Array.from({ length: 10 }, (_, v) => (v ? 9 - s.grid.filter((x) => x === v).length : 0));
    return {
      deal: s.deal,
      level: s.level,
      given: s.given,
      grid: s.grid,
      notes: s.notes,
      wrong,
      left,
      moves: s.moves,
      hints: s.hints,
      errors: s.check ? s.errors : 0,
      check: s.check,
      canUndo: s.past.length > 0 && !isWon(s),
      hint: s.hint,
      solo: { won: isWon(s), key: s.level, moves: s.moves },
    };
  },
  activePlayers: (s) => (isWon(s) ? [] : [s.pid]),
  result: (s) => (isWon(s) ? { winners: [s.pid] } : null),
};
