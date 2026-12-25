/**
 * Mahjong Solo: clear the board by matching free tiles, two by two.
 * Boards are dealt backwards from an empty table, so each one can be cleared.
 *
 * Levels: several boards are dealt and tried out by a player who takes pairs at
 * random. The kinder the level, the more often that player gets to the end. Hard
 * and Expert also limit the shuffles.
 */
import type { GameModule, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';
import { isLevel, puzzleLevel, type Level } from '../../shared/level';
import { BOARDS, type Pos } from './boards';

/** Face = kind * 4 + variant. Kinds: 0-8 circles, 9-17 bamboo, 18-26 characters,
 *  27-30 winds, 31-33 dragons, 34 flowers, 35 seasons. Only the last two have variants. */
export const kindOf = (face: number) => Math.floor(face / 4);

type Past = { t: 'pair'; a: number; b: number } | { t: 'mix'; pos: Pos[]; faces: number[] };
export interface MState {
  pid: string;
  deal: number;
  board: string;
  size: string;
  /** missing in games saved by older versions */
  level?: Level;
  startPos: Pos[];
  startFaces: number[];
  pos: Pos[];
  faces: number[];
  gone: boolean[];
  past: Past[];
  moves: number;
  mixes: number;
  hint: [number, number] | null;
}
export type MAction = { t: 'pair'; a: number; b: number } | { t: 'undo' } | { t: 'hint' } | { t: 'shuffle' } | { t: 'restart' };
export interface MTile {
  id: number;
  x: number;
  y: number;
  z: number;
  face: number | null; // null when completely covered
  free: boolean;
}
export interface MView {
  deal: number;
  board: string;
  tiles: MTile[];
  left: number;
  total: number;
  pairs: number; // pairs that can be taken now
  mixes: number;
  level: Level;
  /** shuffles left; null = as many as you like */
  mixesLeft: number | null;
  moves: number;
  canUndo: boolean;
  stuck: boolean;
  hint: [number, number] | null;
  solo: { won: boolean; key: string; moves: number };
}

export function freeTiles(pos: Pos[], gone: boolean[]): number[] {
  const at = new Map<string, number>();
  pos.forEach((p, i) => gone[i] || at.set(p.join(), i));
  const has = (x: number, y: number, z: number) => at.has(`${x},${y},${z}`);
  const out: number[] = [];
  pos.forEach(([x, y, z], i) => {
    if (gone[i]) return;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (has(x + dx, y + dy, z + 1)) return;
    const side = (sx: number) => has(sx, y - 1, z) || has(sx, y, z) || has(sx, y + 1, z);
    if (side(x - 2) && side(x + 2)) return;
    out.push(i);
  });
  return out;
}

/** Lays pairs of faces so that taking them back in reverse clears the board. */
export function layPairs(pos: Pos[], gone: boolean[], pairs: [number, number][], rng: Rng): number[] | null {
  for (let attempt = 0; attempt < 80; attempt++) {
    const g = gone.slice();
    const faces: number[] = new Array(pos.length).fill(-1);
    const deck = shuffle(pairs, rng);
    let ok = true;
    while (deck.length) {
      const free = freeTiles(pos, g);
      if (free.length < 2) {
        ok = false;
        break;
      }
      // tall piles go first most of the time, or the last tiles end up on top of each other
      const pool = shuffle(free, rng);
      if (rng() < 0.7) pool.sort((a, b) => pos[b][2] - pos[a][2]);
      const [a, b] = pool;
      const [fa, fb] = deck.pop()!;
      faces[a] = fa;
      faces[b] = fb;
      g[a] = g[b] = true;
    }
    if (ok) return faces;
  }
  return null;
}

function facePairs(n: number, rng: Rng): [number, number][] {
  const out: [number, number][] = [];
  for (const k of shuffle(Array.from({ length: 36 }, (_, i) => i), rng)) {
    const v = k >= 34 ? shuffle([0, 1, 2, 3], rng) : [0, 0, 0, 0];
    out.push([k * 4 + v[0], k * 4 + v[1]], [k * 4 + v[2], k * 4 + v[3]]);
  }
  return out.slice(0, n / 2);
}

const openPairs = (s: { pos: Pos[]; gone: boolean[]; faces: number[] }): [number, number][] => {
  const free = freeTiles(s.pos, s.gone);
  const out: [number, number][] = [];
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) if (kindOf(s.faces[free[i]]) === kindOf(s.faces[free[j]])) out.push([free[i], free[j]]);
  return out;
};

/** Looks for a full clearance; returns the first pair of one. */
function solve(s: MState, budget: number): [number, number] | null {
  const seen = new Set<string>();
  let nodes = 0;
  const go = (gone: boolean[], left: number): [number, number] | true | null => {
    if (!left) return true;
    if (nodes++ > budget) return null;
    const key = gone.map((x) => (x ? 1 : 0)).join('');
    if (seen.has(key)) return null;
    seen.add(key);
    const list = openPairs({ pos: s.pos, gone, faces: s.faces }).sort((p, q) => s.pos[q[0]][2] + s.pos[q[1]][2] - s.pos[p[0]][2] - s.pos[p[1]][2]);
    // when the last tiles of a kind are all free, taking them is always right
    const count = new Map<number, number>();
    gone.forEach((x, i) => x || count.set(kindOf(s.faces[i]), (count.get(kindOf(s.faces[i])) ?? 0) + 1));
    const sure = list.find(([a]) => count.get(kindOf(s.faces[a])) === 2);
    for (const p of sure ? [sure] : list) {
      const g = gone.slice();
      g[p[0]] = g[p[1]] = true;
      if (go(g, left - 2)) return p;
      if (nodes > budget) return null;
    }
    return null;
  };
  const r = go(s.gone, s.gone.filter((x) => !x).length);
  return r === true ? null : r;
}

function mix(s: MState, rng: Rng): MState {
  const live = s.pos.map((_, i) => i).filter((i) => !s.gone[i]);
  const byKind = new Map<number, number[]>();
  for (const i of live) byKind.set(kindOf(s.faces[i]), [...(byKind.get(kindOf(s.faces[i])) ?? []), s.faces[i]]);
  const pairs: [number, number][] = [];
  for (const fs of byKind.values()) for (let i = 0; i + 1 < fs.length; i += 2) pairs.push([fs[i], fs[i + 1]]);
  let pos = s.pos;
  let laid = layPairs(pos, s.gone, pairs, rng);
  if (!laid) {
    // what is left is stacked: spread it flat on the table
    pos = s.pos.slice();
    const cols = Math.min(6, live.length);
    live.forEach((i, k) => (pos[i] = [(k % cols) * 2, Math.floor(k / cols) * 2, 0]));
    laid = layPairs(pos, s.gone, pairs, rng)!;
  }
  const faces = s.faces.map((f, i) => (s.gone[i] ? f : laid![i]));
  return { ...s, pos, faces, past: [...s.past, { t: 'mix', pos: s.pos, faces: s.faces }], mixes: s.mixes + 1, hint: null };
}

const MIXES: Record<Level, number | null> = { easy: null, medium: null, hard: 2, expert: 0 };
const mixesLeft = (s: MState) => {
  const max = MIXES[s.level ?? 'medium'];
  return max === null ? null : Math.max(0, max - s.mixes);
};

/** How players who take pairs at random do: 2 when they always clear the board, less when tiles are left. */
export function kindness(pos: Pos[], faces: number[], rng: Rng, tries: number): number {
  let sum = 0;
  for (let k = 0; k < tries; k++) {
    const gone = pos.map(() => false);
    let left = pos.length;
    for (;;) {
      const open = new Map<number, number>();
      let took = false;
      for (const i of shuffle(freeTiles(pos, gone), rng)) {
        const kind = kindOf(faces[i]);
        const j = open.get(kind);
        if (j === undefined) open.set(kind, i);
        else {
          gone[i] = gone[j] = true;
          left -= 2;
          took = true;
          break;
        }
      }
      if (!took) break;
    }
    sum += left ? 1 - left / pos.length : 2;
  }
  return sum / tries;
}

function dealFor(level: Level, pos: Pos[], gone: boolean[], rng: Rng): number[] {
  const one = () => {
    for (;;) {
      const f = layPairs(pos, gone, facePairs(pos.length, rng), rng);
      if (f) return f;
    }
  };
  if (level === 'medium') return one();
  // enough tries to tell a kind board from a cruel one, few enough to deal at once on a phone
  const most = Math.min(18, Math.max(6, Math.round(850 / pos.length)));
  const deals = Array.from({ length: level === 'hard' ? Math.ceil(most / 3) : most }, one).map((f) => ({ f, k: kindness(pos, f, rng, 5) }));
  deals.sort((a, b) => a.k - b.k);
  return deals[level === 'easy' ? deals.length - 1 : 0].f;
}

const isWon = (s: MState) => s.gone.every(Boolean);

export const mahjong: GameModule<MState, MAction, MView> = {
  id: 'mahjong',
  solo: true,
  minPlayers: 1,
  maxPlayers: 1,
  options: [
    puzzleLevel,
    {
      key: 'size',
      label: 'opt.size',
      choices: [
        { value: 'easy', label: 'opt.size.easy' },
        { value: 'medium', label: 'opt.size.medium' },
        { value: 'wall', label: 'opt.size.wall' },
        { value: 'turtle', label: 'opt.size.turtle' },
      ],
      default: 'easy',
    },
  ],
  setup(players, options, rng) {
    const size = String(options.size ?? 'easy');
    const list = Object.entries(BOARDS).filter(([, b]) => b.size === size);
    const [board, { pos }] = (list.length ? list : Object.entries(BOARDS))[Math.floor(rng() * (list.length || 1))];
    const gone = pos.map(() => false);
    const level = isLevel(options.level) ? options.level : 'easy';
    const faces = dealFor(level, pos, gone, rng);
    return { pid: players[0].id, deal: Math.floor(rng() * 1e9), board, size, level, startPos: pos, startFaces: faces, pos, faces, gone, past: [], moves: 0, mixes: 0, hint: null };
  },
  apply(s, pid, a, rng) {
    const bad = { ok: false as const, error: 'err.badMove' };
    if (pid !== s.pid) return bad;
    if (isWon(s)) return { ok: false, error: 'err.gameOver' };
    switch (a?.t) {
      case 'pair': {
        const free = freeTiles(s.pos, s.gone);
        if (a.a === a.b || !free.includes(a.a) || !free.includes(a.b) || kindOf(s.faces[a.a]) !== kindOf(s.faces[a.b])) return bad;
        const gone = s.gone.slice();
        gone[a.a] = gone[a.b] = true;
        return { ok: true, state: { ...s, gone, past: [...s.past, { t: 'pair', a: a.a, b: a.b }], moves: s.moves + 1, hint: null } };
      }
      case 'undo': {
        const p = s.past[s.past.length - 1];
        if (!p) return bad;
        const past = s.past.slice(0, -1);
        if (p.t === 'mix') return { ok: true, state: { ...s, pos: p.pos, faces: p.faces, past, hint: null } };
        const gone = s.gone.slice();
        gone[p.a] = gone[p.b] = false;
        return { ok: true, state: { ...s, gone, past, hint: null } };
      }
      case 'hint': {
        const pair = solve(s, 250) ?? openPairs(s)[0];
        return pair ? { ok: true, state: { ...s, hint: pair } } : bad;
      }
      case 'shuffle':
        return mixesLeft(s) === 0 ? { ok: false, error: 'mahjong.err.noMix' } : { ok: true, state: mix(s, rng) };
      case 'restart':
        return { ok: true, state: { ...s, pos: s.startPos, faces: s.startFaces, gone: s.gone.map(() => false), past: [], moves: 0, mixes: 0, hint: null, deal: s.deal + 1 } };
    }
    return bad;
  },
  view(s) {
    const free = new Set(freeTiles(s.pos, s.gone));
    const cover = new Set<string>();
    s.pos.forEach(([x, y, z], i) => {
      if (!s.gone[i]) for (const dx of [0, 1]) for (const dy of [0, 1]) for (let k = 0; k < z; k++) cover.add(`${x + dx},${y + dy},${k}`);
    });
    const hidden = ([x, y, z]: Pos) => [0, 1].every((dx) => [0, 1].every((dy) => cover.has(`${x + dx},${y + dy},${z}`)));
    const tiles = s.pos.map((p, id) => ({ id, x: p[0], y: p[1], z: p[2], face: hidden(p) ? null : s.faces[id], free: free.has(id) })).filter((t) => !s.gone[t.id]);
    const pairs = openPairs(s).length;
    return {
      deal: s.deal,
      board: s.board,
      tiles,
      left: tiles.length,
      total: s.pos.length,
      pairs,
      mixes: s.mixes,
      level: s.level ?? 'medium',
      mixesLeft: mixesLeft(s),
      moves: s.moves,
      canUndo: s.past.length > 0 && !isWon(s),
      stuck: !pairs && tiles.length > 0,
      hint: s.hint,
      solo: { won: isWon(s), key: (s.level ?? 'medium') === 'medium' ? s.size : s.size + '.' + s.level, moves: s.moves },
    };
  },
  activePlayers: (s) => (isWon(s) ? [] : [s.pid]),
  result: (s) => (isWon(s) ? { winners: [s.pid] } : null),
};
