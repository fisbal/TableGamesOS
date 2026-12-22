/**
 * Spider, one player: ten columns, two decks, build King-to-Ace runs of one
 * suit. Same card values and slots as Solitaire.
 */
import type { GameModule, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';
import { rankOf, suitOf, type Faces } from '../klondike/logic';

export interface SCore {
  stock: number[]; // dealt ten at a time from the end
  tab: number[][];
  down: number[];
  done: number[][]; // finished runs, king first
  score: number;
}
export type SHint = { t: 'move'; uid: number; to: number } | { t: 'deal' } | { t: 'undo' };
export interface SState {
  pid: string;
  deal: number;
  cards: number[];
  suits: 1 | 2 | 4;
  start: SCore;
  core: SCore;
  past: SCore[];
  moves: number;
  hint: SHint | null;
}
export type SAction = { t: 'deal' } | { t: 'move'; from: number; n: number; to: number } | { t: 'undo' } | { t: 'hint' } | { t: 'restart' };
export interface SView {
  deal: number;
  faces: Faces;
  core: SCore;
  suits: number;
  moves: number;
  canUndo: boolean;
  canDeal: boolean;
  stuck: boolean;
  hint: SHint | null;
  solo: { won: boolean; key: string; moves: number; score: number };
}

const clone = (c: SCore): SCore => ({ ...c, stock: c.stock.slice(), tab: c.tab.map((t) => t.slice()), down: c.down.slice(), done: c.done.slice() });
const isWon = (c: SCore) => c.done.length === 8;

/** Cards at the end of a column that follow each other in one suit. */
export function runLength(c: SCore, f: Faces, i: number): number {
  const t = c.tab[i];
  if (!t.length) return 0;
  let n = 1;
  while (t.length - n > c.down[i]) {
    const lo = f[t[t.length - n]]!;
    const hi = f[t[t.length - n - 1]]!;
    if (suitOf(lo) !== suitOf(hi) || rankOf(hi) !== rankOf(lo) + 1) break;
    n++;
  }
  return n;
}

export function canMove(c: SCore, f: Faces, from: number, n: number, to: number): boolean {
  if (from === to || !c.tab[from] || !c.tab[to] || !Number.isInteger(n) || n < 1 || n > runLength(c, f, from)) return false;
  const dst = c.tab[to];
  if (!dst.length) return true;
  return rankOf(f[dst[dst.length - 1]]!) === rankOf(f[c.tab[from][c.tab[from].length - n]]!) + 1;
}

/** Turns the new top card and lifts away any finished run. */
function settle(c: SCore, f: Faces): SCore {
  for (let i = 0; i < 10; i++) {
    const t = c.tab[i];
    const fix = () => {
      if (t.length && c.down[i] >= t.length) c.down[i] = t.length - 1;
    };
    fix();
    if (t.length && rankOf(f[t[t.length - 1]]!) === 0 && runLength(c, f, i) === 13) {
      c.done.push(t.splice(t.length - 13, 13));
      c.score += 100;
      fix();
    }
  }
  return c;
}

export const canDeal = (c: SCore) => c.stock.length > 0 && (c.tab.every((t) => t.length) || c.tab.reduce((n, t) => n + t.length, 0) < 10);

export function locate(c: SCore, uid: number): { from: number; n: number } | null {
  for (let i = 0; i < 10; i++) {
    const at = c.tab[i].indexOf(uid);
    if (at >= c.down[i]) return { from: i, n: c.tab[i].length - at };
  }
  return null;
}

/** How good it is to put a run there: same suit first, then any, then an empty column. */
function worth(c: SCore, f: Faces, from: number, n: number, to: number): number {
  const src = c.tab[from];
  const dst = c.tab[to];
  const head = f[src[src.length - n]]!;
  const all = n === src.length;
  if (!dst.length) return all ? -1 : 1;
  const same = suitOf(f[dst[dst.length - 1]]!) === suitOf(head);
  return same ? 10 + runLength(c, f, to) : 4;
}

export function tapMove(c: SCore, f: Faces, uid: number): { from: number; n: number; to: number } | null {
  const l = locate(c, uid);
  if (!l) return null;
  let best: number | null = null;
  let score = 0;
  for (let to = 0; to < 10; to++) {
    if (!canMove(c, f, l.from, l.n, to)) continue;
    const w = worth(c, f, l.from, l.n, to);
    if (w > score) {
      score = w;
      best = to;
    }
  }
  return best === null ? null : { ...l, to: best };
}

export function bestMove(c: SCore, f: Faces): { from: number; n: number; to: number } | null {
  let best: { from: number; n: number; to: number } | null = null;
  let score = 0;
  for (let from = 0; from < 10; from++) {
    const run = runLength(c, f, from);
    for (let n = 1; n <= run; n++) {
      const src = c.tab[from];
      const under = src.length - n - 1;
      const reveals = under >= 0 && under < c.down[from];
      const empties = n === src.length;
      for (let to = 0; to < 10; to++) {
        if (!canMove(c, f, from, n, to)) continue;
        const head = f[src[src.length - n]]!;
        const dst = c.tab[to];
        const same = dst.length > 0 && suitOf(f[dst[dst.length - 1]]!) === suitOf(head);
        const wasOn = under >= c.down[from] && under >= 0 ? f[src[under]]! : null;
        const alreadyFits = wasOn !== null && rankOf(wasOn) === rankOf(head) + 1;
        let w = 0;
        if (dst.length) {
          if (n < run) {
            // splitting a suited run only pays when it makes a longer one
            if (same && runLength(c, f, to) + n > run) w = 6;
          } else if (same) w = 20 + n + runLength(c, f, to);
          else if (!alreadyFits) w = 8 - n / 20;
          if (w && reveals) w += 6 - c.down[from] / 2;
          if (w && empties) w += 7;
        } else if (n === run && !empties) w = reveals ? 5 : alreadyFits ? 0 : 1;
        if (w > score) {
          score = w;
          best = { from, n, to };
        }
      }
    }
  }
  return best;
}

export const spider: GameModule<SState, SAction, SView> = {
  id: 'spider',
  solo: true,
  minPlayers: 1,
  maxPlayers: 1,
  options: [
    {
      key: 'suits',
      label: 'opt.suits',
      choices: [
        { value: 1, label: 'opt.suits.1' },
        { value: 2, label: 'opt.suits.2' },
        { value: 4, label: 'opt.suits.4' },
      ],
      default: 1,
    },
  ],
  setup(players, options, rng: Rng) {
    const suits = options.suits === 4 ? 4 : options.suits === 2 ? 2 : 1;
    const deck = Array.from({ length: 104 }, (_, i) => (Math.floor(i / 13) % suits) * 13 + (i % 13));
    const cards = shuffle(deck, rng);
    let u = 0;
    const tab = Array.from({ length: 10 }, (_, i) => Array.from({ length: i < 4 ? 6 : 5 }, () => u++));
    const start: SCore = { stock: Array.from({ length: 50 }, (_, i) => 103 - i), tab, down: tab.map((t) => t.length - 1), done: [], score: 500 };
    return { pid: players[0].id, deal: Math.floor(rng() * 1e9), cards, suits, start, core: start, past: [], moves: 0, hint: null };
  },
  apply(s, pid, a) {
    const bad = { ok: false as const, error: 'err.badMove' };
    if (pid !== s.pid) return bad;
    if (isWon(s.core)) return { ok: false, error: 'err.gameOver' };
    const next = (core: SCore): { ok: true; state: SState } => {
      core.score = Math.max(0, core.score - 1);
      return { ok: true, state: { ...s, core: settle(core, s.cards), past: [...s.past.slice(-299), s.core], moves: s.moves + 1, hint: null } };
    };
    switch (a?.t) {
      case 'deal': {
        if (!s.core.stock.length) return bad;
        if (!canDeal(s.core)) return { ok: false, error: 'spider.err.empty' };
        const c = clone(s.core);
        for (let i = 0; i < 10; i++) c.tab[i].push(c.stock.pop()!);
        return next(c);
      }
      case 'move': {
        const { from, n, to } = a;
        if (!canMove(s.core, s.cards, from, n, to)) return bad;
        const c = clone(s.core);
        const src = c.tab[from];
        c.tab[to].push(...src.splice(src.length - n, n));
        return next(c);
      }
      case 'undo': {
        if (!s.past.length) return bad;
        const prev = s.past[s.past.length - 1];
        return { ok: true, state: { ...s, core: { ...prev, score: Math.max(0, prev.score - 1) }, past: s.past.slice(0, -1), moves: s.moves + 1, hint: null } };
      }
      case 'restart':
        return { ok: true, state: { ...s, core: s.start, past: [], moves: 0, hint: null, deal: s.deal + 1 } };
      case 'hint': {
        const m = bestMove(s.core, s.cards);
        const t = m && s.core.tab[m.from];
        const hint: SHint = m && t ? { t: 'move', uid: t[t.length - m.n], to: m.to } : canDeal(s.core) ? { t: 'deal' } : anyMove(s.core, s.cards) ?? { t: 'undo' };
        return { ok: true, state: { ...s, hint } };
      }
    }
    return bad;
  },
  view(s) {
    const open = new Set<number>([...s.core.done.flat(), ...s.core.tab.flatMap((t, i) => t.slice(s.core.down[i]))]);
    const won = isWon(s.core);
    return {
      deal: s.deal,
      faces: s.cards.map((v, u) => (open.has(u) ? v : null)),
      core: s.core,
      suits: s.suits,
      moves: s.moves,
      canUndo: s.past.length > 0 && !won,
      canDeal: canDeal(s.core),
      stuck: !won && !s.core.stock.length && !bestMove(s.core, s.cards) && !anyMove(s.core, s.cards),
      hint: s.hint,
      solo: { won, key: 'suits' + s.suits, moves: s.moves, score: s.core.score },
    };
  },
  activePlayers: (s) => (isWon(s.core) ? [] : [s.pid]),
  result: (s) => (isWon(s.core) ? { winners: [s.pid] } : null),
};

/** Any legal move that is not shuffling a whole column into an empty one. */
function anyMove(c: SCore, f: Faces): SHint | null {
  for (let from = 0; from < 10; from++)
    for (let n = runLength(c, f, from); n >= 1; n--)
      for (let to = 0; to < 10; to++)
        if (canMove(c, f, from, n, to) && (c.tab[to].length || n < c.tab[from].length)) return { t: 'move', uid: c.tab[from][c.tab[from].length - n], to };
  return null;
}
