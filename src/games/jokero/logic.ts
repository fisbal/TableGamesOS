/**
 * JOKERO — a rummy game of secret missions for 2 to 10 players.
 *
 * Everyone works on a secret mission: a combination of sets, runs and suits to
 * gather in hand. A turn is: draw (stock or discard pile), lay down cards if
 * possible, discard. Once a mission is on the table its owner may add cards to
 * any combination and lay new sets, to empty their hand. The round ends when a
 * hand is empty or when every mission is done; those who missed keep theirs.
 * The first to complete the chosen number of missions wins at once.
 *
 * Our own twists on the rummy family: missions come in three levels and get
 * harder as you advance (which keeps the table close), some ask for cards of
 * one suit or one colour, and a missed mission can be traded for another one.
 *
 * Cards: `54 * deck + v`, v = suit * 13 + rank (0 = ace) as in the solo games,
 * 52 and 53 are Jokers. Jokers and 2s are wild.
 */
import type { GameModule, Rng } from '../../shared/types';
import { robotLevel, botLevel } from '../../shared/level';
import { shuffle } from '../../shared/rng';

/* ------------------------------------------------------------------ cards */

export const faceOf = (c: number) => c % 54;
export const isJoker = (c: number) => faceOf(c) >= 52;
export const suitOf = (c: number) => (isJoker(c) ? -1 : Math.floor(faceOf(c) / 13));
/** 1 = ace … 13 = king, 0 = Joker */
export const rankOf = (c: number) => (isJoker(c) ? 0 : (faceOf(c) % 13) + 1);
export const isWild = (c: number) => isJoker(c) || rankOf(c) === 2;
export const cardOf = (suit: number, rank: number, deck = 0) => deck * 54 + suit * 13 + rank - 1;
export const jokerOf = (k: number, deck = 0) => deck * 54 + 52 + k;

export const HAND = 13;
export const decksFor = (players: number) => (players <= 5 ? 2 : players <= 7 ? 3 : 4);

/** Hand order: by rank (ace after the king) or by suit; wild cards last. */
export function sortHand(h: number[], by: 'rank' | 'suit' = 'rank'): number[] {
  const r = (c: number) => (rankOf(c) === 1 ? 14 : rankOf(c));
  // suits alternate black and red so neighbours are easy to tell apart
  const s = (c: number) => suitOf(c);
  const wild = (c: number) => (isJoker(c) ? 2 : isWild(c) ? 1 : 0);
  return h.slice().sort((a, b) => wild(a) - wild(b) || (by === 'rank' ? r(a) - r(b) || s(a) - s(b) : s(a) - s(b) || r(a) - r(b)) || a - b);
}

/* --------------------------------------------------------------- missions */

/** set: one rank · run: ranks in a row · tint: a run all red or all black · line: a run in one suit · suit: any cards of one suit */
export type Kind = 'set' | 'run' | 'tint' | 'line' | 'suit';
export interface Part {
  k: Kind;
  n: number;
}
export interface Mission {
  id: string;
  level: 1 | 2 | 3;
  parts: Part[];
}

const M = (id: string, level: 1 | 2 | 3, ...parts: [Kind, number][]): Mission => ({ id, level, parts: parts.map(([k, n]) => ({ k, n })) });

export const MISSIONS: Mission[] = [
  M('twins', 1, ['set', 4], ['set', 3]),
  M('stroll', 1, ['run', 5], ['set', 3]),
  M('stairs', 1, ['run', 7]),
  M('bouquet', 1, ['suit', 7]),
  M('sunset', 1, ['tint', 4], ['set', 3]),
  M('garden', 1, ['suit', 5], ['set', 3]),
  M('bridges', 1, ['run', 5], ['run', 4]),
  M('spark', 1, ['line', 3], ['set', 3]),
  M('hedges', 1, ['suit', 5], ['suit', 4]),
  M('square', 1, ['set', 4], ['run', 4]),

  M('trio', 2, ['set', 3], ['set', 3], ['set', 3]),
  M('seventh', 2, ['run', 8]),
  M('pillars', 2, ['set', 4], ['set', 4]),
  M('voyage', 2, ['run', 6], ['set', 4]),
  M('arrow', 2, ['line', 4], ['run', 4]),
  M('velvet', 2, ['tint', 7]),
  M('meadow', 2, ['suit', 8]),
  M('rails', 2, ['run', 6], ['run', 5]),
  M('lightning', 2, ['line', 4], ['line', 3]),
  M('orchard', 2, ['suit', 6], ['set', 4]),
  M('harbour', 2, ['tint', 5], ['tint', 4]),
  M('comet', 2, ['line', 5]),

  M('summit', 3, ['run', 10]),
  M('fortress', 3, ['set', 5], ['set', 4]),
  M('palace', 3, ['set', 4], ['set', 3], ['run', 4]),
  M('swords', 3, ['line', 4], ['line', 4]),
  M('forest', 3, ['suit', 9]),
  M('aurora', 3, ['tint', 5], ['tint', 5]),
  M('rapids', 3, ['line', 6]),
  M('caravan', 3, ['run', 6], ['run', 6]),
  M('crown', 3, ['line', 5], ['set', 4]),
  M('eclipse', 3, ['tint', 8]),
];
export const missionById = (id: string) => MISSIONS.find((m) => m.id === id)!;

/** Level of the next mission: the first ones are gentle, the last ones are not. */
export function levelFor(done: number, goal: number): 1 | 2 | 3 {
  const x = (done + 1) / goal;
  return x <= 0.34 ? 1 : x <= 0.72 ? 2 : 3;
}

/* ----------------------------------------------------------------- solver */

/** What a part is aiming at: a rank for sets, a first position for runs, a suit or colour. */
interface Aim {
  start: number; // rank of a set, first position of a run (1 = low ace … 14 = high ace), 0 for `suit`
  tone: number; // suit for line and suit, 0 black / 1 red for tint, -1 otherwise
}

export const TOP = 14;
const rankAt = (pos: number) => (pos === 14 ? 1 : pos);
const fitsTone = (k: Kind, tone: number, c: number) => (k === 'line' || k === 'suit' ? suitOf(c) === tone : k === 'tint' ? suitOf(c) % 2 === tone : true);
const isRun = (k: Kind) => k === 'run' || k === 'tint' || k === 'line';

function aimsFor(p: Part): Aim[] {
  const out: Aim[] = [];
  if (p.k === 'set') {
    for (let r = 1; r <= 13; r++) if (r !== 2) out.push({ start: r, tone: -1 });
  } else if (p.k === 'suit') {
    for (let s = 0; s < 4; s++) out.push({ start: 0, tone: s });
  } else {
    const tones = p.k === 'line' ? [0, 1, 2, 3] : p.k === 'tint' ? [0, 1] : [-1];
    for (let s = 1; s + p.n - 1 <= TOP; s++) for (const tone of tones) out.push({ start: s, tone });
  }
  return out;
}

export interface Group {
  k: Kind;
  start: number;
  tone: number;
  /** one entry per place, null where a card is missing */
  cards: (number | null)[];
}
export interface Plan {
  /** cards still missing (0 = the mission can be laid down) */
  need: number;
  /** real (not wild) cards already in place */
  real: number;
  groups: Group[];
}

/** Each combination needs at least this many real cards; wild cards do the rest. */
export const MIN_REAL = 2;

/**
 * The plan closest to completing `parts` with this hand. Exact for a given aim
 * per part (bipartite matching of places and cards), over every useful aim.
 */
export function solve(hand: number[], parts: Part[]): Plan {
  const real = hand.filter((c) => !isWild(c));
  const wilds = hand.filter(isWild).sort((a, b) => Number(isJoker(a)) - Number(isJoker(b)));
  const size = parts.reduce((a, p) => a + p.n, 0);

  // every aim with the cards that suit each of its places, best first
  const choices = parts.map((p) => {
    const list = aimsFor(p).map((aim) => {
      const masks: number[] = [];
      let hits = 0;
      if (isRun(p.k)) {
        for (let i = 0; i < p.n; i++) {
          let m = 0;
          for (let j = 0; j < real.length; j++) if (rankOf(real[j]!) === rankAt(aim.start + i) && fitsTone(p.k, aim.tone, real[j]!)) m |= 1 << j;
          masks.push(m);
          if (m) hits++;
        }
      } else {
        let m = 0;
        let count = 0;
        for (let j = 0; j < real.length; j++)
          if (p.k === 'set' ? rankOf(real[j]!) === aim.start : suitOf(real[j]!) === aim.tone) {
            m |= 1 << j;
            count++;
          }
        for (let i = 0; i < p.n; i++) masks.push(m);
        hits = Math.min(p.n, count);
      }
      return { aim, masks, hits };
    });
    return list.sort((a, b) => b.hits - a.hits);
  });
  const bestRest = parts.map((_, i) => choices.slice(i + 1).reduce((a, c) => a + c[0]!.hits, 0));

  let best: { need: number; real: number; picks: number[]; slotOf: Int8Array } | null = null;
  const picks: number[] = [];

  const evaluate = () => {
    const masks: number[] = [];
    const partOf: number[] = [];
    picks.forEach((c, i) => choices[i]![c]!.masks.forEach((m) => (masks.push(m), partOf.push(i))));
    for (const flip of [false, true]) {
      const slotOf = new Int8Array(real.length).fill(-1);
      const got = new Array(parts.length).fill(0);
      let seen = 0;
      const place = (slot: number): boolean => {
        for (let j = 0; j < real.length; j++) {
          const bit = 1 << j;
          if (!(masks[slot]! & bit) || seen & bit) continue;
          seen |= bit;
          if (slotOf[j]! < 0 || place(slotOf[j]!)) {
            slotOf[j] = slot;
            return true;
          }
        }
        return false;
      };
      let matched = 0;
      for (let q = 0; q < masks.length; q++) {
        const slot = flip ? masks.length - 1 - q : q;
        seen = 0;
        if (masks[slot] && place(slot)) matched++;
      }
      for (let j = 0; j < real.length; j++) if (slotOf[j]! >= 0) got[partOf[slotOf[j]!]!]++;
      const short = got.reduce((a: number, g: number) => a + Math.max(0, MIN_REAL - g), 0);
      const missing = size - matched - wilds.length;
      const need = Math.max(0, missing, short);
      if (!best || need < best.need || (need === best.need && matched > best.real)) best = { need, real: matched, picks: picks.slice(), slotOf };
      if (short <= Math.max(0, missing)) break; // the other order cannot do better
    }
  };
  const walk = (i: number, sum: number) => {
    if (i === parts.length) return evaluate();
    // equal neighbours (3 + 3 of a kind): try each pair of aims once
    const from = i > 0 && parts[i]!.k === parts[i - 1]!.k && parts[i]!.n === parts[i - 1]!.n ? picks[i - 1]! : 0;
    for (let c = from; c < choices[i]!.length; c++) {
      const most = sum + choices[i]![c]!.hits + bestRest[i]!;
      if (best && most <= (best as { real: number }).real && Math.max(0, size - most - wilds.length) >= (best as { need: number }).need) break;
      picks[i] = c;
      walk(i + 1, sum + choices[i]![c]!.hits);
    }
  };
  walk(0, 0);

  const b = best! as { need: number; real: number; picks: number[]; slotOf: Int8Array };
  const slots: (number | null)[] = new Array(size).fill(null);
  b.slotOf.forEach((slot, j) => slot >= 0 && (slots[slot] = real[j]!));
  let at = 0;
  const groups = parts.map((p, i) => {
    const aim = choices[i]![b.picks[i]!]!.aim;
    let cards = slots.slice(at, at + p.n);
    at += p.n;
    if (!isRun(p.k)) cards = [...sortHand(cards.filter((c): c is number => c !== null)), ...cards.filter((c) => c === null)];
    return { k: p.k, start: aim.start, tone: aim.tone, cards };
  });
  // wild cards fill the gaps, the emptiest places of the most advanced groups first
  const pool = wilds.slice();
  for (const g of groups.slice().sort((x, y) => x.cards.filter((c) => c === null).length - y.cards.filter((c) => c === null).length))
    for (let i = 0; i < g.cards.length && pool.length; i++) if (g.cards[i] === null) g.cards[i] = pool.shift()!;
  return { need: b.need, real: b.real, groups };
}

/* ------------------------------------------------------------ on the table */

export interface Meld {
  id: number;
  owner: string;
  k: Kind;
  start: number;
  tone: number;
  cards: number[];
}

/** Where a card can join a combination: at the low end, the high end (runs) or simply in it. */
export function endsFor(m: Pick<Meld, 'k' | 'start' | 'tone' | 'cards'>, c: number): ('lo' | 'hi')[] {
  if (m.k === 'set') return isWild(c) || rankOf(c) === m.start ? ['hi'] : [];
  if (m.k === 'suit') return isWild(c) || suitOf(c) === m.tone ? ['hi'] : [];
  const out: ('lo' | 'hi')[] = [];
  const ok = (pos: number) => pos >= 1 && pos <= TOP && (isWild(c) || (rankOf(c) === rankAt(pos) && fitsTone(m.k, m.tone, c)));
  if (ok(m.start + m.cards.length)) out.push('hi');
  if (ok(m.start - 1)) out.push('lo');
  return out;
}

/** Adds cards to a combination, in whatever order works. Null when one does not fit. */
export function extend(m: Meld, cards: number[], prefer?: 'lo' | 'hi'): Meld | null {
  let cur: Meld = { ...m, cards: m.cards.slice() };
  let left = sortHand(cards); // real cards first, wild cards go where there is room
  while (left.length) {
    const next = left.find((c) => endsFor(cur, c).length);
    if (next === undefined) return null;
    const ends = endsFor(cur, next);
    const end = prefer && ends.includes(prefer) ? prefer : ends[0]!;
    cur = end === 'hi' ? { ...cur, cards: [...cur.cards, next] } : { ...cur, start: isRun(cur.k) ? cur.start - 1 : cur.start, cards: [next, ...cur.cards] };
    left = left.filter((c) => c !== next);
  }
  return cur;
}

/** A new set, allowed once your mission is done: 3 or more of a rank, at least two of them real. */
export function readSet(cards: number[]): number | null {
  const real = cards.filter((c) => !isWild(c));
  if (cards.length < 3 || real.length < MIN_REAL) return null;
  return real.every((c) => rankOf(c) === rankOf(real[0]!)) ? rankOf(real[0]!) : null;
}

/* ------------------------------------------------------------------ state */

export interface MPlayer {
  id: string;
  hand: number[];
  mission: string;
  done: string[]; // completed missions, oldest first
  laid: boolean; // mission completed this round
  missed: boolean; // same mission as last round: it may be traded before the first draw
  gone?: boolean;
}

export type MLog =
  | { by: string; kind: 'draw'; from: 'stock' | 'pile'; card?: number } // the card only when everyone saw it
  | { by: string; kind: 'lay'; melds: number[] }
  | { by: string; kind: 'add'; meld: number; cards: number[] }
  | { by: string; kind: 'discard'; card: number }
  | { by: string; kind: 'trade' };

export interface RoundResult {
  round: number;
  /** who emptied their hand; null when the round ended another way */
  out: string | null;
  why: 'out' | 'all' | 'stock';
  lines: { id: string; mission: string | null; ok: boolean; done: number }[];
}

export interface MState {
  goal: number;
  level: number;
  players: MPlayer[];
  stock: number[]; // next card at the end
  pile: number[]; // discards, top at the end
  melds: Meld[];
  nextMeld: number;
  round: number;
  first: number;
  turn: number;
  step: 'draw' | 'play';
  /** card just drawn (its owner sees it marked) and where it came from */
  drawn: { card: number; from: 'stock' | 'pile' } | null;
  reshuffles: number;
  last: MLog | null;
  lastRound: RoundResult | null;
  winners: string[] | null;
  seq: number;
}

export type MAction =
  | { t: 'draw'; from: 'stock' | 'pile' }
  | { t: 'lay'; cards?: number[] }
  | { t: 'set'; cards: number[] }
  | { t: 'add'; meld: number; cards: number[]; end?: 'lo' | 'hi' }
  | { t: 'discard'; card: number }
  | { t: 'trade' };

export interface MView {
  goal: number;
  round: number;
  hand: number[];
  mission: string | null; // yours
  canTrade: boolean;
  drawn: MState['drawn']; // only on your own turn
  players: { id: string; cards: number; done: string[]; laid: boolean; gone: boolean }[];
  melds: Meld[];
  stock: number;
  pileTop: number | null;
  pileUnder: number | null;
  pileCount: number;
  turn: string | null;
  step: 'draw' | 'play';
  last: MLog | null;
  lastRound: RoundResult | null;
  standings?: { id: string; score: number }[];
  seq: number;
}

/* ---------------------------------------------------------------- helpers */

const clone = (s: MState): MState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hand: p.hand.slice(), done: p.done.slice() })),
  stock: s.stock.slice(),
  pile: s.pile.slice(),
  melds: s.melds.slice(),
});
const live = (s: MState) => s.players.filter((p) => !p.gone);

function pickMission(s: MState, p: MPlayer, rng: Rng): string {
  const level = levelFor(p.done.length, s.goal);
  const mine = new Set([...p.done, p.mission]);
  const held = new Set(live(s).map((x) => x.mission));
  const all = MISSIONS.filter((m) => m.level === level && !mine.has(m.id));
  const free = all.filter((m) => !held.has(m.id));
  const from = free.length ? free : all;
  return from[Math.floor(rng() * from.length)]!.id;
}

function nextSeat(s: MState, from: number): number {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) if (!s.players[(from + k) % n]!.gone) return (from + k) % n;
  return from;
}

function startRound(s: MState, rng: Rng) {
  s.round += 1;
  const n = live(s).length;
  const deck: number[] = [];
  for (let c = 0; c < decksFor(n) * 54; c++) deck.push(c);
  s.stock = shuffle(deck, rng);
  s.melds = [];
  s.reshuffles = 0;
  s.drawn = null;
  s.last = null;
  s.step = 'draw';
  for (const p of s.players) {
    p.hand = p.gone ? [] : s.stock.splice(-HAND);
    if (p.gone) continue;
    if (!p.mission || p.laid) {
      p.mission = pickMission(s, p, rng);
      p.missed = false;
    } else p.missed = true;
    p.laid = false;
  }
  s.pile = [s.stock.pop()!];
  s.first = s.round === 1 ? Math.floor(rng() * s.players.length) : nextSeat(s, s.first);
  s.turn = s.first;
}

function endRound(s: MState, why: RoundResult['why'], out: string | null, rng: Rng) {
  s.lastRound = {
    round: s.round,
    out,
    why,
    // a missed mission stays secret: its owner keeps it
    lines: live(s).map((p) => ({ id: p.id, mission: p.laid ? p.mission : null, ok: p.laid, done: p.done.length })),
  };
  startRound(s, rng);
}

function finish(s: MState, winners: string[]) {
  s.winners = winners;
  s.drawn = null;
}

function nextTurn(s: MState, rng: Rng) {
  s.turn = nextSeat(s, s.turn);
  s.step = 'draw';
  s.drawn = null;
  if (!s.stock.length && !refill(s, rng)) endRound(s, 'stock', null, rng);
}

/** The discards become the new stock, twice at most; then the round is over. */
function refill(s: MState, rng: Rng): boolean {
  if (s.reshuffles >= 2 || s.pile.length < 2) return false;
  const top = s.pile.pop()!;
  s.stock = shuffle(s.pile, rng);
  s.pile = [top];
  s.reshuffles += 1;
  return true;
}

/** After cards were laid: did that end the round? */
function afterLaying(s: MState, me: MPlayer, rng: Rng) {
  if (!me.hand.length) return endRound(s, 'out', me.id, rng);
  if (live(s).every((p) => p.laid)) endRound(s, 'all', null, rng);
}

/* ------------------------------------------------------------------ rules */

export function apply(state: MState, playerId: string, a: MAction, rng: Rng): MState | { error: string } {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return { error: 'err.notPlayer' };
  if (state.winners) return { error: 'jokero.err.over' };
  if (idx !== state.turn) return { error: 'err.notYourTurn' };
  const s = clone(state);
  const me = s.players[idx]!;
  const owns = (cards: unknown): cards is number[] =>
    Array.isArray(cards) && cards.length > 0 && new Set(cards).size === cards.length && cards.every((c) => me.hand.includes(c));
  s.seq++;

  if (a.t === 'trade') {
    if (!me.missed || s.step !== 'draw') return { error: 'jokero.err.noTrade' };
    me.mission = pickMission(s, me, rng);
    me.missed = false;
    s.last = { by: me.id, kind: 'trade' };
    return s;
  }

  if (a.t === 'draw') {
    if (s.step !== 'draw') return { error: 'jokero.err.drawn' };
    const card = a.from === 'pile' ? s.pile.pop() : s.stock.pop();
    if (card === undefined) return { error: 'jokero.err.empty' };
    me.hand.push(card);
    me.missed = false;
    s.drawn = { card, from: a.from === 'pile' ? 'pile' : 'stock' };
    s.step = 'play';
    s.last = s.drawn.from === 'pile' ? { by: me.id, kind: 'draw', from: 'pile', card } : { by: me.id, kind: 'draw', from: 'stock' };
    return s;
  }

  if (s.step !== 'play') return { error: 'jokero.err.drawFirst' };

  if (a.t === 'lay') {
    if (me.laid) return { error: 'jokero.err.already' };
    if (a.cards && !owns(a.cards)) return { error: 'jokero.err.notYours' };
    const plan = solve(a.cards ?? me.hand, missionById(me.mission).parts);
    if (plan.need > 0) return { error: 'jokero.err.notReady' };
    const ids: number[] = [];
    for (const g of plan.groups) {
      const cards = g.cards as number[];
      ids.push(s.nextMeld);
      s.melds.push({ id: s.nextMeld++, owner: me.id, k: g.k, start: g.start, tone: g.tone, cards });
      me.hand = me.hand.filter((c) => !cards.includes(c));
    }
    me.laid = true;
    me.done.push(me.mission);
    s.last = { by: me.id, kind: 'lay', melds: ids };
    if (me.done.length >= s.goal) finish(s, [me.id]);
    else afterLaying(s, me, rng);
    return s;
  }

  if (a.t === 'set') {
    if (!me.laid) return { error: 'jokero.err.missionFirst' };
    if (!owns(a.cards)) return { error: 'jokero.err.notYours' };
    const rank = readSet(a.cards);
    if (rank === null) return { error: 'jokero.err.badSet' };
    s.melds.push({ id: s.nextMeld, owner: me.id, k: 'set', start: rank, tone: -1, cards: sortHand(a.cards) });
    me.hand = me.hand.filter((c) => !a.cards.includes(c));
    s.last = { by: me.id, kind: 'lay', melds: [s.nextMeld++] };
    afterLaying(s, me, rng);
    return s;
  }

  if (a.t === 'add') {
    if (!me.laid) return { error: 'jokero.err.missionFirst' };
    if (!owns(a.cards)) return { error: 'jokero.err.notYours' };
    const at = s.melds.findIndex((m) => m.id === a.meld);
    const next = at < 0 ? null : extend(s.melds[at]!, a.cards, a.end);
    if (!next) return { error: 'jokero.err.noFit' };
    s.melds[at] = next;
    me.hand = me.hand.filter((c) => !a.cards.includes(c));
    s.last = { by: me.id, kind: 'add', meld: a.meld, cards: a.cards.slice() };
    afterLaying(s, me, rng);
    return s;
  }

  if (a.t === 'discard') {
    if (!owns([a.card])) return { error: 'jokero.err.notYours' };
    if (s.drawn?.from === 'pile' && s.drawn.card === a.card && me.hand.length > 1) return { error: 'jokero.err.sameCard' };
    me.hand = me.hand.filter((c) => c !== a.card);
    s.pile.push(a.card);
    s.last = { by: me.id, kind: 'discard', card: a.card };
    if (!me.hand.length) endRound(s, 'out', me.id, rng);
    else nextTurn(s, rng);
    return s;
  }
  return { error: 'jokero.err.drawFirst' };
}

/* ------------------------------------------------- robots and the Hint button */

/** What a player knows on their turn: robots decide with this and nothing else. */
export interface Seat {
  hand: number[];
  parts: Part[];
  laid: boolean;
  melds: Meld[];
  pileTop: number | null;
  drawn: MState['drawn'];
  step: 'draw' | 'play';
  canTrade: boolean;
}

/** How close a hand is, counting near misses: higher is better. */
function promise(hand: number[], parts: Part[]): number {
  const plan = solve(hand, parts);
  return -plan.need * 100 + plan.real * 4;
}

/** Loose value of a card for a mission: neighbours, twins and same-suit company. */
function company(hand: number[], c: number, parts: Part[]): number {
  if (isWild(c)) return 1000;
  let v = 0;
  for (const p of parts)
    for (const d of hand) {
      if (d === c || isWild(d)) continue;
      const near = Math.min(Math.abs(rankOf(c) - rankOf(d)), Math.abs((rankOf(c) === 1 ? 14 : rankOf(c)) - (rankOf(d) === 1 ? 14 : rankOf(d))));
      if (p.k === 'set') v += near === 0 ? 3 : 0;
      else if (p.k === 'suit') v += suitOf(c) === suitOf(d) ? 1 : 0;
      else if (near > 0 && near < p.n && fitsTone(p.k, p.k === 'line' ? suitOf(d) : suitOf(d) % 2, c)) v += p.k === 'run' ? 0.6 : 1.2;
    }
  return v;
}

/** The card to let go: never one the plan uses, and the least useful of the rest. */
export function pickDiscard(seat: Seat): number {
  const locked = seat.drawn?.from === 'pile' && seat.hand.length > 1 ? seat.drawn.card : -1;
  const free = seat.hand.filter((c) => c !== locked);
  if (seat.laid) {
    // keep wild cards and pairs, drop the loners
    const twins = (c: number) => seat.hand.filter((d) => rankOf(d) === rankOf(c)).length;
    return free.slice().sort((a, b) => Number(isWild(a)) - Number(isWild(b)) || twins(a) - twins(b))[0]!;
  }
  const used = new Set(solve(seat.hand, seat.parts).groups.flatMap((g) => g.cards));
  const spare = free.filter((c) => !used.has(c) && !isWild(c));
  if (spare.length) return spare.sort((a, b) => company(seat.hand, a, seat.parts) - company(seat.hand, b, seat.parts))[0]!;
  // everything is in use: let go of what hurts least
  return free.slice().sort((a, b) => Number(isWild(a)) - Number(isWild(b)) || promise(seat.hand.filter((x) => x !== b), seat.parts) - promise(seat.hand.filter((x) => x !== a), seat.parts))[0]!;
}

export function decide(seat: Seat): MAction {
  const { hand, parts, melds } = seat;
  if (seat.step === 'draw') {
    if (seat.canTrade && solve(hand, parts).need >= 5) return { t: 'trade' };
    const top = seat.pileTop;
    if (top === null) return { t: 'draw', from: 'stock' };
    if (seat.laid) {
      const fits = melds.some((m) => endsFor(m, top).length) || readSet([...hand.filter((c) => !isWild(c) && rankOf(c) === rankOf(top)), top]) !== null;
      return { t: 'draw', from: isWild(top) || fits ? 'pile' : 'stock' };
    }
    const better = isWild(top) || solve([...hand, top], parts).need < solve(hand, parts).need;
    return { t: 'draw', from: better ? 'pile' : 'stock' };
  }
  if (!seat.laid) {
    if (solve(hand, parts).need === 0) return { t: 'lay' };
    return { t: 'discard', card: pickDiscard(seat) };
  }
  // the mission is down: get rid of everything
  for (const c of hand) {
    if (isWild(c)) continue;
    const m = melds.find((x) => endsFor(x, c).length);
    if (m) return { t: 'add', meld: m.id, cards: [c] };
  }
  const wilds = hand.filter(isWild);
  for (let r = 1; r <= 13; r++) {
    if (r === 2) continue;
    const same = hand.filter((c) => !isWild(c) && rankOf(c) === r);
    if (same.length >= 3) return { t: 'set', cards: same };
    if (same.length === 2 && wilds.length) return { t: 'set', cards: [...same, wilds[0]!] };
  }
  // wild cards go down as soon as they are all that keeps the hand from closing
  if (wilds.length && hand.length - wilds.length <= 1)
    for (const c of wilds) {
      const m = melds.find((x) => endsFor(x, c).length);
      if (m) return { t: 'add', meld: m.id, cards: [c] };
    }
  return { t: 'discard', card: pickDiscard(seat) };
}

export function robotAction(s: MState, playerId: string, rng: Rng): MAction | null {
  if (s.winners || s.players[s.turn]!.id !== playerId) return null;
  const me = s.players[s.turn]!;
  const seat: Seat = {
    hand: me.hand,
    parts: missionById(me.mission).parts,
    laid: me.laid,
    melds: s.melds,
    pileTop: s.pile[s.pile.length - 1] ?? null,
    drawn: s.drawn,
    step: s.step,
    canTrade: me.missed && s.step === 'draw',
  };
  const a = decide(seat);
  const level = s.level ?? 2;
  if (level >= 3) {
    // Hard: once somebody is putting cards down, stop feeding the table
    if (a.t === 'discard' && s.melds.length) {
      const locked = s.drawn?.from === 'pile' && me.hand.length > 1 ? s.drawn.card : -1;
      const next = s.players[(s.turn + 1) % s.players.length]!;
      const used = new Set(me.laid ? [] : solve(me.hand, seat.parts).groups.flatMap((g) => g.cards));
      const feeds = (c: number) => isWild(c) || s.melds.some((m) => endsFor(m, c).length > 0);
      if (next.laid && feeds(a.card)) {
        const safe = me.hand.filter((c) => c !== locked && !used.has(c) && !feeds(c));
        if (safe.length) return { t: 'discard', card: pickDiscard({ ...seat, hand: [...safe], drawn: null }) };
      }
    }
    return a;
  }
  // Easy and Medium overlook the discard pile, forget cards that could go down and let go of the wrong one
  const slip = level === 1 ? 0.6 : 0.3;
  if (a.t === 'draw' && a.from === 'pile' && rng() < slip) return { t: 'draw', from: 'stock' };
  const free = me.hand.filter((c) => !isWild(c) && !(s.drawn?.from === 'pile' && s.drawn.card === c));
  if (me.laid && (a.t === 'add' || a.t === 'set') && free.length && rng() < slip) return { t: 'discard', card: free[Math.floor(rng() * free.length)]! };
  if (a.t === 'discard' && !me.laid && rng() < slip) {
    const used = new Set(solve(me.hand, seat.parts).groups.flatMap((g) => g.cards));
    // a beginner may even break up something useful
    const spare = level === 1 && rng() < 0.5 ? free : free.filter((c) => !used.has(c));
    if (spare.length) return { t: 'discard', card: spare[Math.floor(rng() * spare.length)]! };
  }
  return a;
}

/* ----------------------------------------------------------------- module */

export function makeState(ids: string[], opts: { goal?: number; level?: number }, rng: Rng): MState {
  const s: MState = {
    goal: opts.goal ?? 7,
    level: opts.level ?? 2,
    players: ids.map((id) => ({ id, hand: [], mission: '', done: [], laid: false, missed: false })),
    stock: [],
    pile: [],
    melds: [],
    nextMeld: 1,
    round: 0,
    first: 0,
    turn: 0,
    step: 'draw',
    drawn: null,
    reshuffles: 0,
    last: null,
    lastRound: null,
    winners: null,
    seq: 0,
  };
  startRound(s, rng);
  return s;
}

export const jokero: GameModule<MState, MAction, MView> = {
  id: 'jokero',
  minPlayers: 2,
  maxPlayers: 10,
  options: [
    robotLevel,
    {
      key: 'goal',
      label: 'opt.goal',
      default: 7,
      choices: [
        { value: 3, label: 'opt.goal3' },
        { value: 5, label: 'opt.goal5' },
        { value: 7, label: 'opt.goal7' },
      ],
    },
  ],
  setup(players, options, rng) {
    return makeState(shuffle(players.map((p) => p.id), rng), { goal: Number(options.goal ?? 7), level: botLevel(options) }, rng);
  },
  apply(state, playerId, action, rng) {
    const r = apply(state, playerId, action, rng);
    return 'error' in r ? { ok: false, error: r.error } : { ok: true, state: r };
  },
  view(s, playerId): MView {
    const me = s.players.find((p) => p.id === playerId);
    const mine = !!me && s.players[s.turn] === me && !s.winners;
    return {
      goal: s.goal,
      round: s.round,
      hand: me ? me.hand.slice() : [],
      mission: me && !me.gone ? me.mission : null,
      canTrade: mine && me.missed && s.step === 'draw',
      drawn: mine ? s.drawn : null,
      players: s.players.map((p) => ({ id: p.id, cards: p.hand.length, done: p.done, laid: p.laid, gone: !!p.gone })),
      melds: s.melds,
      stock: s.stock.length,
      pileTop: s.pile[s.pile.length - 1] ?? null,
      pileUnder: s.pile[s.pile.length - 2] ?? null,
      pileCount: s.pile.length,
      turn: s.winners ? null : s.players[s.turn]!.id,
      step: s.step,
      last: s.last,
      lastRound: s.lastRound,
      standings: s.winners ? live(s).map((p) => ({ id: p.id, score: p.done.length })).sort((a, b) => b.score - a.score) : undefined,
      seq: s.seq,
    };
  },
  activePlayers(s) {
    return s.winners ? [] : [s.players[s.turn]!.id];
  },
  result(s) {
    return s.winners ? { winners: s.winners } : null;
  },
  bot: robotAction,
  onPlayerLeave(state, playerId, rng) {
    const idx = state.players.findIndex((p) => p.id === playerId);
    if (idx < 0 || state.players[idx]!.gone || state.winners) return state;
    const s = clone(state);
    const p = s.players[idx]!;
    p.gone = true;
    s.stock.unshift(...p.hand); // under the stock
    p.hand = [];
    s.seq++;
    const rest = live(s);
    if (rest.length < 2) finish(s, rest.map((x) => x.id));
    else if (rest.every((x) => x.laid)) endRound(s, 'all', null, rng);
    else if (s.turn === idx) nextTurn(s, rng);
    return s;
  },
};
