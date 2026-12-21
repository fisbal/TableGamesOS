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

  bot: (s, id) => cascadeBot(s, id),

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

/** A sensible robot: race the stock, keep stars for when they free the stock,
 *  play discard tops before hand cards, and keep discard piles tidy. */
export function cascadeBot(s: CState, playerId: string): CAction | null {
  const p = s.players[s.turn];
  if (!p || p.id !== playerId || s.winner) return null;
  const stockTop = p.stock[p.stock.length - 1];
  const nexts = s.ladders.map((l) => l.length + 1);

  // 1. Stock card fits somewhere: play it (prefer an exact fit over a star slot).
  if (stockTop !== undefined) {
    const li = stockTop === STAR ? bestLadderForStar(nexts) : nexts.indexOf(stockTop);
    if (li >= 0) return { type: 'play', from: { kind: 'stock' }, ladder: li };
  }

  type Src = { from: Source; card: number };
  const sources: Src[] = [
    ...p.discards.flatMap((d, pile): Src[] => (d.length ? [{ from: { kind: 'discard', pile }, card: d[d.length - 1] }] : [])),
    ...p.hand.map((card, index): Src => ({ from: { kind: 'hand', index }, card })),
  ];
  const stars = sources.filter((x) => x.card === STAR);

  // 2. Climb a ladder towards the stock card if we can get there.
  if (stockTop !== undefined && stockTop !== STAR) {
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
  for (const x of sources) {
    if (x.card === STAR) continue;
    const li = nexts.indexOf(x.card);
    if (li >= 0) return { type: 'play', from: x.from, ladder: li };
  }

  // 4. End the turn on a discard pile.
  if (p.hand.length === 0) return { type: 'pass' };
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

function bestLadderForStar(nexts: number[]): number {
  // A star from the stock: put it where it helps least for opponents (the highest ladder).
  let best = 0;
  nexts.forEach((n, i) => {
    if (n > nexts[best]) best = i;
  });
  return best;
}
