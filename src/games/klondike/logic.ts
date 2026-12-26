/**
 * Solitaire (Klondike), one player. Cards are values 0..51 (suit * 13 + rank,
 * suits ♠♥♣♦, ace = 0) and piles hold card *slots* (uids), so a face-down
 * card can be animated without telling the page which card it is.
 *
 * Levels: Easy turns one card and deals gentle games, Medium turns one card,
 * Hard turns three, Expert turns three and allows only three trips through the stock.
 */
import type { GameModule, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';
import { isLevel, puzzleLevel, type Level } from '../../shared/level';

export interface Core {
  stock: number[]; // last = top
  waste: number[]; // last = top
  found: number[][]; // one pile per suit
  tab: number[][];
  down: number[]; // face-down cards at the bottom of each column
  /** how many more times the stock can be turned over; missing = as often as you like */
  again?: number;
}
export type Faces = (number | null)[];
/** Piles: 'w' waste, 'f0'..'f3' foundations, 't0'..'t6' columns. */
export interface Move {
  from: string;
  n: number;
  to: string;
}
export type Hint = { t: 'move'; uid: number; to: string } | { t: 'draw' } | { t: 'undo' };
export interface KState {
  pid: string;
  deal: number;
  cards: number[];
  level: Level;
  draw: 1 | 3;
  sure: boolean; // a winning line was found for this deal
  start: Core;
  core: Core;
  past: Core[];
  moves: number;
  hint: Hint | null;
  auto: boolean;
}
export type KAction = { t: 'draw' } | ({ t: 'move' } & Move) | { t: 'undo' } | { t: 'hint' } | { t: 'restart' } | { t: 'auto' };
export interface KView {
  deal: number;
  faces: Faces;
  core: Core;
  level: Level;
  draw: 1 | 3;
  sure: boolean;
  moves: number;
  canUndo: boolean;
  canAuto: boolean;
  auto: boolean;
  stuck: boolean;
  hint: Hint | null;
  solo: { won: boolean; key: string; moves: number };
}

export const suitOf = (v: number) => Math.floor(v / 13);
export const rankOf = (v: number) => v % 13;
export const isRed = (v: number) => suitOf(v) % 2 === 1;
const top = (p: number[]) => p[p.length - 1];
const clone = (c: Core): Core => ({ stock: c.stock.slice(), waste: c.waste.slice(), found: c.found.map((x) => x.slice()), tab: c.tab.map((x) => x.slice()), down: c.down.slice(), ...(c.again === undefined ? {} : { again: c.again }) });
const isWon = (c: Core) => c.found.every((f) => f.length === 13);

/** The stock is empty and may not be turned over again. */
export const stockDone = (c: Core) => !c.stock.length && (!c.waste.length || c.again === 0);

export function dealCore(): Core {
  const tab: number[][] = [];
  let u = 0;
  for (let i = 0; i < 7; i++) tab.push(Array.from({ length: i + 1 }, () => u++));
  return { stock: Array.from({ length: 24 }, (_, i) => 51 - i), waste: [], found: [[], [], [], []], tab, down: [0, 1, 2, 3, 4, 5, 6] };
}

const pileOf = (c: Core, id: string) => (id === 'w' ? c.waste : id[0] === 'f' ? c.found[+id[1]] : c.tab[+id[1]]);

export function canMove(c: Core, f: Faces, m: Move): boolean {
  if (m.from === m.to || m.n < 1 || !/^(w|f[0-3]|t[0-6])$/.test(m.from) || !/^(f[0-3]|t[0-6])$/.test(m.to)) return false;
  const src = pileOf(c, m.from);
  if (src.length < m.n || (m.from[0] !== 't' && m.n > 1)) return false;
  if (m.from[0] === 't' && src.length - m.n < c.down[+m.from[1]]) return false;
  const v = f[src[src.length - m.n]];
  if (v == null) return false;
  const dst = pileOf(c, m.to);
  if (m.to[0] === 'f') return m.n === 1 && suitOf(v) === +m.to[1] && rankOf(v) === dst.length;
  if (!dst.length) return rankOf(v) === 12;
  const d = f[top(dst)]!;
  return isRed(d) !== isRed(v) && rankOf(d) === rankOf(v) + 1;
}

function doMove(c: Core, m: Move): Core {
  const n = clone(c);
  const src = pileOf(n, m.from);
  pileOf(n, m.to).push(...src.splice(src.length - m.n, m.n));
  if (m.from[0] === 't') {
    const i = +m.from[1];
    if (n.down[i] >= src.length) n.down[i] = Math.max(0, src.length - 1);
  }
  return n;
}

function doDraw(c: Core, k: number): Core {
  const n = clone(c);
  if (!n.stock.length) {
    if (n.again !== undefined) n.again--;
    n.stock = n.waste.reverse();
    n.waste = [];
  } else for (let i = 0; i < k && n.stock.length; i++) n.waste.push(n.stock.pop()!);
  return n;
}

/** Where a card is, and how many cards move with it. */
export function locate(c: Core, uid: number): { from: string; n: number } | null {
  if (top(c.waste) === uid) return { from: 'w', n: 1 };
  for (let i = 0; i < 4; i++) if (top(c.found[i]) === uid) return { from: 'f' + i, n: 1 };
  for (let i = 0; i < 7; i++) {
    const at = c.tab[i].indexOf(uid);
    if (at >= c.down[i]) return { from: 't' + i, n: c.tab[i].length - at };
  }
  return null;
}

/** One tap: the most useful place this card (and those on it) can go. */
export function tapMove(c: Core, f: Faces, uid: number): Move | null {
  const l = locate(c, uid);
  if (!l) return null;
  const v = f[uid];
  if (v == null) return null;
  const tries = l.from[0] === 'f' ? [] : ['f' + suitOf(v)];
  const cols = [0, 1, 2, 3, 4, 5, 6].map((i) => 't' + i);
  tries.push(...cols.filter((t) => c.tab[+t[1]].length), ...cols.filter((t) => !c.tab[+t[1]].length));
  for (const to of tries) {
    // a king already alone on an empty column gains nothing by moving
    if (l.from[0] === 't' && !pileOf(c, to).length && to[0] === 't' && l.n === c.tab[+l.from[1]].length) continue;
    if (canMove(c, f, { ...l, to })) return { ...l, to };
  }
  return null;
}

/* ------------------------------------------------------------- solver */

type SMove = Move & { draws: number };

/** Every waste card reachable by turning the stock, with the position it leaves. */
function talon(c: Core, k: number): { core: Core; draws: number }[] {
  const out: { core: Core; draws: number }[] = [];
  const seen = new Set<number>();
  let cur = c;
  for (let d = 0; d < 60; d++) {
    const u = top(cur.waste);
    if (u !== undefined && !seen.has(u)) {
      seen.add(u);
      out.push({ core: cur, draws: d });
    } else if (u !== undefined && d > cur.stock.length + cur.waste.length + 2) break;
    if (stockDone(cur)) break;
    cur = doDraw(cur, k);
  }
  return out;
}

const safe = (c: Core, v: number) => {
  const r = rankOf(v);
  const s = suitOf(v) % 2 === 1 ? [0, 2] : [1, 3];
  return r <= 1 || s.every((x) => c.found[x].length >= r);
};

function usefulMoves(c: Core, f: Faces, k: number): SMove[] {
  const out: (SMove & { p: number })[] = [];
  for (let i = 0; i < 7; i++) {
    const col = c.tab[i];
    if (!col.length) continue;
    const v = f[top(col)]!;
    const toF: Move = { from: 't' + i, n: 1, to: 'f' + suitOf(v) };
    if (canMove(c, f, toF)) {
      if (safe(c, v)) return [{ ...toF, draws: 0 }];
      out.push({ ...toF, draws: 0, p: col.length - 1 === c.down[i] && c.down[i] ? 9 : 5 });
    }
    const up = col.length - c.down[i];
    let kingDone = false;
    for (let n = up; n >= 1; n--) {
      const whole = n === up;
      if (whole && !c.down[i] && rankOf(f[col[col.length - n]]!) === 12) continue;
      if (!whole) {
        // breaking a run only helps when it frees a card for its foundation
        const under = f[col[col.length - n - 1]]!;
        if (c.found[suitOf(under)].length !== rankOf(under)) continue;
      }
      for (let j = 0; j < 7; j++) {
        if (j === i) continue;
        if (!c.tab[j].length) {
          if (kingDone) continue;
        }
        const m: Move = { from: 't' + i, n, to: 't' + j };
        if (!canMove(c, f, m)) continue;
        if (!c.tab[j].length) kingDone = true;
        out.push({ ...m, draws: 0, p: whole ? (c.down[i] ? 8 + c.down[i] / 10 : 4) : 3 });
      }
    }
  }
  for (const { core, draws } of talon(c, k)) {
    const v = f[top(core.waste)]!;
    const toF: Move = { from: 'w', n: 1, to: 'f' + suitOf(v) };
    if (canMove(core, f, toF)) out.push({ ...toF, draws, p: 7 - draws / 100 });
    let empty = false;
    for (let j = 0; j < 7; j++) {
      if (!core.tab[j].length) {
        if (empty) continue;
        empty = true;
      }
      const m: Move = { from: 'w', n: 1, to: 't' + j };
      if (canMove(core, f, m)) out.push({ ...m, draws, p: 6 - draws / 100 });
    }
  }
  return out.sort((a, b) => b.p - a.p);
}

const keyOf = (c: Core, k: number) =>
  c.tab.map((t, i) => t.join('.') + (t.length ? '' : '') + ':' + c.down[i]).sort().join('|') + '/' + c.found.map((x) => x.length).join('.') + '/' + c.waste.concat(c.stock.slice().reverse()).join('.') + (k === 1 ? '' : '/' + c.waste.length) + (c.again === undefined ? '' : '/' + c.again);

/** Looks for a winning line within a budget. Gives its first move, null when none was found. */
export function solve(start: Core, cards: number[], k: number, budget: number): { first: SMove | null } | null {
  const seen = new Set<string>();
  let nodes = 0;
  const go = (c: Core, depth: number): boolean => {
    if (c.found[0].length + c.found[1].length + c.found[2].length + c.found[3].length === 52) return true;
    // every card face up and an open stock: the rest plays itself
    if (depth && k === 1 && c.down.every((d) => !d)) return true;
    if (nodes++ > budget || depth > 220) return false;
    const key = keyOf(c, k);
    if (seen.has(key)) return false;
    seen.add(key);
    for (const m of usefulMoves(c, cards, k)) {
      let n = c;
      for (let i = 0; i < m.draws; i++) n = doDraw(n, k);
      if (go(doMove(n, m), depth + 1)) {
        if (!depth) first = m;
        return true;
      }
      if (nodes > budget) return false;
    }
    return false;
  };
  let first: SMove | null = null;
  return go(start, 0) ? { first } : null;
}

const canAuto = (s: KState) => !isWon(s.core) && s.core.down.every((d) => !d) && (s.draw === 1 || (!s.core.stock.length && s.core.waste.length <= 1));

function autoStep(s: KState): Core | null {
  const c = s.core;
  const ids = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 'w'];
  let best: Move | null = null;
  let low = 99;
  for (const from of ids) {
    const u = top(pileOf(c, from));
    if (u === undefined) continue;
    const v = s.cards[u];
    const m = { from, n: 1, to: 'f' + suitOf(v) };
    if (rankOf(v) < low && canMove(c, s.cards, m)) {
      best = m;
      low = rankOf(v);
    }
  }
  if (best) return doMove(c, best);
  return stockDone(c) ? null : doDraw(c, s.draw);
}

function findHint(s: KState): Hint {
  const moveHint = (m: SMove): Hint => {
    if (m.draws) return { t: 'draw' };
    const p = pileOf(s.core, m.from);
    return { t: 'move', uid: p[p.length - m.n], to: m.to };
  };
  const won = solve(s.core, s.cards, s.draw, 6000);
  if (won?.first) return moveHint(won.first);
  const list = usefulMoves(s.core, s.cards, s.draw);
  // the search found no way home from here: only suggest moves that turn a card or play the stock
  const m = list.find((x) => x.from[0] !== 't' || x.to[0] === 'f' || x.n === s.core.tab[+x.from[1]].length - s.core.down[+x.from[1]]);
  return m ? moveHint(m) : { t: 'undo' };
}

export const klondike: GameModule<KState, KAction, KView> = {
  id: 'klondike',
  solo: true,
  minPlayers: 1,
  maxPlayers: 1,
  options: [
    puzzleLevel,
    { key: 'deal', label: 'opt.deal', choices: [{ value: 'sure', label: 'opt.deal.sure' }, { value: 'any', label: 'opt.deal.any' }], default: 'sure', when: (o) => o.level !== 'easy' },
  ],
  setup(players, options, rng: Rng) {
    const level = isLevel(options.level) ? options.level : 'easy';
    const draw = level === 'easy' || level === 'medium' ? 1 : 3;
    const start = dealCore();
    if (level === 'expert') start.again = 2;
    const deck = Array.from({ length: 52 }, (_, i) => i);
    let cards = shuffle(deck, rng);
    let sure = false;
    if (options.deal !== 'any' || level === 'easy') {
      // a gentle deal is one where playing the obvious moves is nearly enough
      const budget = level === 'easy' ? 70 : level === 'expert' ? 600 : 1500;
      // about one expert deal in ten passes: 80 shuffles left one game in sixty without a known way to win
      for (let i = 0; i < 500 && !sure; i++) {
        if (i) cards = shuffle(deck, rng);
        sure = !!solve(start, cards, draw, budget);
      }
    }
    return { pid: players[0].id, deal: Math.floor(rng() * 1e9), level, cards, draw, sure, start, core: start, past: [], moves: 0, hint: null, auto: false };
  },
  apply(s, pid, a) {
    const bad = { ok: false as const, error: 'err.badMove' };
    if (pid !== s.pid) return bad;
    if (isWon(s.core)) return { ok: false, error: 'err.gameOver' };
    const next = (core: Core): { ok: true; state: KState } => ({ ok: true, state: { ...s, core, past: [...s.past.slice(-399), s.core], moves: s.moves + 1, hint: null, auto: false } });
    switch (a?.t) {
      case 'draw':
        if (stockDone(s.core)) return bad;
        return next(doDraw(s.core, s.draw));
      case 'move': {
        const m = { from: String(a.from), n: Number(a.n), to: String(a.to) };
        if (!Number.isInteger(m.n) || !canMove(s.core, s.cards, m)) return bad;
        return next(doMove(s.core, m));
      }
      case 'undo':
        if (!s.past.length) return bad;
        return { ok: true, state: { ...s, core: top(s.past as any) as unknown as Core, past: s.past.slice(0, -1), moves: s.moves + 1, hint: null, auto: false } };
      case 'restart':
        return { ok: true, state: { ...s, core: s.start, past: [], moves: 0, hint: null, auto: false, deal: s.deal + 1 } };
      case 'hint':
        return { ok: true, state: { ...s, hint: findHint(s) } };
      case 'auto': {
        if (!canAuto(s)) return bad;
        const core = autoStep(s);
        return core ? { ok: true, state: { ...s, core, moves: s.moves + 1, past: s.auto ? s.past : [...s.past, s.core], auto: true, hint: null } } : bad;
      }
    }
    return bad;
  },
  view(s) {
    const open = new Set<number>([...s.core.waste, ...s.core.found.flat(), ...s.core.tab.flatMap((t, i) => t.slice(s.core.down[i]))]);
    const won = isWon(s.core);
    return {
      deal: s.deal,
      faces: s.cards.map((v, u) => (open.has(u) ? v : null)),
      core: s.core,
      level: s.level ?? (s.draw === 3 ? 'hard' : 'medium'),
      draw: s.draw,
      sure: s.sure,
      moves: s.moves,
      canUndo: s.past.length > 0 && !won,
      canAuto: canAuto(s),
      auto: s.auto,
      stuck: !won && !usefulMoves(s.core, s.cards, s.draw).length,
      hint: s.hint,
      solo: { won, key: s.level === 'easy' || s.level === 'expert' ? s.level : 'draw' + s.draw, moves: s.moves },
    };
  },
  activePlayers: (s) => (isWon(s.core) ? [] : [s.pid]),
  result: (s) => (isWon(s.core) ? { winners: [s.pid] } : null),
};
