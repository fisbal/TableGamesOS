/**
 * LOTO: the old family game of numbers drawn from a bag, 1 to 90. No money, no bets.
 *
 * Every card has three rows of nine squares with five numbers in each row; a column holds
 * one ten (1-9, 10-19 … 80-90). Put a token on each number called, then shout: one full
 * line (quine), two lines on one card (double quine), the whole card (carton plein).
 * Seeing your number is the game: tokens are placed by hand, unless the table chooses otherwise.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { robotLevel, botLevel } from '../../shared/level';
import { shuffle } from '../../shared/rng';

export const LAST = 90;
export type Card = number[][]; // 3 rows of 9, 0 = no number
export type Stage = 1 | 2 | 3; // full lines needed on one card
export const POINTS: Record<Stage, number> = { 1: 10, 2: 20, 3: 40 };
/** Seconds between two numbers. */
export const PACE: Record<string, number> = { calm: 8, normal: 5.5, quick: 3.5, turn: 3.5 };
/** How long the table looks at a winning card before the next number (ms). */
export const SHOW_MS = 6000;

export const columnOf = (n: number) => Math.min(8, Math.floor(n / 10));
const inColumn = (c: number) => (c === 0 ? 9 : c === 8 ? 11 : 10);
export const numbersOf = (c: Card) => c.flat().filter(Boolean);

/** One card with numbers that are not in `taken`. */
export function makeCard(rng: Rng, taken: ReadonlySet<number> = new Set()): Card {
  const pool = Array.from({ length: 9 }, (_, c) =>
    shuffle(Array.from({ length: inColumn(c) }, (_, i) => (c === 0 ? i + 1 : c * 10 + i)).filter((n) => !taken.has(n)), rng),
  );
  for (;;) {
    // one to three numbers in each column, fifteen in all
    const count = pool.map((p) => Math.min(1, p.length));
    let left = 15 - count.reduce((a, b) => a + b, 0);
    for (let guard = 0; left > 0 && guard < 400; guard++) {
      const c = Math.floor(rng() * 9);
      if (count[c]! < Math.min(3, pool[c]!.length)) count[c]!++, left--;
    }
    if (left) continue;
    const room = [5, 5, 5];
    const card: Card = [0, 1, 2].map(() => Array(9).fill(0));
    let fits = true;
    // the fullest columns first; each number goes where the row has the most room
    for (const c of shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], rng).sort((a, b) => count[b]! - count[a]!)) {
      const rows = shuffle([0, 1, 2], rng).sort((a, b) => room[b]! - room[a]!).slice(0, count[c]!).sort();
      if (rows.some((r) => !room[r])) fits = false;
      const nums = pool[c]!.slice(0, count[c]!).sort((a, b) => a - b);
      rows.forEach((r, i) => ((card[r]![c] = nums[i]!), room[r]!--));
    }
    if (fits && room.every((r) => r === 0)) return card;
  }
}

/** Cards for one player: a number is never on two of them, as in the boxed game. */
export function makeCards(n: number, rng: Rng): Card[] {
  const out: Card[] = [];
  const taken = new Set<number>();
  for (let i = 0; i < n; i++) {
    const c = makeCard(rng, taken);
    numbersOf(c).forEach((x) => taken.add(x));
    out.push(c);
  }
  return out;
}

/** Tokens still missing on this card for so many full lines. */
export function missing(card: Card, has: (n: number) => boolean, stage: Stage): number {
  const rows = card.map((r) => r.filter((n) => n && !has(n)).length).sort((a, b) => a - b);
  return rows.slice(0, stage).reduce((a, b) => a + b, 0);
}
export const fullRows = (card: Card, has: (n: number) => boolean) => card.flatMap((r, i) => (r.every((n) => !n || has(n)) ? [i] : []));

export interface LPlayer {
  id: string;
  cards: Card[];
  marks: number[];
  score: number;
  ready: boolean;
  /** has dealt with the number just called (or does not have it) */
  looked: boolean;
  /** a robot that did not notice it could shout, until the next number */
  passed: boolean;
}

export interface Win {
  id: string;
  stage: Stage;
  points: number;
  card: Card;
  /** the full rows shown to the table */
  rows: number[];
  /** how many numbers had been called */
  after: number;
}

export type Ev =
  | { k: 'draw'; n: number; by: string }
  | { k: 'mark'; by: string; n: number }
  | { k: 'win'; win: Win }
  | { k: 'round' }
  | { k: 'pause'; by: string; on: boolean };

export interface LState {
  level?: number;
  players: LPlayer[];
  phase: 'ready' | 'play';
  /** the numbers called, in order. What is still in the bag is drawn at random: nothing to leak. */
  drawn: number[];
  stages: Stage[];
  /** the prize being played for */
  at: number;
  /** winners of the current prize: whoever completes it on the same number shares the joy */
  claims: string[];
  /** every prize won in this round */
  wins: Win[];
  /** who draws: the first player's device keeps the pace, or everyone in turn */
  caller: string;
  turns: boolean;
  pace: string;
  auto: boolean;
  perPlayer: number;
  round: number;
  rounds: number;
  paused: boolean;
  over: boolean;
  ev: Ev[];
  seq: number;
}

export type LAction =
  | { t: 'ready' }
  | { t: 'swap'; card: number }
  /** `n` = numbers called so far, so that a late tap never draws twice */
  | { t: 'draw'; n: number }
  | { t: 'mark'; n: number }
  | { t: 'shout' }
  | { t: 'pass' }
  | { t: 'pause'; on: boolean };

export interface LView {
  cards: Card[];
  marks: number[];
  players: { id: string; score: number; ready: boolean; left: number; claimed: boolean }[];
  phase: LState['phase'];
  drawn: number[];
  stages: Stage[];
  at: number;
  claims: string[];
  wins: Win[];
  caller: string;
  turns: boolean;
  pace: string;
  auto: boolean;
  round: number;
  rounds: number;
  paused: boolean;
  /** you hold what the current prize asks for */
  can: boolean;
  standings: { id: string; score: number; sort: number }[] | null;
  ev: Ev[];
  seq: number;
}

const clone = (s: LState): LState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, cards: p.cards.slice(), marks: p.marks.slice() })),
  drawn: s.drawn.slice(),
  claims: s.claims.slice(),
  wins: s.wins.slice(),
  ev: [],
  seq: s.seq + 1,
});
const no = (error: string) => ({ ok: false as const, error });
const holds = (p: LPlayer) => {
  const set = new Set(p.marks);
  return (n: number) => set.has(n);
};
const stageOf = (s: LState) => s.stages[s.at]!;
const left = (s: LState, p: LPlayer, stage = stageOf(s)) => Math.min(...p.cards.map((c) => missing(c, holds(p), stage)));
const canShout = (s: LState, p: LPlayer) => s.phase === 'play' && !s.over && s.drawn.length > 0 && !s.claims.includes(p.id) && left(s, p) === 0;
const owns = (p: LPlayer, n: number) => p.cards.some((c) => c[0]!.includes(n) || c[1]!.includes(n) || c[2]!.includes(n));

function deal(s: LState, rng: Rng) {
  for (const p of s.players) {
    p.cards = makeCards(s.perPlayer, rng);
    p.marks = [];
    p.ready = false;
    p.looked = true;
    p.passed = false;
  }
  s.phase = 'ready';
  s.drawn = [];
  s.at = 0;
  s.claims = [];
  s.wins = [];
  s.paused = false;
}

function award(s: LState, p: LPlayer, has = holds(p)) {
  const stage = stageOf(s);
  const card = p.cards.reduce((b, c) => (missing(c, has, stage) < missing(b, has, stage) ? c : b));
  const win: Win = { id: p.id, stage, points: POINTS[stage], card, rows: fullRows(card, has), after: s.drawn.length };
  p.score += win.points;
  s.claims.push(p.id);
  s.wins.push(win);
  s.ev.push({ k: 'win', win });
}

/** The whole bag is out and nobody shouted: the cards are checked, and the first to have had it wins. */
function referee(s: LState) {
  const when = (p: LPlayer) => {
    for (let i = 1; i <= s.drawn.length; i++) {
      const set = new Set(s.drawn.slice(0, i));
      if (p.cards.some((c) => missing(c, (n) => set.has(n), stageOf(s)) === 0)) return i;
    }
    return Infinity;
  };
  const at = s.players.map(when);
  const first = Math.min(...at);
  const set = new Set(s.drawn);
  s.players.forEach((p, i) => at[i] === first && award(s, p, (n) => set.has(n)));
}

function begin(s: LState) {
  if (s.phase === 'ready' && s.players.every((p) => p.ready)) s.phase = 'play';
}

export const loto: GameModule<LState, LAction, LView> = {
  id: 'loto',
  minPlayers: 2,
  maxPlayers: 10,
  options: [
    robotLevel,
    { key: 'pace', label: 'opt.pace', default: 'normal', choices: ['calm', 'normal', 'quick', 'turn'].map((v) => ({ value: v, label: 'opt.pace.' + v })) },
    { key: 'cards', label: 'opt.cards', default: 2, choices: [1, 2, 3].map((v) => ({ value: v, label: 'opt.cards.' + v })) },
    { key: 'prizes', label: 'opt.prizes', default: 'all', choices: ['all', 'full', 'line'].map((v) => ({ value: v, label: 'opt.prizes.' + v })) },
    { key: 'tokens', label: 'opt.tokens', default: 'hand', choices: ['hand', 'auto'].map((v) => ({ value: v, label: 'opt.tokens.' + v })) },
    { key: 'rounds', label: 'opt.rounds', default: 1, choices: [1, 3, 5].map((v) => ({ value: v, label: 'opt.rounds.' + v })) },
  ],

  setup(players: PlayerRef[], options, rng) {
    const s: LState = {
      level: botLevel(options),
      players: players.map((p) => ({ id: p.id, cards: [], marks: [], score: 0, ready: false, looked: true, passed: false })),
      phase: 'ready',
      drawn: [],
      stages: options.prizes === 'full' ? [3] : options.prizes === 'line' ? [1] : [1, 2, 3],
      at: 0,
      claims: [],
      wins: [],
      // the host sits first: their device keeps the pace
      caller: players[0]!.id,
      turns: options.pace === 'turn',
      pace: String(options.pace ?? 'normal'),
      auto: options.tokens === 'auto',
      perPlayer: Number(options.cards ?? 2),
      round: 1,
      rounds: Number(options.rounds ?? 1),
      paused: false,
      over: false,
      ev: [],
      seq: 1,
    };
    deal(s, rng);
    return s;
  },

  apply(state, id, a, rng) {
    if (state.over) return no('err.gameOver');
    if (!state.players.some((p) => p.id === id)) return no('err.badMove');
    const s = clone(state);
    const me = s.players.find((p) => p.id === id)!;
    switch (a?.t) {
      case 'ready':
        if (s.phase !== 'ready') return no('err.badMove');
        me.ready = true;
        begin(s);
        return { ok: true, state: s };

      case 'swap': {
        if (s.phase !== 'ready' || me.ready || !Number.isInteger(a.card) || !me.cards[a.card]) return no('err.badMove');
        me.cards[a.card] = makeCard(rng, new Set(me.cards.flatMap((c, i) => (i === a.card ? [] : numbersOf(c)))));
        return { ok: true, state: s };
      }

      case 'pause':
        if (s.phase !== 'play' || s.paused === !!a.on) return no('err.badMove');
        s.paused = !!a.on;
        s.ev.push({ k: 'pause', by: id, on: s.paused });
        return { ok: true, state: s };

      case 'draw': {
        if (s.phase !== 'play' || a.n !== s.drawn.length) return no('err.badMove');
        if (s.caller !== id) return no('err.notYourTurn');
        if (s.paused) return no('loto.err.paused');
        if (s.claims.length) {
          s.claims = [];
          s.at++;
          if (s.at >= s.stages.length) {
            s.ev.push({ k: 'round' });
            if (s.round >= s.rounds) {
              s.at--;
              s.over = true;
              return { ok: true, state: s };
            }
            s.round++;
            deal(s, rng);
            return { ok: true, state: s };
          }
        }
        if (s.drawn.length === LAST) {
          referee(s);
          return { ok: true, state: s };
        }
        const out = new Set(s.drawn);
        const bag = Array.from({ length: LAST }, (_, i) => i + 1).filter((n) => !out.has(n));
        const n = bag[Math.floor(rng() * bag.length)]!;
        s.drawn.push(n);
        s.ev.push({ k: 'draw', n, by: id });
        for (const p of s.players) {
          const mine = owns(p, n);
          if (mine && s.auto) p.marks.push(n);
          p.looked = !mine || s.auto;
          p.passed = false;
        }
        if (s.turns) s.caller = s.players[(s.players.indexOf(me) + 1) % s.players.length]!.id;
        return { ok: true, state: s };
      }

      case 'mark':
        if (s.phase !== 'play' || !owns(me, a.n) || me.marks.includes(a.n)) return no('err.badMove');
        if (!s.drawn.includes(a.n)) return no('loto.err.notCalled');
        me.marks.push(a.n);
        if (a.n === s.drawn.at(-1)) me.looked = true;
        s.ev.push({ k: 'mark', by: id, n: a.n });
        return { ok: true, state: s };

      case 'shout':
        if (!canShout(s, me)) return no('loto.err.notYet');
        award(s, me);
        return { ok: true, state: s };

      case 'pass':
        me.looked = true;
        me.passed = true;
        return { ok: true, state: s };
    }
    return no('err.badMove');
  },

  view(s, id) {
    const me = s.players.find((p) => p.id === id);
    return {
      cards: me?.cards ?? [],
      marks: me?.marks ?? [],
      players: s.players.map((p) => ({ id: p.id, score: p.score, ready: p.ready, left: left(s, p), claimed: s.claims.includes(p.id) })),
      phase: s.phase,
      drawn: s.drawn,
      stages: s.stages,
      at: s.at,
      claims: s.claims,
      wins: s.wins,
      caller: s.caller,
      turns: s.turns,
      pace: s.pace,
      auto: s.auto,
      round: s.round,
      rounds: s.rounds,
      paused: s.paused,
      can: !!me && canShout(s, me),
      // equal points: whoever was closest to a full card
      standings: s.over ? s.players.map((p) => ({ id: p.id, score: p.score, sort: p.score - left(s, p, 3) / 100 })).sort((a, b) => b.sort - a.sort) : null,
      ev: s.ev,
      seq: s.seq,
    };
  },

  /** Those who still have to look at their cards come first, the one who draws last. */
  activePlayers(s) {
    if (s.over) return [];
    if (s.phase === 'ready') return s.players.filter((p) => !p.ready).map((p) => p.id);
    const busy = s.players.filter((p) => !p.passed && (!p.looked || canShout(s, p))).map((p) => p.id);
    return busy.includes(s.caller) ? busy : [...busy, s.caller];
  },

  result(s) {
    if (!s.over) return null;
    const best = Math.max(...s.players.map((p) => p.score));
    return { winners: s.players.filter((p) => p.score === best).map((p) => p.id) };
  },

  botMs(s, id) {
    if (s.phase === 'ready') return 400;
    const p = s.players.find((x) => x.id === id);
    if (p && canShout(s, p) && !p.passed) return 1100;
    if (p && !p.looked) return 600;
    return s.claims.length ? SHOW_MS : 4200;
  },
  bot: (s, id, rng) => robot(s, id, rng),

  onPlayerLeave(state, id) {
    if (state.over || !state.players.some((p) => p.id === id)) return state;
    const s = clone(state);
    const i = s.players.findIndex((p) => p.id === id);
    s.players.splice(i, 1);
    s.claims = s.claims.filter((x) => x !== id);
    if (s.claims.length === 0 && state.claims.length > 0) {
      // the prize goes back on the table
      s.wins = s.wins.filter((w) => !(w.id === id && w.stage === stageOf(s)));
    }
    if (s.caller === id) s.caller = s.players[i % s.players.length]!.id;
    if (s.players.length === 1) s.over = true;
    else begin(s);
    return s;
  },
};

/* ---------------------------------------------------------------- robot */

/** How often a robot sees its number, finds one it had missed, and notices that it can shout. */
const EYES = [
  { see: 0.66, again: 0.2, shout: 0.55 },
  { see: 0.86, again: 0.4, shout: 0.8 },
  { see: 1, again: 1, shout: 1 },
];

export function robot(s: LState, id: string, rng: Rng): LAction | null {
  const p = s.players.find((x) => x.id === id);
  if (!p || s.over) return null;
  if (s.phase === 'ready') return p.ready ? null : { t: 'ready' };
  const eyes = EYES[(s.level ?? 2) - 1]!;
  if (!p.passed) {
    if (canShout(s, p)) return rng() < eyes.shout ? { t: 'shout' } : { t: 'pass' };
    if (!p.looked) {
      const missed = s.drawn.slice(0, -1).find((n) => owns(p, n) && !p.marks.includes(n));
      if (missed && rng() < eyes.again) return { t: 'mark', n: missed };
      return rng() < eyes.see ? { t: 'mark', n: s.drawn.at(-1)! } : { t: 'pass' };
    }
  }
  return s.caller === id && !s.paused ? { t: 'draw', n: s.drawn.length } : null;
}
