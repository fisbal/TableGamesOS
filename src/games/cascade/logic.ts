/**
 * CASCADE — an original "build 1 to 12" shedding card game.
 *
 * Each player has a personal stock (face down, top card visible) and four
 * personal discard piles. In the middle are four shared ladders that must be
 * built in order 1, 2, 3 … 12. Star cards (0) are wild. A ladder that reaches
 * 12 is cleared and its cards are recycled into the draw pile.
 * On your turn: refill your hand to 5, play as many cards as you can onto the
 * ladders (from hand, stock top, or your discard tops; an emptied hand is
 * refilled immediately), then end your turn by placing one hand card on one of
 * your discard piles. First player to empty their stock wins.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { robotLevel, botLevel } from '../../shared/level';
import { shuffle } from '../../shared/rng';

export const STAR = 0;
export const HAND_SIZE = 5;
export const LADDERS = 4;
export const DISCARDS = 4;
export const TOP = 12;

export interface CPlayer {
  id: string;
  stock: number[]; // last = top
  hand: number[];
  discards: number[][]; // 4 piles, last = top
}

export interface CState {
  players: CPlayer[];
  ladders: number[][]; // cards placed; ladder value = length
  draw: number[];
  recycle: number[];
  turn: number; // index into players
  winner: string | null;
  turnCount: number;
  lastMove: LastMove | null;
  /** robot strength 1..3 (missing in tables saved by older versions) */
  level?: number;
}

export interface LastMove {
  playerId: string;
  kind: 'play' | 'discard' | 'pass';
  card?: number;
  from?: Source['kind'];
  ladder?: number;
  pile?: number;
  cleared?: boolean;
}

export type Source = { kind: 'hand'; index: number } | { kind: 'stock' } | { kind: 'discard'; pile: number };

export type CAction =
  | { type: 'play'; from: Source; ladder: number }
  | { type: 'discard'; index: number; pile: number }
  | { type: 'pass' };

export interface CView {
  me: { hand: number[] } | null;
  players: {
    id: string;
    stockCount: number;
    stockTop: number | null;
    handCount: number;
    discards: number[][];
  }[];
  ladders: { next: number; top: number | null; count: number }[];
  drawCount: number;
  turnPlayer: string;
  winner: string | null;
  turnCount: number;
  lastMove: LastMove | null;
}

export function buildDeck(copies: number): number[] {
  const deck: number[] = [];
  for (let c = 0; c < copies; c++) {
    for (let n = 1; n <= TOP; n++) for (let k = 0; k < 12; k++) deck.push(n);
    for (let k = 0; k < 18; k++) deck.push(STAR);
  }
  return deck;
}

export function stockSizeFor(players: number, option: string | number): number {
  if (option !== 'auto' && Number(option) > 0) return Number(option);
  if (players <= 4) return 30;
  return 20;
}

function clone(s: CState): CState {
  return {
    ...s,
    players: s.players.map((p) => ({
      ...p,
      stock: p.stock.slice(),
      hand: p.hand.slice(),
      discards: p.discards.map((d) => d.slice()),
    })),
    ladders: s.ladders.map((l) => l.slice()),
    draw: s.draw.slice(),
    recycle: s.recycle.slice(),
  };
}

function drawOne(s: CState, rng: Rng): number | undefined {
  if (s.draw.length === 0 && s.recycle.length > 0) {
    s.draw = shuffle(s.recycle, rng);
    s.recycle = [];
  }
  return s.draw.pop();
}

function refill(s: CState, p: CPlayer, rng: Rng) {
  while (p.hand.length < HAND_SIZE) {
    const c = drawOne(s, rng);
    if (c === undefined) break;
    p.hand.push(c);
  }
}

export function canPlace(card: number, ladder: number[]): boolean {
  return card === STAR || card === ladder.length + 1;
}

function nextActive(s: CState, from: number): number {
  return (from + 1) % s.players.length;
}

export const cascade: GameModule<CState, CAction, CView> = {
  id: 'cascade',
  minPlayers: 2,
  maxPlayers: 10,
  options: [
    robotLevel,
    {
      key: 'stock',
      label: 'opt.stock',
      default: 'auto',
      choices: [
        { value: 'auto', label: 'opt.stock.auto' },
        { value: 10, label: 'opt.stock.10' },
        { value: 20, label: 'opt.stock.20' },
        { value: 30, label: 'opt.stock.30' },
      ],
    },
  ],

  setup(players: PlayerRef[], options, rng) {
    const n = players.length;
    const stock = stockSizeFor(n, options.stock ?? 'auto');
    // Enough cards for stocks + hands + a healthy draw pile.
    const needed = n * (stock + HAND_SIZE) + 40;
    const copies = Math.max(1, Math.ceil(needed / 162));
    let deck = shuffle(buildDeck(copies), rng);
    const ps: CPlayer[] = players.map((p) => ({
      id: p.id,
      stock: deck.splice(0, stock),
      hand: [],
      discards: [[], [], [], []],
    }));
    const s: CState = {
      players: ps,
      ladders: [[], [], [], []],
      draw: deck,
      recycle: [],
      turn: Math.floor(rng() * n),
      winner: null,
      turnCount: 1,
      lastMove: null,
      level: botLevel(options),
    };
    // Everyone holds a hand from the start (refilled to 5 at each turn).
    for (const p of s.players) refill(s, p, rng);
    return s;
  },

  apply(state, playerId, action, rng) {
    if (state.winner) return { ok: false, error: 'err.gameOver' };
    const cur = state.players[state.turn];
    if (!cur || cur.id !== playerId) return { ok: false, error: 'err.notYourTurn' };
    const s = clone(state);
    const p = s.players[s.turn];

    if (action?.type === 'play') {
      const li = action.ladder;
      if (!Number.isInteger(li) || li < 0 || li >= LADDERS) return { ok: false, error: 'err.badMove' };
      const ladder = s.ladders[li];
      let card: number | undefined;
      const from = action.from;
      if (from?.kind === 'hand') card = p.hand[from.index];
      else if (from?.kind === 'stock') card = p.stock[p.stock.length - 1];
      else if (from?.kind === 'discard') {
        if (!Number.isInteger(from.pile) || from.pile < 0 || from.pile >= DISCARDS) return { ok: false, error: 'err.badMove' };
        const d = p.discards[from.pile];
        card = d[d.length - 1];
      }
      if (card === undefined) return { ok: false, error: 'err.badMove' };
      if (!canPlace(card, ladder)) return { ok: false, error: 'err.cantPlace' };

      if (from.kind === 'hand') p.hand.splice(from.index, 1);
      else if (from.kind === 'stock') p.stock.pop();
      else p.discards[from.pile].pop();
      ladder.push(card);

      let cleared = false;
      if (ladder.length === TOP) {
        s.recycle.push(...ladder);
        s.ladders[li] = [];
        cleared = true;
      }
      s.lastMove = { playerId, kind: 'play', card, from: from.kind, ladder: li, cleared, pile: from.kind === 'discard' ? from.pile : undefined };

      if (p.stock.length === 0) {
        s.winner = p.id;
        return { ok: true, state: s };
      }
      if (p.hand.length === 0) refill(s, p, rng);
      return { ok: true, state: s };
    }

    if (action?.type === 'discard') {
      const { index, pile } = action;
      if (!Number.isInteger(pile) || pile < 0 || pile >= DISCARDS) return { ok: false, error: 'err.badMove' };
      const card = p.hand[index];
      if (card === undefined) return { ok: false, error: 'err.badMove' };
      p.hand.splice(index, 1);
      p.discards[pile].push(card);
      s.lastMove = { playerId, kind: 'discard', card, pile };
      endTurn(s, rng);
      return { ok: true, state: s };
    }

    if (action?.type === 'pass') {
      // Only allowed when you have no card to discard (deck exhausted).
      if (p.hand.length > 0) return { ok: false, error: 'err.mustDiscard' };
      s.lastMove = { playerId, kind: 'pass' };
      endTurn(s, rng);
      return { ok: true, state: s };
    }

    return { ok: false, error: 'err.badMove' };
  },

  view(s, playerId) {
    const me = s.players.find((p) => p.id === playerId);
    return {
      me: me ? { hand: me.hand.slice() } : null,
      players: s.players.map((p) => ({
        id: p.id,
        stockCount: p.stock.length,
        stockTop: p.stock.length ? p.stock[p.stock.length - 1] : null,
        handCount: p.hand.length,
        discards: p.discards.map((d) => d.slice()),
      })),
      ladders: s.ladders.map((l) => ({
        next: l.length + 1,
        top: l.length ? l[l.length - 1] : null,
        count: l.length,
      })),
      drawCount: s.draw.length + s.recycle.length,
      turnPlayer: s.players[s.turn].id,
      winner: s.winner,
      turnCount: s.turnCount,
      lastMove: s.lastMove,
    };
  },

  activePlayers(s) {
    return s.winner ? [] : [s.players[s.turn].id];
  },

  result(s) {
    return s.winner ? { winners: [s.winner] } : null;
  },

  bot: (s, id, rng) => cascadeBot(s, id, rng),

  onPlayerLeave(state, playerId, rng) {
    const idx = state.players.findIndex((p) => p.id === playerId);
    if (idx < 0 || state.winner) return state;
    const s = clone(state);
    const [gone] = s.players.splice(idx, 1);
    // Their cards go back into circulation.
    s.recycle.push(...gone.stock, ...gone.hand, ...gone.discards.flat());
    if (s.players.length === 1) {
      s.winner = s.players[0].id;
      s.turn = 0;
      return s;
    }
    if (idx < s.turn) s.turn -= 1;
    else if (idx === s.turn) {
      s.turn = s.turn % s.players.length;
      s.turnCount += 1;
      refill(s, s.players[s.turn], rng);
    }
    return s;
  },
};

function endTurn(s: CState, rng: Rng) {
  s.turn = nextActive(s, s.turn);
  s.turnCount += 1;
  refill(s, s.players[s.turn], rng);
}

/* ---------------------------------------------------------------- robot */

type Src = { from: Source; card: number };

/**
 * Three robots. Easy often overlooks a card, Medium races its stock with simple
 * rules, Hard searches for the cheapest way to free its stock and does not open
 * a ladder for the next player. All of them only use what a player can see.
 */
export function cascadeBot(s: CState, playerId: string, rng: Rng = () => 0.99): CAction | null {
  const p = s.players[s.turn];
  if (!p || p.id !== playerId || s.winner) return null;
  const level = s.level ?? 2;
  const stockTop = p.stock[p.stock.length - 1];
  const nexts = s.ladders.map((l) => l.length + 1);

  // 1. Stock card fits somewhere: play it (prefer an exact fit over a star slot).
  if (stockTop !== undefined) {
    const li = stockTop === STAR ? bestLadderForStar(nexts) : nexts.indexOf(stockTop);
    if (li >= 0) return { type: 'play', from: { kind: 'stock' }, ladder: li };
  }

  const sources: Src[] = [
    ...p.discards.flatMap((d, pile): Src[] => (d.length ? [{ from: { kind: 'discard', pile }, card: d[d.length - 1] }] : [])),
    ...p.hand.map((card, index): Src => ({ from: { kind: 'hand', index }, card })),
  ];
  const stars = sources.filter((x) => x.card === STAR);

  if (level === 1) {
    // a beginner misses a card now and then, saves no star, and discards without a plan
    const seen = sources.filter((c) => c.card !== STAR && nexts.includes(c.card));
    if (seen.length && (!p.hand.length || rng() > 0.15)) {
      const x = seen[Math.floor(rng() * seen.length)];
      return { type: 'play', from: x.from, ladder: nexts.indexOf(x.card) };
    }
    if (stars.length && (!p.hand.length || rng() < 0.7)) {
      // drawn to the ladder closest to the stock card
      const goal = stockTop ?? TOP;
      const li = nexts.reduce((b, v, i) => (v < goal && (nexts[b] >= goal || v > nexts[b]) ? i : b), 0);
      return { type: 'play', from: stars[0].from, ladder: li };
    }
    if (!p.hand.length) return { type: 'pass' };
    if (rng() < 0.35) return { type: 'discard', index: Math.floor(rng() * p.hand.length), pile: Math.floor(rng() * DISCARDS) };
    return bestDiscard(p, stockTop);
  }

  // 2. Climb a ladder towards the stock card if we can get there.
  if (stockTop !== undefined && stockTop !== STAR) {
    if (level >= 3) {
      const plan = climb(s, p, stockTop);
      if (plan) return plan;
    } else if (rng() > 0.2)
      for (let li = 0; li < LADDERS; li++) {
        const need = stockTop - nexts[li];
        if (need <= 0) continue;
        const have = new Set(sources.filter((x) => x.card !== STAR).map((x) => x.card));
        let missing = 0;
        for (let v = nexts[li]; v < stockTop; v++) if (!have.has(v)) missing++;
        if (missing > stars.length) continue;
        const exact = sources.find((x) => x.card === nexts[li]);
        if (exact) return { type: 'play', from: exact.from, ladder: li };
        if (stars.length) return { type: 'play', from: stars[0].from, ladder: li };
      }
  }

  // 3. Free numbered cards: discard tops first, then the hand.
  if (level >= 3) {
    const a = emptyHand(s, p) ?? tidyPlay(s, p, sources, nexts);
    if (a) return a;
  } else
    for (const x of sources) {
      if (x.card === STAR) continue;
      const li = nexts.indexOf(x.card);
      if (li >= 0) return { type: 'play', from: x.from, ladder: li };
    }

  // 4. End the turn on a discard pile.
  if (p.hand.length === 0) return { type: 'pass' };
  if (level >= 3) return bestDiscard(p, stockTop);
  let index = 0;
  p.hand.forEach((c, i) => {
    const cur = p.hand[index];
    if (cur === STAR || (c !== STAR && c > cur)) index = i;
  });
  const card = p.hand[index];
  const tops = p.discards.map((d) => (d.length ? d[d.length - 1] : null));
  let pile = tops.findIndex((t) => t !== null && t !== STAR && (t === card || t === card + 1));
  if (pile < 0) pile = tops.findIndex((t) => t === null);
  if (pile < 0) {
    pile = 0;
    tops.forEach((t, i) => {
      if ((t ?? 0) > (tops[pile] ?? 0)) pile = i;
    });
  }
  return { type: 'discard', index, pile };
}

/** First card of the climb to `goal` that spends the fewest stars, digging through the discard piles. */
function climb(s: CState, p: CPlayer, goal: number): CAction | null {
  let best: { cost: number; first: CAction } | null = null;
  let budget = 3000;
  const hand = p.hand.slice();
  const depth = p.discards.map((d) => d.length);
  const go = (li: number, v: number, cost: number, first: CAction | null) => {
    if (budget-- < 0 || (best && cost >= best.cost)) return;
    if (v === goal) {
      if (first) best = { cost, first };
      return;
    }
    for (const want of [v, STAR]) {
      const c = cost + (want === STAR ? 10 : 0.1);
      for (let d = 0; d < DISCARDS; d++) {
        if (!depth[d] || p.discards[d][depth[d] - 1] !== want) continue;
        depth[d]--;
        go(li, v + 1, c - 0.05, first ?? { type: 'play', from: { kind: 'discard', pile: d }, ladder: li });
        depth[d]++;
      }
      const i = hand.indexOf(want);
      if (i >= 0) {
        hand[i] = -1;
        go(li, v + 1, c, first ?? { type: 'play', from: { kind: 'hand', index: i }, ladder: li });
        hand[i] = want;
      }
    }
  };
  s.ladders.forEach((l, li) => {
    if (l.length + 1 < goal) go(li, l.length + 1, 0, null);
  });
  return best ? (best as { first: CAction }).first : null;
}

/** Playing the whole hand brings five new cards: find an order that does it (one star at most). */
function emptyHand(s: CState, p: CPlayer): CAction | null {
  if (!p.hand.length || p.hand.filter((c) => c === STAR).length > 1) return null;
  const go = (hand: number[], at: number[]): CAction | null => {
    for (let i = 0; i < hand.length; i++) {
      if (hand.indexOf(hand[i]) < i) continue;
      const done = new Set<number>();
      for (let li = 0; li < LADDERS; li++) {
        if (done.has(at[li]) || (hand[i] !== STAR && hand[i] !== at[li])) continue;
        done.add(at[li]);
        const rest = hand.filter((_, k) => k !== i);
        const next = at.map((v, k) => (k === li ? (v % TOP) + 1 : v));
        if (!rest.length || go(rest, next)) return { type: 'play', from: { kind: 'hand', index: p.hand.indexOf(hand[i]) }, ladder: li };
      }
    }
    return null;
  };
  return go(p.hand, s.ladders.map((l) => l.length + 1));
}

/** Plays a loose card unless that brings the next player closer to freeing their stock. */
function tidyPlay(s: CState, p: CPlayer, sources: Src[], nexts: number[]): CAction | null {
  const mine = p.stock[p.stock.length - 1];
  const rival = s.players[nextActive(s, s.turn)];
  const theirs = rival.stock[rival.stock.length - 1];
  for (const x of sources) {
    if (x.card === STAR) continue;
    const li = nexts.indexOf(x.card);
    if (li < 0) continue;
    const gap = (goal: number, from: number) => (goal >= from ? goal - from : 99);
    const helps = s.draw.length + s.recycle.length > 20 && theirs !== STAR && gap(theirs, x.card + 1) <= 2 && gap(mine ?? 0, x.card + 1) > gap(theirs, x.card + 1);
    if (!helps) return { type: 'play', from: x.from, ladder: li };
  }
  return null;
}

/** Keeps runs going down on the discard piles and holds on to stars and to cards that lead to the stock. */
function bestDiscard(p: CPlayer, goal: number | undefined): CAction {
  let best = { v: -1e9, index: 0, pile: 0 };
  p.hand.forEach((card, index) => {
    p.discards.forEach((d, pile) => {
      const top = d.length ? d[d.length - 1] : null;
      let v = card === STAR ? -200 : 0;
      if (top === null) v += 6 + card / 3;
      else if (top === card + 1) v += 20;
      else if (top === card) v += 14;
      else if (top > card) v += 4 - (top - card) / 3;
      else v -= 6 + (card - top) / 2 + (top === STAR ? 60 : 0);
      if (goal && card < goal && goal - card <= 4) v -= 5;
      if (p.hand.indexOf(card) !== index) v += 3;
      if (v > best.v) best = { v, index, pile };
    });
  });
  return { type: 'discard', index: best.index, pile: best.pile };
}

function bestLadderForStar(nexts: number[]): number {
  // A star from the stock: put it where it helps least for opponents (the highest ladder).
  let best = 0;
  nexts.forEach((n, i) => {
    if (n > nexts[best]) best = i;
  });
  return best;
}
