/**
 * FINALO: match the colour or the symbol, get down to one card, say "Finalo!".
 *
 * Our own deck for the old "eights" family of shedding games: four colours
 * (coral, amber, lagoon, violet), numbers 0 to 9, Pause, U-turn, +2, and two
 * kinds of Prism (wild) cards. A Prism +4 may be a bluff: the next player can
 * doubt it. House rules (stacking, sevens and zeros, draw until you can play)
 * are table options.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { robotLevel, botLevel } from '../../shared/level';
import { shuffle } from '../../shared/rng';

export const DECK = 108;
export const HAND = 7;
export const PAUSE = 10;
export const TURN = 11;
export const TWO = 12;
export const PRISM = 13;
export const FOUR = 14;

/** Cards are numbers: 25 per colour, then 4 Prisms and 4 Prism +4; a second deck starts at 108. */
export function colourOf(c: number): number {
  const i = c % DECK;
  return i < 100 ? Math.floor(i / 25) : -1;
}
/** 0-9, or PAUSE, TURN, TWO, PRISM, FOUR. */
export function kindOf(c: number): number {
  const i = c % DECK;
  if (i >= 104) return FOUR;
  if (i >= 100) return PRISM;
  const k = i % 25;
  return k === 0 ? 0 : k <= 18 ? ((k - 1) % 9) + 1 : PAUSE + Math.floor((k - 19) / 2);
}
export const isPrism = (c: number) => kindOf(c) >= PRISM;
export const pointsOf = (c: number) => (kindOf(c) >= PRISM ? 50 : kindOf(c) >= PAUSE ? 20 : kindOf(c));
/** First card with this colour and kind (tests, cover art). */
export function cardOf(colour: number, kind: number, deck = 0): number {
  if (kind === PRISM) return deck * DECK + 100;
  if (kind === FOUR) return deck * DECK + 104;
  return deck * DECK + colour * 25 + (kind <= 9 ? kind : 19 + (kind - PAUSE) * 2);
}
export const decksFor = (players: number) => (players > 6 ? 2 : 1);

export interface OPlayer {
  id: string;
  hand: number[];
  score: number;
  /** said "Finalo!" with a single card left */
  called: boolean;
}

/** What just happened, in order, so that every screen can show it. Never holds a hidden card. */
export type Ev =
  | { k: 'play'; by: string; card: number; colour: number }
  | { k: 'draw'; by: string; n: number }
  | { k: 'pause'; who: string }
  | { k: 'turn' }
  | { k: 'call'; by: string }
  | { k: 'caught'; by: string; who: string }
  | { k: 'doubt'; by: string; who: string; ok: boolean; n: number }
  | { k: 'swap'; by: string; who: string }
  | { k: 'rotate' }
  | { k: 'pass'; by: string }
  | { k: 'round'; winner: string };

export interface RoundResult {
  round: number;
  winner: string;
  points: number;
  /** the last card, which nobody sees on the pile once the next round is dealt */
  card: number | null;
  lines: { id: string; left: number[]; score: number }[];
}

export interface OState {
  /** robot strength 1..3 (missing in tables saved by older versions) */
  level?: number;
  players: OPlayer[];
  draw: number[];
  pile: number[]; // last = top
  colour: number;
  dir: 1 | -1;
  turn: number;
  /** play: your move; drawn: play the card you just drew or keep it; answer: draw cards are waiting for you */
  step: 'play' | 'drawn' | 'answer';
  drawn: number | null;
  /** `bluff` is secret: view() must not show it */
  pending: { n: number; kind: number; by: string; bluff: boolean; canDoubt: boolean } | null;
  /** has one card and has not said it: can still be caught */
  open: string | null;
  round: number;
  goal: number; // 0 = a single round
  stack: boolean;
  seven: boolean;
  until: boolean;
  /** turns in a row where nobody could draw or play */
  idle: number;
  winner: string | null;
  lastRound: RoundResult | null;
  ev: Ev[];
  seq: number;
}

export type OAction =
  | { t: 'play'; card: number; colour?: number; target?: string; call?: boolean }
  | { t: 'draw' }
  | { t: 'keep' }
  | { t: 'take' }
  | { t: 'doubt' }
  | { t: 'call' }
  | { t: 'catch' };

export interface OView {
  hand: number[];
  /** cards you may play right now */
  can: number[];
  players: { id: string; cards: number; score: number; called: boolean }[];
  pile: number[]; // the last few cards
  colour: number;
  dir: 1 | -1;
  turn: string;
  step: OState['step'];
  drawn: number | null;
  pending: { n: number; kind: number; by: string; canDoubt: boolean } | null;
  open: string | null;
  deck: number;
  round: number;
  goal: number;
  rules: { stack: boolean; seven: boolean; until: boolean };
  winner: string | null;
  lastRound: RoundResult | null;
  standings: { id: string; score: number }[] | null;
  ev: Ev[];
  seq: number;
}

const clone = (s: OState): OState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hand: p.hand.slice() })),
  draw: s.draw.slice(),
  pile: s.pile.slice(),
  pending: s.pending ? { ...s.pending } : null,
  ev: [],
  seq: s.seq + 1,
});

const at = (s: OState, i: number) => ((i % s.players.length) + s.players.length) % s.players.length;
const step = (s: OState, n = 1) => at(s, s.turn + s.dir * n);

export function matches(s: Pick<OState, 'pile' | 'colour'>, c: number): boolean {
  if (isPrism(c)) return true;
  const top = s.pile[s.pile.length - 1]!;
  return colourOf(c) === s.colour || (!isPrism(top) && kindOf(c) === kindOf(top));
}

/** Cards of the player whose turn it is that can be played now. */
export function playable(s: OState): number[] {
  const p = s.players[s.turn]!;
  if (s.winner) return [];
  if (s.step === 'answer') return s.stack ? p.hand.filter((c) => kindOf(c) === s.pending!.kind) : [];
  if (s.step === 'drawn') return s.drawn !== null && matches(s, s.drawn) ? [s.drawn] : [];
  return p.hand.filter((c) => matches(s, c));
}

function take(s: OState, p: OPlayer, n: number, rng: Rng): number[] {
  const got: number[] = [];
  while (got.length < n) {
    if (!s.draw.length) {
      const top = s.pile.pop()!;
      s.draw = shuffle(s.pile, rng);
      s.pile = [top];
      if (!s.draw.length) break;
    }
    got.push(s.draw.pop()!);
  }
  p.hand.push(...got);
  if (got.length) p.called = false;
  return got;
}

function deal(s: OState, rng: Rng) {
  s.draw = shuffle(Array.from({ length: DECK * decksFor(s.players.length) }, (_, i) => i), rng);
  for (const p of s.players) {
    p.hand = s.draw.splice(-HAND);
    p.called = false;
  }
  // the first card is always a number
  let i = s.draw.length - 1;
  while (kindOf(s.draw[i]!) > 9) i--;
  s.pile = s.draw.splice(i, 1);
  s.colour = colourOf(s.pile[0]!);
  s.dir = 1;
  s.step = 'play';
  s.drawn = null;
  s.pending = null;
  s.open = null;
  s.idle = 0;
}

function go(s: OState, n = 1) {
  s.turn = step(s, n);
  s.step = 'play';
  s.drawn = null;
}

function endRound(s: OState, w: OPlayer, rng: Rng) {
  const left = s.players.map((p) => ({ id: p.id, left: p.hand.slice() }));
  const points = s.players.reduce((a, p) => a + (p === w ? 0 : p.hand.reduce((x, c) => x + pointsOf(c), 0)), 0);
  w.score += points;
  s.lastRound = {
    round: s.round,
    winner: w.id,
    points,
    card: s.pile[s.pile.length - 1] ?? null,
    lines: left.map((l) => ({ ...l, score: s.players.find((p) => p.id === l.id)!.score })),
  };
  s.ev.push({ k: 'round', winner: w.id });
  s.pending = null;
  s.open = null;
  if (s.goal === 0 || w.score >= s.goal) {
    s.winner = w.id;
    return;
  }
  s.round += 1;
  deal(s, rng);
  s.turn = (s.round - 1) % s.players.length;
}

const no = (error: string) => ({ ok: false as const, error });

export const finalo: GameModule<OState, OAction, OView> = {
  id: 'finalo',
  minPlayers: 2,
  maxPlayers: 10,
  options: [
    robotLevel,
    { key: 'goal', label: 'opt.goal', default: 200, choices: [{ value: 0, label: 'opt.goal.0' }, { value: 200, label: 'opt.goal.200' }, { value: 500, label: 'opt.goal.500' }] },
    { key: 'stack', label: 'opt.stack', default: 'off', choices: [{ value: 'off', label: 'opt.stack.off' }, { value: 'on', label: 'opt.stack.on' }] },
    { key: 'seven', label: 'opt.seven', default: 'off', choices: [{ value: 'off', label: 'opt.seven.off' }, { value: 'on', label: 'opt.seven.on' }] },
    { key: 'until', label: 'opt.until', default: 'off', choices: [{ value: 'off', label: 'opt.until.off' }, { value: 'on', label: 'opt.until.on' }] },
  ],

  setup(players: PlayerRef[], options, rng) {
    const s: OState = {
      players: shuffle(players, rng).map((p) => ({ id: p.id, hand: [], score: 0, called: false })),
      draw: [], pile: [], colour: 0, dir: 1, turn: 0, step: 'play', drawn: null, pending: null, open: null,
      round: 1,
      level: botLevel(options),
      goal: Number(options.goal ?? 200),
      stack: options.stack === 'on',
      seven: options.seven === 'on',
      until: options.until === 'on',
      idle: 0, winner: null, lastRound: null, ev: [], seq: 1,
    };
    deal(s, rng);
    return s;
  },

  apply(state, id, a, rng) {
    if (state.winner) return no('err.gameOver');
    const me = state.players.findIndex((p) => p.id === id);
    if (me < 0) return no('err.badMove');

    // these two are races: they do not wait for a turn
    if (a?.t === 'call' || a?.t === 'catch') {
      if (!state.open || (a.t === 'call') !== (state.open === id)) return no('finalo.err.late');
      const s = clone(state);
      const who = s.players.find((p) => p.id === s.open)!;
      s.open = null;
      if (a.t === 'call') {
        who.called = true;
        s.ev.push({ k: 'call', by: id });
      } else {
        s.ev.push({ k: 'caught', by: id, who: who.id });
        s.ev.push({ k: 'draw', by: who.id, n: take(s, who, 2, rng).length });
      }
      return { ok: true, state: s };
    }

    if (me !== state.turn) return no('err.notYourTurn');
    const s = clone(state);
    const p = s.players[me]!;
    // the next player has started to play: too late to catch anyone
    s.open = null;

    switch (a?.t) {
      case 'play': {
        if (!p.hand.includes(a.card)) return no('err.badMove');
        if (!playable(state).includes(a.card)) return no(state.step === 'answer' ? 'finalo.err.answer' : state.step === 'drawn' ? 'finalo.err.drawn' : 'finalo.err.match');
        const kind = kindOf(a.card);
        const prism = isPrism(a.card);
        if (prism && !(Number.isInteger(a.colour) && a.colour! >= 0 && a.colour! <= 3)) return no('finalo.err.colour');
        const last = p.hand.length === 1;
        const target = s.seven && kind === 7 && !last ? s.players.find((x) => x.id === a.target && x !== p) : undefined;
        if (s.seven && kind === 7 && !last && !target) return no('finalo.err.target');

        const bluff = kind === FOUR && !s.pending && p.hand.some((c) => colourOf(c) === s.colour);
        p.hand.splice(p.hand.indexOf(a.card), 1);
        s.pile.push(a.card);
        s.colour = prism ? a.colour! : colourOf(a.card);
        s.idle = 0;
        s.ev.push({ k: 'play', by: id, card: a.card, colour: s.colour });
        if (p.hand.length === 1) {
          if (a.call) {
            p.called = true;
            s.ev.push({ k: 'call', by: id });
          } else s.open = id;
        }

        const plus = kind === TWO ? 2 : kind === FOUR ? 4 : 0;
        if (!p.hand.length) {
          // the last card still counts: the next player draws before the points are added up
          const n = plus + (s.pending?.n ?? 0);
          if (plus) {
            const v = s.players[step(s)]!;
            s.ev.push({ k: 'draw', by: v.id, n: take(s, v, n, rng).length });
          }
          endRound(s, p, rng);
          return { ok: true, state: s };
        }

        if (plus) {
          const n = plus + (s.pending?.n ?? 0);
          const fresh = !s.pending;
          s.pending = { n, kind, by: id, bluff, canDoubt: kind === FOUR && fresh };
          go(s);
          if (kind === TWO && !s.stack) {
            const v = s.players[s.turn]!;
            s.ev.push({ k: 'draw', by: v.id, n: take(s, v, n, rng).length });
            s.pending = null;
            go(s);
          } else s.step = 'answer';
          return { ok: true, state: s };
        }
        if (kind === TURN) {
          s.dir = -s.dir as 1 | -1;
          s.ev.push({ k: 'turn' });
          // with two players a U-turn comes straight back
          go(s, s.players.length === 2 ? 2 : 1);
        } else if (kind === PAUSE) {
          s.ev.push({ k: 'pause', who: s.players[step(s)]!.id });
          go(s, 2);
        } else {
          if (target) {
            [p.hand, target.hand] = [target.hand, p.hand];
            s.ev.push({ k: 'swap', by: id, who: target.id });
          } else if (s.seven && kind === 0) {
            const hands = s.players.map((x) => x.hand);
            s.players.forEach((_, i) => (s.players[at(s, i + s.dir)]!.hand = hands[i]!));
            s.ev.push({ k: 'rotate' });
          }
          if (target || (s.seven && kind === 0)) {
            // hands moved: a single card received this way needs no call
            s.open = null;
            for (const x of s.players) x.called = x.hand.length === 1;
          }
          go(s);
        }
        return { ok: true, state: s };
      }

      case 'draw': {
        if (s.step !== 'play') return no('err.badMove');
        let got: number[] = [];
        do {
          const c = take(s, p, 1, rng);
          if (!c.length) break;
          got.push(...c);
        } while (s.until && !matches(s, got[got.length - 1]!));
        s.ev.push({ k: 'draw', by: id, n: got.length });
        const c = got[got.length - 1];
        if (c !== undefined && matches(s, c)) {
          s.step = 'drawn';
          s.drawn = c;
          return { ok: true, state: s };
        }
        s.idle = got.length ? 0 : s.idle + 1;
        if (s.idle >= s.players.length) {
          // no cards left to draw and nobody plays: the lightest hand takes the round
          const sum = (x: OPlayer) => x.hand.reduce((n, k) => n + pointsOf(k), 0);
          endRound(s, s.players.reduce((b, x) => (sum(x) < sum(b) ? x : b)), rng);
          return { ok: true, state: s };
        }
        s.ev.push({ k: 'pass', by: id });
        go(s);
        return { ok: true, state: s };
      }

      case 'keep':
        if (s.step !== 'drawn') return no('err.badMove');
        s.ev.push({ k: 'pass', by: id });
        go(s);
        return { ok: true, state: s };

      case 'take':
        if (s.step !== 'answer') return no('err.badMove');
        s.ev.push({ k: 'draw', by: id, n: take(s, p, s.pending!.n, rng).length });
        s.pending = null;
        go(s);
        return { ok: true, state: s };

      case 'doubt': {
        const pend = s.pending;
        if (s.step !== 'answer' || !pend?.canDoubt) return no('err.badMove');
        const other = s.players.find((x) => x.id === pend.by);
        if (!other) return no('err.badMove');
        const loser = pend.bluff ? other : p;
        const n = pend.bluff ? pend.n : pend.n + 2;
        s.ev.push({ k: 'doubt', by: id, who: pend.by, ok: pend.bluff, n });
        s.ev.push({ k: 'draw', by: loser.id, n: take(s, loser, n, rng).length });
        s.pending = null;
        if (pend.bluff) s.step = 'play';
        else go(s);
        return { ok: true, state: s };
      }
    }
    return no('err.badMove');
  },

  view(s, id) {
    const me = s.players.find((p) => p.id === id);
    const mine = !!me && s.players[s.turn] === me && !s.winner;
    return {
      hand: me ? me.hand.slice() : [],
      can: mine ? playable(s) : [],
      players: s.players.map((p) => ({ id: p.id, cards: p.hand.length, score: p.score, called: p.called })),
      pile: s.pile.slice(-5),
      colour: s.colour,
      dir: s.dir,
      turn: s.players[s.turn]!.id,
      step: s.step,
      drawn: mine ? s.drawn : null,
      pending: s.pending && { n: s.pending.n, kind: s.pending.kind, by: s.pending.by, canDoubt: s.pending.canDoubt },
      open: s.open,
      deck: s.draw.length,
      round: s.round,
      goal: s.goal,
      rules: { stack: s.stack, seven: s.seven, until: s.until },
      winner: s.winner,
      lastRound: s.lastRound,
      standings: s.winner ? s.players.map((p) => ({ id: p.id, score: p.score })).sort((a, b) => b.score - a.score) : null,
      ev: s.ev,
      seq: s.seq,
    };
  },

  activePlayers: (s) => (s.winner ? [] : [s.players[s.turn]!.id]),
  result: (s) => (s.winner ? { winners: [s.winner] } : null),
  bot: (s, id, rng) => robot(s, id, rng),

  onPlayerLeave(state, id) {
    const i = state.players.findIndex((p) => p.id === id);
    if (i < 0 || state.winner) return state;
    const s = clone(state);
    const mine = i === s.turn;
    const [gone] = s.players.splice(i, 1);
    // their cards go under the pile and come back at the next shuffle
    s.pile.unshift(...gone!.hand);
    if (s.open === id) s.open = null;
    if (s.players.length === 1) {
      s.winner = s.players[0]!.id;
      s.turn = 0;
      s.pending = null;
      return s;
    }
    if (mine) {
      s.turn = at(s, s.dir === 1 ? i : i - 1);
      s.step = 'play';
      s.drawn = null;
      s.pending = null;
    } else {
      if (i < s.turn) s.turn -= 1;
      if (s.pending?.by === id) s.pending.canDoubt = false;
    }
    return s;
  },
};

/* ---------------------------------------------------------------- robot */

/** The colour a hand holds most of (points decide between equals). */
export function bestColour(hand: number[]): number {
  const w = [0, 0, 0, 0];
  for (const c of hand) if (colourOf(c) >= 0) w[colourOf(c)]! += 10 + pointsOf(c) / 10;
  return w.indexOf(Math.max(...w));
}

/**
 * Plays from its own hand and what everyone can see (card counts, the pile).
 * Easy plays any card that fits and often forgets to call, Medium has good
 * habits but slips now and then, Hard sticks to them and never forgets to call.
 */
export function robot(s: OState, id: string, rng: Rng): OAction | null {
  const p = s.players[s.turn];
  if (!p || p.id !== id || s.winner) return null;
  const level = s.level ?? 2;
  // sometimes notices that somebody forgot to say it
  if (s.open && s.open !== id && rng() < [0.08, 0.3, 0.6][level - 1]!) return { t: 'catch' };

  const can = playable(s);
  const next = s.players[step(s)]!;
  const play = (card: number): OAction => {
    const rest = p.hand.filter((c) => c !== card);
    return {
      t: 'play',
      card,
      colour: isPrism(card) ? (level === 1 ? Math.floor(rng() * 4) : bestColour(rest)) : undefined,
      target: s.seven && kindOf(card) === 7 ? s.players.filter((x) => x !== p).reduce((b, x) => (x.hand.length < b.hand.length ? x : b)).id : undefined,
      call: rng() < [0.55, 0.8, 1][level - 1]!,
    };
  };

  if (s.step === 'answer') {
    if (can.length) return play(can[0]!);
    if (s.pending!.canDoubt && level > 1) {
      // a big hand is more likely to be hiding the colour
      const n = s.players.find((x) => x.id === s.pending!.by)?.hand.length ?? 0;
      if (rng() < Math.min(0.4, 0.05 + n * 0.04)) return { t: 'doubt' };
    }
    return { t: 'take' };
  }
  if (s.step === 'drawn') return can.length ? play(can[0]!) : { t: 'keep' };
  if (!can.length) return { t: 'draw' };
  if (rng() < [1, 0.3, 0][level - 1]!) return play(can[Math.floor(rng() * can.length)]!);

  const danger = next.hand.length <= 2;
  const hasColour = p.hand.some((c) => colourOf(c) === s.colour);
  const same = (c: number) => p.hand.filter((x) => colourOf(x) === colourOf(c)).length;
  const value = (c: number) => {
    const k = kindOf(c);
    if (k === FOUR) return hasColour ? (danger ? 12 : -40) : danger ? 60 : -5;
    if (k === PRISM) return danger ? 5 : -10;
    let v = 10 + same(c) * 3 + pointsOf(c) / 4;
    if (k >= PAUSE) v += danger ? 30 : -2;
    if (s.seven && k === 7) v += (p.hand.length - 1 - Math.min(...s.players.filter((x) => x !== p).map((x) => x.hand.length))) * 6;
    if (s.seven && k === 0) v += (p.hand.length - 1 - s.players[step(s, -1)]!.hand.length) * 6;
    return v;
  };
  return play(can.reduce((b, c) => (value(c) > value(b) ? c : b)));
}
