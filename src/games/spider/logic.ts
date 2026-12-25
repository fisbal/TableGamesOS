/**
 * Spider, one player: ten columns, two decks, build King-to-Ace runs of one
 * suit. Same card values and slots as Solitaire.
 */
import type { GameModule, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';
import { isLevel, LEVELS, puzzleLevel, type Level } from '../../shared/level';
import { rankOf, suitOf, type Faces } from '../klondike/logic';

export interface SCore {
  stock: number[]; // dealt ten at a time from the end
  tab: number[][];
  down: number[];
  done: number[][]; // finished runs, king first
  score: number;
}
export type SHint = { t: 'move'; uid: number; to: number; /** only there to be able to deal */ fill?: boolean } | { t: 'deal' } | { t: 'undo' };
export interface SState {
  pid: string;
  deal: number;
  cards: number[];
  suits: number;
  start: SCore;
  core: SCore;
  past: SCore[];
  moves: number;
  hint: SHint | null;
  /** following hints that fill empty columns before a deal: do not empty them again */
  filling: boolean;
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

/** How promising a position looks: turned cards, suited links and empty columns count. */
function rate(c: SCore, f: Faces): number {
  let v = c.done.length * 200;
  for (let i = 0; i < 10; i++) {
    const t = c.tab[i];
    if (!t.length) {
      v += 8;
      continue;
    }
    v -= c.down[i] * 20 + (c.down[i] ? 4 : 0);
    let run = 0;
    for (let j = c.down[i] + 1; j < t.length; j++) {
      const hi = f[t[j - 1]]!;
      const lo = f[t[j]]!;
      const next = rankOf(hi) === rankOf(lo) + 1;
      run = next && suitOf(hi) === suitOf(lo) ? run + 1 : 0;
      // long runs are worth more than several short ones
      v += run ? 4 + run : next ? 1 : -5;
    }
  }
  return v;
}

type SMove = { from: number; n: number; to: number };
function legal(c: SCore, f: Faces): SMove[] {
  const out: SMove[] = [];
  const hole = c.tab.findIndex((t) => !t.length);
  for (let from = 0; from < 10; from++)
    for (let n = runLength(c, f, from); n >= 1; n--)
      for (let to = 0; to < 10; to++) {
        // all empty columns are alike, and moving a whole column to one changes nothing
        if (!c.tab[to].length && (to !== hole || n === c.tab[from].length)) continue;
        if (canMove(c, f, from, n, to)) out.push({ from, n, to });
      }
  return out;
}
function doMove(s: SCore, f: Faces, { from, n, to }: SMove): SCore {
  const c = clone(s);
  const src = c.tab[from];
  c.tab[to].push(...src.splice(src.length - n, n));
  return settle(c, f);
}
const facedown = (c: SCore) => c.down.reduce((a, b) => a + b, 0);

/**
 * Looks a few moves ahead for a better position and gives the first step
 * towards it, or null. It stops at each card that turns over, so it never
 * uses a card the player cannot see. Positions already played are skipped, so
 * following the hints cannot go round in circles.
 */
export function bestMove(start: SCore, f: Faces, past: SCore[] = [], far = 5, wide = 40): SMove | null {
  const hidden = facedown(start);
  let top = rate(start, f) + 0.5;
  let best: SMove | null = null;
  const seen = new Set([start, ...past].map((c) => c.tab.join('|')));
  let level: { c: SCore; first: SMove | null; v: number }[] = [{ c: start, first: null, v: 0 }];
  for (let depth = 1; depth <= far && level.length; depth++) {
    const next: typeof level = [];
    for (const { c, first } of level)
      for (const m of legal(c, f)) {
        const n = doMove(c, f, m);
        const key = n.tab.join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        const v = rate(n, f);
        if (v - depth * 0.1 > top) {
          top = v - depth * 0.1;
          best = first ?? m;
        }
        if (facedown(n) === hidden) next.push({ c: n, first: first ?? m, v });
      }
    level = next.sort((a, b) => b.v - a.v).slice(0, wide);
  }
  return best;
}

/** The level is the number of suits: more suits, fewer runs that move together. */
const SUITS: Record<Level, number> = { easy: 1, medium: 2, hard: 3, expert: 4 };
export const levelOf = (suits: number) => LEVELS[suits - 1] ?? 'easy';

export const spider: GameModule<SState, SAction, SView> = {
  id: 'spider',
  solo: true,
  minPlayers: 1,
  maxPlayers: 1,
  options: [
    puzzleLevel,
  ],
  setup(players, options, rng: Rng) {
    const suits = SUITS[isLevel(options.level) ? options.level : 'easy'];
    const deck = Array.from({ length: 104 }, (_, i) => (Math.floor(i / 13) % suits) * 13 + (i % 13));
    const cards = shuffle(deck, rng);
    let u = 0;
    const tab = Array.from({ length: 10 }, (_, i) => Array.from({ length: i < 4 ? 6 : 5 }, () => u++));
    const start: SCore = { stock: Array.from({ length: 50 }, (_, i) => 103 - i), tab, down: tab.map((t) => t.length - 1), done: [], score: 500 };
    return { pid: players[0].id, deal: Math.floor(rng() * 1e9), cards, suits, start, core: start, past: [], moves: 0, hint: null, filling: false };
  },
  apply(s, pid, a) {
    const bad = { ok: false as const, error: 'err.badMove' };
    if (pid !== s.pid) return bad;
    if (isWon(s.core)) return { ok: false, error: 'err.gameOver' };
    const next = (core: SCore, filling = false): { ok: true; state: SState } => {
      core.score = Math.max(0, core.score - 1);
      return { ok: true, state: { ...s, core: settle(core, s.cards), past: [...s.past.slice(-299), s.core], moves: s.moves + 1, hint: null, filling } };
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
        const h = s.hint;
        const asHinted = h?.t === 'move' && !!h.fill && h.to === to && s.core.tab[from][s.core.tab[from].length - n] === h.uid;
        return next(doMove(s.core, s.cards, { from, n, to }), asHinted);
      }
      case 'undo': {
        if (!s.past.length) return bad;
        const prev = s.past[s.past.length - 1];
        return { ok: true, state: { ...s, core: { ...prev, score: Math.max(0, prev.score - 1) }, past: s.past.slice(0, -1), moves: s.moves + 1, hint: null, filling: false } };
      }
      case 'restart':
        return { ok: true, state: { ...s, core: s.start, past: [], moves: 0, hint: null, filling: false, deal: s.deal + 1 } };
      case 'hint': {
        const show = (m: SMove) => ({ t: 'move' as const, uid: s.core.tab[m.from][s.core.tab[m.from].length - m.n], to: m.to });
        const plan = (c: SCore, past: SCore[]) => bestMove(c, s.cards, past) ?? bestMove(c, s.cards, past, 12, 60);
        const m = s.filling ? null : plan(s.core, s.past);
        // cards are waiting but a column is empty: fill it with as little as possible
        const fill = legal(s.core, s.cards).filter((x) => !s.core.tab[x.to].length).sort((x, y) => x.n - y.n)[0];
        const hint: SHint = m ? show(m) : canDeal(s.core) ? { t: 'deal' } : s.core.stock.length && fill ? { ...show(fill), fill: true } : { t: 'undo' };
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
      level: levelOf(s.suits),
      moves: s.moves,
      canUndo: s.past.length > 0 && !won,
      canDeal: canDeal(s.core),
      stuck: !won && !s.core.stock.length && !legal(s.core, s.cards).length,
      hint: s.hint,
      solo: { won, key: 'suits' + s.suits, moves: s.moves, score: s.core.score },
    };
  },
  activePlayers: (s) => (isWon(s.core) ? [] : [s.pid]),
  result: (s) => (isWon(s.core) ? { winners: [s.pid] } : null),
};

