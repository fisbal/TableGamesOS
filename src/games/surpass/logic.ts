/**
 * SURPASS — an original climbing card game for 2 to 10 players.
 *
 * Deck: up to 5 colours × values 1–12, plus up to 4 Comets (wild). Fewer players
 * use fewer colours. Each round, players try to empty their hand first by
 * playing the same shape as the last play but higher, or passing (a pass keeps
 * you out until the next lead). Shapes: single, group (2–3 of a value), climb
 * (3+ values in a row; one colour beats mixed), and eclipse (4+ of a value, or
 * a Comet alone) which beats anything.
 *
 * Layers (option "mode"):
 *  - family: the round only. The last player is the Dreamer: they lead the
 *    next round and may swap one card with the Sky (the undealt cards).
 *  - classic: + a secret Promise chosen by everyone at once (Crown / Rise / Free).
 *  - court (5+ players, else classic): + the Monarch (last round's winner) names
 *    a card; its holder is the secret ally. Team bonus to the side that wins.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';

/* ------------------------------------------------------------------ cards */

export const COLOURS = 5;
export const TOP = 12;
export const COMET_BASE = COLOURS * TOP; // 60..63 are Comets
export const isComet = (c: number) => c >= COMET_BASE;
export const colourOf = (c: number) => (isComet(c) ? -1 : Math.floor(c / TOP));
export const valueOf = (c: number) => (isComet(c) ? 0 : (c % TOP) + 1);
export const cardOf = (colour: number, value: number) => colour * TOP + value - 1;

/** Colours, Comets and hand size by number of players (cards left over go to the Sky). */
export const SETUP: Record<number, { colours: number; comets: number; hand: number }> = {
  1: { colours: 3, comets: 2, hand: 14 },
  2: { colours: 3, comets: 2, hand: 14 },
  3: { colours: 3, comets: 2, hand: 12 },
  4: { colours: 4, comets: 3, hand: 11 },
  5: { colours: 4, comets: 3, hand: 9 },
  6: { colours: 5, comets: 4, hand: 9 },
  7: { colours: 5, comets: 4, hand: 8 },
  8: { colours: 5, comets: 4, hand: 7 },
  9: { colours: 5, comets: 4, hand: 6 },
  10: { colours: 5, comets: 4, hand: 6 },
};

export function deckFor(players: number): number[] {
  const s = SETUP[Math.max(1, Math.min(10, players))]!;
  const deck: number[] = [];
  for (let c = 0; c < s.colours; c++) for (let v = 1; v <= TOP; v++) deck.push(cardOf(c, v));
  for (let k = 0; k < s.comets; k++) deck.push(COMET_BASE + k);
  return deck;
}

/** Hand order: by value, then colour; Comets last. */
export const sortHand = (h: number[]) =>
  h.slice().sort((a, b) => (isComet(a) ? 99 : valueOf(a)) - (isComet(b) ? 99 : valueOf(b)) || a - b);

/* ----------------------------------------------------------------- shapes */

export type Kind = 'single' | 'group' | 'climb' | 'eclipse';
export interface Shape {
  kind: Kind;
  size: number;
  top: number; // highest value the shape reaches (13 = a lone Comet)
  pure: boolean; // climb in one colour
}

/** Every way a set of cards can be read as a shape (Comets are wild). */
export function readShapes(cards: number[]): Shape[] {
  const n = cards.length;
  if (n === 0) return [];
  const comets = cards.filter(isComet).length;
  const plain = cards.filter((c) => !isComet(c));
  const values = plain.map(valueOf);
  const out: Shape[] = [];
  if (n === 1) {
    out.push(comets ? { kind: 'eclipse', size: 1, top: 13, pure: false } : { kind: 'single', size: 1, top: values[0]!, pure: false });
    return out;
  }
  if (new Set(values).size <= 1) {
    const v = values[0] ?? TOP;
    if (n <= 3) out.push({ kind: 'group', size: n, top: v, pure: false });
    else out.push({ kind: 'eclipse', size: n, top: v, pure: false });
  }
  if (n >= 3 && n <= TOP && new Set(values).size === values.length) {
    const lo = values.length ? Math.min(...values) : 1;
    const hi = values.length ? Math.max(...values) : 1;
    const gaps = values.length ? hi - lo + 1 - values.length : 0;
    if (gaps <= comets) {
      let extra = comets - gaps;
      let top = values.length ? hi : 0;
      let bottom = values.length ? lo : 1;
      if (!values.length) top = 0;
      // spend spare Comets upward first, then downward
      const up = Math.min(extra, TOP - top);
      top += up;
      extra -= up;
      bottom -= extra;
      if (bottom >= 1 && top - bottom + 1 === n) {
        const pure = plain.length > 0 && new Set(plain.map(colourOf)).size === 1;
        out.push({ kind: 'climb', size: n, top, pure });
      }
    }
  }
  return out;
}

const power = (s: Shape) =>
  s.kind === 'eclipse' ? (s.top === 13 ? 100000 : s.size * 100 + s.top) : s.kind === 'climb' ? (s.pure ? 100 : 0) + s.top : s.top;

/** True when `a` may be played on top of `b`. */
export function beats(a: Shape, b: Shape): boolean {
  if (a.kind === 'eclipse') return b.kind !== 'eclipse' || power(a) > power(b);
  if (b.kind === 'eclipse') return false;
  return a.kind === b.kind && a.size === b.size && power(a) > power(b);
}

/** The best reading of `cards` that beats `current` (or the default lead reading). */
export function shapeFor(cards: number[], current: Shape | null, as?: Kind): Shape | null {
  const all = readShapes(cards).filter((s) => !as || s.kind === as);
  if (!current) return all[0] ?? null;
  const ok = all.filter((s) => beats(s, current));
  ok.sort((a, b) => power(b) - power(a));
  return ok[0] ?? null;
}

/* ------------------------------------------------------------------ state */

export type Mode = 'family' | 'classic' | 'court';
export type Vow = 'crown' | 'rise' | 'free';
export const VOW_POINTS: Record<Vow, [number, number]> = { crown: [5, -3], rise: [2, -2], free: [0, 0] };
export const COURT_BONUS = 3;

export interface SPlayer {
  id: string;
  hand: number[];
  score: number;
  passed: boolean;
  place: number | null; // finishing place this round (1 = first out)
  promise: Vow | null;
  gone?: boolean; // left the table
}

export interface Play {
  by: string;
  cards: number[];
  shape: Shape;
}

export interface RoundResult {
  round: number;
  order: string[];
  lines: { id: string; place: number; placePts: number; promise: Vow | null; promisePts: number; courtPts: number; total: number }[];
  monarch: string | null;
  ally: string | null;
  courtWon: boolean | null;
}

export type Phase = 'promise' | 'court' | 'play' | 'over';

export interface SState {
  mode: Mode;
  length: string; // 'pts' | 'r3' | 'r5'
  level: number;
  players: SPlayer[];
  sky: number[];
  round: number;
  phase: Phase;
  turn: number;
  leader: number; // who leads this trick
  firstLeader: number; // who led the round's first trick
  top: Play | null; // play to beat
  lastPlayer: number | null; // last to play in this trick
  dreamer: string | null; // last of the previous round
  dreamSwapped: boolean;
  monarch: string | null;
  called: number | null; // the card the Monarch named
  allyId: string | null; // who held it when called (null: it was in the Sky)
  allyShown: boolean;
  finished: string[]; // order out this round
  log: { by: string; kind: 'play' | 'pass' | 'swap' | 'lead'; cards?: number[]; shape?: Shape }[]; // current trick, for the table
  lastRound: RoundResult | null;
  winners: string[] | null;
  seq: number; // increments on every action
}

export type SAction =
  | { t: 'promise'; p: Vow }
  | { t: 'call'; card: number }
  | { t: 'play'; cards: number[]; as?: Kind }
  | { t: 'pass' }
  | { t: 'swap'; card: number };

export interface SView {
  mode: Mode;
  courtOn: boolean;
  round: number;
  phase: Phase;
  hand: number[];
  players: {
    id: string;
    cards: number;
    score: number;
    passed: boolean;
    place: number | null;
    promise: Vow | null; // revealed once everyone chose
    chose: boolean;
    gone: boolean;
  }[];
  turn: string | null;
  leader: string | null;
  top: Play | null;
  log: SState['log'];
  sky: number;
  dreamer: string | null;
  canSwap: boolean;
  monarch: string | null;
  called: number | null;
  ally: string | null; // shown once the called card is played (or to the ally)
  youAreAlly: boolean;
  finished: string[];
  lastRound: RoundResult | null;
  winners: string[] | null;
  standings?: { id: string; score: number }[]; // final scores, best first
  target: string;
  colours: number;
  seq: number;
}

/* ---------------------------------------------------------------- helpers */

const clone = (s: SState): SState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, hand: p.hand.slice() })),
  sky: s.sky.slice(),
  finished: s.finished.slice(),
  log: s.log.slice(),
});

const inRound = (p: SPlayer) => !p.gone && p.place === null;
export const courtOn = (s: Pick<SState, 'mode' | 'players'>) => s.mode === 'court' && s.players.filter((p) => !p.gone).length >= 5;
export const promisesOn = (s: Pick<SState, 'mode'>) => s.mode !== 'family';

function nextLive(s: SState, from: number): number {
  for (let k = 1; k <= s.players.length; k++) {
    const i = (from + k) % s.players.length;
    if (!s.players[i]!.gone) return i;
  }
  return from;
}

function nextInRound(s: SState, from: number, skipPassed: boolean): number {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    const p = s.players[i]!;
    if (inRound(p) && !(skipPassed && p.passed)) return i;
  }
  return from;
}

function deal(s: SState, rng: Rng) {
  const live = s.players.filter((p) => !p.gone);
  const setup = SETUP[Math.max(2, live.length)]!;
  const deck = shuffle(deckFor(Math.max(2, live.length)), rng);
  for (const p of s.players) {
    p.hand = p.gone ? [] : sortHand(deck.splice(0, setup.hand));
    p.passed = false;
    p.place = p.gone ? 0 : null;
    p.promise = null;
  }
  s.sky = deck;
  s.top = null;
  s.lastPlayer = null;
  s.finished = [];
  s.log = [];
  s.dreamSwapped = false;
  s.called = null;
  s.allyShown = false;
}

function startRound(s: SState, rng: Rng) {
  s.round += 1;
  deal(s, rng);
  const live = s.players.map((p, i) => [p, i] as const).filter(([p]) => !p.gone);
  // the first lead goes round the table, one seat per round
  s.firstLeader = s.round === 1 ? live[Math.floor(rng() * live.length)]![1] : nextLive(s, s.firstLeader);
  s.leader = s.firstLeader;
  s.turn = s.leader;
  if (courtOn(s)) {
    // the winner of the last round reigns; the first Monarch is drawn by lot
    const last = s.lastRound?.order[0];
    const mi = s.players.findIndex((p) => p.id === last && !p.gone);
    s.monarch = s.players[mi >= 0 ? mi : live[Math.floor(rng() * live.length)]![1]]!.id;
  } else s.monarch = null;
  s.phase = promisesOn(s) ? 'promise' : s.monarch ? 'court' : 'play';
}

function afterPromises(s: SState) {
  s.phase = s.monarch ? 'court' : 'play';
}

function scoreRound(s: SState) {
  const live = s.players.filter((p) => !p.gone);
  const n = live.length;
  // the last player still holding cards takes the last place
  for (const p of live) if (p.place === null) {
    s.finished.push(p.id);
    p.place = s.finished.length;
  }
  const half = Math.ceil(n / 2);
  const ally = s.allyId;
  const firstId = s.finished[0]!;
  const crownSide = s.monarch ? firstId === s.monarch || firstId === ally : null;
  const lines: RoundResult['lines'] = [];
  for (const p of live) {
    const place = p.place!;
    const placePts = n - place + 1;
    let promisePts = 0;
    if (p.promise) {
      const kept = p.promise === 'crown' ? place === 1 : p.promise === 'rise' ? place <= half : true;
      promisePts = VOW_POINTS[p.promise][kept ? 0 : 1];
    }
    let courtPts = 0;
    if (s.monarch) {
      const onCrown = p.id === s.monarch || p.id === ally;
      if (onCrown === crownSide) courtPts = COURT_BONUS;
    }
    const total = placePts + promisePts + courtPts;
    p.score += total;
    lines.push({ id: p.id, place, placePts, promise: p.promise, promisePts, courtPts, total });
  }
  lines.sort((a, b) => a.place - b.place);
  s.lastRound = { round: s.round, order: s.finished.slice(), lines, monarch: s.monarch, ally, courtWon: crownSide };
  s.dreamer = s.finished[s.finished.length - 1] ?? null;
}

/** Points to reach: a quick game at 2 players, about 3 rounds at 10. */
export const targetFor = (players: number) => 8 + 2 * Math.max(2, players);

function gameOver(s: SState): boolean {
  const live = s.players.filter((p) => !p.gone);
  if (live.length < 2 && s.players.length > 1) return true;
  if (s.length === 'r3') return s.round >= 3;
  if (s.length === 'r5') return s.round >= 5;
  return live.some((p) => p.score >= targetFor(live.length));
}

function endRound(s: SState, rng: Rng) {
  scoreRound(s);
  if (gameOver(s)) {
    const live = s.players.filter((p) => !p.gone);
    const best = Math.max(...live.map((p) => p.score));
    s.winners = live.filter((p) => p.score === best).map((p) => p.id);
    s.phase = 'over';
    return;
  }
  startRound(s, rng);
}

/** Players still holding cards; the round ends when one (or none) is left. */
const holding = (s: SState) => s.players.filter(inRound);

function newTrick(s: SState, leader: number) {
  for (const p of s.players) p.passed = false;
  s.top = null;
  s.lastPlayer = null;
  s.leader = leader;
  s.turn = leader;
  s.log = [];
}

/** After a play or a pass: move the turn, close the trick when everyone else passed. */
function advance(s: SState, rng: Rng) {
  if (holding(s).length <= 1) return endRound(s, rng);
  const last = s.lastPlayer!;
  const next = nextInRound(s, s.turn, true);
  const others = s.players.filter((p, i) => inRound(p) && !p.passed && i !== last);
  if (others.length === 0 || (next === last && !inRound(s.players[last]!))) {
    // trick won by the last player; they lead again (or the next one if they went out)
    const lead = inRound(s.players[last]!) ? last : nextInRound(s, last, false);
    return newTrick(s, lead);
  }
  if (next === last) return newTrick(s, last);
  s.turn = next;
}

/* ------------------------------------------------------------------ rules */


export function legalPlays(hand: number[], top: Shape | null): { cards: number[]; shape: Shape }[] {
  const out: { cards: number[]; shape: Shape }[] = [];
  const seen = new Set<string>();
  const add = (cards: number[], as?: Kind) => {
    const key = cards.slice().sort((a, b) => a - b).join(',') + (as ?? '');
    if (seen.has(key)) return;
    seen.add(key);
    const shape = shapeFor(cards, top, as);
    if (shape) out.push({ cards, shape });
  };
  const comets = hand.filter(isComet);
  const byValue = new Map<number, number[]>();
  for (const c of hand) if (!isComet(c)) byValue.set(valueOf(c), [...(byValue.get(valueOf(c)) ?? []), c]);
  // singles and a lone Comet
  for (const c of hand) if (!isComet(c)) add([c]);
  if (comets.length) add([comets[0]!]);
  // groups and eclipses: same value + any number of Comets
  for (const [, cs] of byValue)
    for (let k = 1; k <= cs.length; k++)
      for (let w = 0; w <= comets.length; w++) {
        const n = k + w;
        if (n < 2) continue;
        add([...cs.slice(0, k), ...comets.slice(0, w)], n >= 4 ? 'eclipse' : 'group');
      }
  // climbs: every start and length, one card per value (prefer one colour when possible)
  for (let lo = 1; lo <= TOP - 2; lo++)
    for (let hi = lo + 2; hi <= TOP; hi++) {
      const len = hi - lo + 1;
      for (const colour of [-1, 0, 1, 2, 3, 4]) {
        const cards: number[] = [];
        let wild = 0;
        for (let v = lo; v <= hi; v++) {
          const options = byValue.get(v) ?? [];
          const pick = colour < 0 ? options[0] : options.find((c) => colourOf(c) === colour);
          if (pick !== undefined) cards.push(pick);
          else wild++;
        }
        if (wild > comets.length || wild === len) continue;
        add([...cards, ...comets.slice(0, wild)], 'climb');
      }
    }
  return out;
}

export function apply(state: SState, playerId: string, a: SAction, rng: Rng): SState | { error: string } {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return { error: 'err.notPlayer' };
  if (state.phase === 'over') return { error: 'surpass.err.over' };
  const s = clone(state);
  const me = s.players[idx]!;

  if (a.t === 'promise') {
    if (s.phase !== 'promise') return { error: 'surpass.err.notNow' };
    if (me.promise) return { error: 'surpass.err.already' };
    if (!['crown', 'rise', 'free'].includes(a.p)) return { error: 'surpass.err.notNow' };
    me.promise = a.p;
    s.seq++;
    if (s.players.every((p) => p.gone || p.promise)) afterPromises(s);
    return s;
  }

  if (a.t === 'call') {
    if (s.phase !== 'court' || playerId !== s.monarch) return { error: 'surpass.err.notNow' };
    if (!deckFor(s.players.filter((p) => !p.gone).length).includes(a.card) || isComet(a.card)) return { error: 'surpass.err.badCall' };
    if (me.hand.includes(a.card)) return { error: 'surpass.err.ownCard' };
    s.called = a.card;
    s.allyId = s.players.find((p) => p.hand.includes(a.card))?.id ?? null;
    s.phase = 'play';
    s.seq++;
    return s;
  }

  if (s.phase !== 'play') return { error: 'surpass.err.notNow' };
  if (idx !== s.turn) return { error: 'err.notYourTurn' };

  if (a.t === 'swap') {
    if (playerId !== s.dreamer || s.dreamSwapped || !s.sky.length) return { error: 'surpass.err.notNow' };
    const at = me.hand.indexOf(a.card);
    if (at < 0) return { error: 'surpass.err.notYours' };
    const k = Math.floor(rng() * s.sky.length);
    const got = s.sky[k]!;
    s.sky[k] = a.card;
    me.hand.splice(at, 1);
    me.hand = sortHand([...me.hand, got]);
    if (s.called === a.card) s.allyId = null;
    if (s.called === got) s.allyId = me.id === s.monarch ? null : me.id;
    s.dreamSwapped = true;
    s.log.push({ by: playerId, kind: 'swap' });
    s.seq++;
    return s;
  }

  if (a.t === 'pass') {
    if (!s.top) return { error: 'surpass.err.mustLead' };
    me.passed = true;
    if (playerId === s.dreamer) s.dreamSwapped = true; // the swap is only before the Dreamer's first move
    s.log.push({ by: playerId, kind: 'pass' });
    s.seq++;
    advance(s, rng);
    return s;
  }

  if (a.t === 'play') {
    const cards = a.cards;
    if (!cards.length || new Set(cards).size !== cards.length || cards.some((c) => !me.hand.includes(c))) return { error: 'surpass.err.notYours' };
    const shape = shapeFor(cards, s.top?.shape ?? null, a.as);
    if (!shape) return { error: s.top ? 'surpass.err.tooLow' : 'surpass.err.badShape' };
    me.hand = me.hand.filter((c) => !cards.includes(c));
    s.top = { by: playerId, cards: cards.slice(), shape };
    s.lastPlayer = idx;
    if (s.called !== null && cards.includes(s.called)) s.allyShown = true;
    s.log.push({ by: playerId, kind: 'play', cards: cards.slice(), shape });
    if (!me.hand.length) {
      s.finished.push(playerId);
      me.place = s.finished.length;
    }
    if (playerId === s.dreamer) s.dreamSwapped = true; // the swap is only before the Dreamer's first move
    s.seq++;
    advance(s, rng);
    return s;
  }
  return { error: 'surpass.err.notNow' };
}

/* ---------------------------------------------------------------- robots */

/** How strong a hand looks: Comets, eclipses, high cards and long climbs. */
export function handStrength(hand: number[]): number {
  const comets = hand.filter(isComet).length;
  const counts = new Map<number, number>();
  for (const c of hand) if (!isComet(c)) counts.set(valueOf(c), (counts.get(valueOf(c)) ?? 0) + 1);
  let s = comets * 3;
  for (const [v, k] of counts) {
    if (k >= 4) s += 4;
    if (v >= 11) s += k;
  }
  // fewer separate pieces = easier to go out
  s -= pieces(hand) * 1.2;
  return s;
}

/** A rough count of the plays needed to empty a hand (greedy: climbs, then groups). */
export function pieces(hand: number[]): number {
  let rest = hand.filter((c) => !isComet(c)).map(valueOf);
  let n = 0;
  // take out climbs of 3+
  for (;;) {
    const vs = [...new Set(rest)].sort((a, b) => a - b);
    let best: number[] = [];
    let run: number[] = [];
    for (const v of vs) {
      if (run.length && v === run[run.length - 1]! + 1) run.push(v);
      else run = [v];
      if (run.length > best.length) best = run.slice();
    }
    if (best.length < 3) break;
    for (const v of best) rest.splice(rest.indexOf(v), 1);
    n++;
  }
  n += new Set(rest).size;
  return n;
}

function botPromise(s: SState, me: SPlayer, rng: Rng): Vow {
  const n = s.players.filter((p) => !p.gone).length;
  const str = handStrength(me.hand) + (s.level === 1 ? (rng() - 0.5) * 8 : 0);
  const crownBar = n <= 3 ? 0 : n <= 6 ? 1 : 2;
  if (str >= crownBar) return 'crown';
  if (str >= crownBar - 4) return 'rise';
  return 'free';
}

function botCall(s: SState, me: SPlayer): number {
  // name the highest card I do not hold: a strong ally
  const deck = deckFor(s.players.filter((p) => !p.gone).length).filter((c) => !isComet(c) && !me.hand.includes(c));
  deck.sort((a, b) => valueOf(b) - valueOf(a) || a - b);
  return deck[0]!;
}

/** Cost of a play for the robot: lower is better. */
function playCost(hand: number[], play: { cards: number[]; shape: Shape }, s: SState, idx: number, level: number): number {
  const rest = hand.filter((c) => !play.cards.includes(c));
  if (!rest.length) return -1000; // going out
  const usesComet = play.cards.some(isComet);
  const isEclipse = play.shape.kind === 'eclipse';
  let cost = pieces(rest) * 10 + play.shape.top * 0.8 - play.cards.length * 2;
  if (usesComet) cost += 14;
  if (isEclipse) cost += 22;
  if (level >= 2) {
    // save power for when an opponent is close to going out
    const danger = s.players.some((p, i) => i !== idx && inRound(p) && p.hand.length <= 2);
    if (danger && (isEclipse || play.shape.top >= 10)) cost -= 30;
    // in Royal Court, do not climb over your own side
    const ally = s.allyId;
    const mine = s.players[idx]!.id;
    const team = (id: string) => (s.monarch ? id === s.monarch || id === ally : false);
    if (s.top && s.monarch && team(mine) && team(s.top.by) && (s.allyShown || mine === s.monarch || mine === ally)) cost += 25;
  }
  return cost;
}

/** A good play for a hand (the Hint button): goes out if it can, sheds cheaply, keeps Comets. */
export function suggestPlay(hand: number[], top: Shape | null): { cards: number[]; shape: Shape } | null {
  const plays = legalPlays(hand, top);
  let best: { cards: number[]; shape: Shape } | null = null;
  let bestCost = Infinity;
  for (const p of plays) {
    const rest = hand.filter((c) => !p.cards.includes(c));
    const cost = !rest.length ? -1000 : pieces(rest) * 10 + p.shape.top * 0.8 - p.cards.length * 2 + (p.cards.some(isComet) ? 14 : 0) + (p.shape.kind === 'eclipse' ? 22 : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = p;
    }
  }
  // following: better to pass than to spend a Comet or an Eclipse early
  if (top && bestCost > 35 && hand.length > 3) return null;
  return best;
}

export function robotAction(s: SState, playerId: string, rng: Rng): SAction | null {
  const idx = s.players.findIndex((p) => p.id === playerId);
  const me = s.players[idx];
  if (!me || me.gone) return null;
  if (s.phase === 'promise') return me.promise ? null : { t: 'promise', p: botPromise(s, me, rng) };
  if (s.phase === 'court') return playerId === s.monarch ? { t: 'call', card: botCall(s, me) } : null;
  if (s.phase !== 'play' || idx !== s.turn) return null;
  const level = s.level;
  // the Dreamer swaps their weakest lone card
  if (playerId === s.dreamer && !s.dreamSwapped && s.sky.length && level >= 2) {
    const lone = me.hand.filter((c) => !isComet(c)).sort((a, b) => valueOf(a) - valueOf(b))[0];
    if (lone !== undefined && valueOf(lone) <= 4) return { t: 'swap', card: lone };
  }
  const plays = legalPlays(me.hand, s.top?.shape ?? null);
  if (!plays.length) return { t: 'pass' };
  if (level === 1) {
    // beginners: a random cheap play, sometimes a pass
    if (s.top && rng() < 0.25) return { t: 'pass' };
    plays.sort((a, b) => a.shape.top - b.shape.top);
    const p = plays[Math.floor(rng() * Math.min(3, plays.length))]!;
    return { t: 'play', cards: p.cards, as: p.shape.kind };
  }
  let best = plays[0]!;
  let bestCost = Infinity;
  for (const p of plays) {
    const c = playCost(me.hand, p, s, idx, level) + (level === 2 ? rng() * 4 : 0);
    if (c < bestCost) {
      bestCost = c;
      best = p;
    }
  }
  // following: pass rather than spend something precious on a trick that is not worth it
  if (s.top && bestCost > 35 && me.hand.length > 3) return { t: 'pass' };
  return { t: 'play', cards: best.cards, as: best.shape.kind };
}

/* ----------------------------------------------------------------- module */

export function makeState(ids: string[], opts: { mode?: Mode; length?: string; level?: number }, rng: Rng): SState {
  const s: SState = {
    mode: opts.mode ?? 'classic',
    length: opts.length ?? 'pts',
    level: opts.level ?? 2,
    players: ids.map((id) => ({ id, hand: [], score: 0, passed: false, place: null, promise: null })),
    sky: [],
    round: 0,
    phase: 'play',
    turn: 0,
    leader: 0,
    firstLeader: 0,
    top: null,
    lastPlayer: null,
    dreamer: null,
    dreamSwapped: false,
    monarch: null,
    called: null,
    allyShown: false,
    allyId: null,
    finished: [],
    log: [],
    lastRound: null,
    winners: null,
    seq: 0,
  };
  startRound(s, rng);
  return s;
}

export const surpass: GameModule<SState, SAction, SView> = {
  id: 'surpass',
  minPlayers: 2,
  maxPlayers: 10,
  options: [
    {
      key: 'mode',
      label: 'opt.mode',
      default: 'classic',
      choices: [
        { value: 'family', label: 'opt.family' },
        { value: 'classic', label: 'opt.classic' },
        { value: 'court', label: 'opt.court' },
      ],
    },
    {
      key: 'length',
      label: 'opt.length',
      default: 'pts',
      choices: [
        { value: 'r3', label: 'opt.r3' },
        { value: 'pts', label: 'opt.pts' },
        { value: 'r5', label: 'opt.r5' },
      ],
    },
    {
      key: 'level',
      label: 'opt.level',
      default: 2,
      choices: [
        { value: 1, label: 'opt.easy' },
        { value: 2, label: 'opt.medium' },
        { value: 3, label: 'opt.hard' },
      ],
    },
  ],
  setup(players: PlayerRef[], options, rng) {
    return makeState(
      shuffle(players.map((p) => p.id), rng),
      { mode: (options.mode as Mode) ?? 'classic', length: String(options.length ?? 'pts'), level: Number(options.level ?? 2) },
      rng,
    );
  },
  apply(state, playerId, action, rng) {
    const r = apply(state, playerId, action, rng);
    return 'error' in r ? { ok: false, error: r.error } : { ok: true, state: r };
  },
  view(s, playerId): SView {
    const me = s.players.find((p) => p.id === playerId);
    const allChose = s.phase !== 'promise';
    const ally = s.allyId ?? null;
    const n = s.players.filter((p) => !p.gone).length;
    return {
      mode: s.mode,
      courtOn: courtOn(s),
      round: s.round,
      phase: s.phase,
      hand: me ? sortHand(me.hand) : [],
      players: s.players.map((p) => ({
        id: p.id,
        cards: p.hand.length,
        score: p.score,
        passed: p.passed,
        place: p.gone ? null : p.place,
        promise: allChose || p.id === playerId ? p.promise : null,
        chose: !!p.promise,
        gone: !!p.gone,
      })),
      turn: s.phase === 'play' ? s.players[s.turn]!.id : null,
      leader: s.phase === 'play' ? s.players[s.leader]!.id : null,
      top: s.top,
      log: s.log,
      sky: s.sky.length,
      dreamer: s.dreamer,
      canSwap: !!me && me.id === s.dreamer && !s.dreamSwapped && s.sky.length > 0 && s.phase === 'play' && s.players[s.turn]!.id === me.id,
      monarch: s.monarch,
      called: s.called,
      ally: s.allyShown || s.phase === 'over' ? ally : null,
      youAreAlly: !!me && ally === me.id,
      finished: s.finished,
      lastRound: s.lastRound,
      winners: s.winners,
      standings: s.winners ? s.players.filter((p) => !p.gone).map((p) => ({ id: p.id, score: p.score })).sort((a, b) => b.score - a.score) : undefined,
      target: s.length,
      colours: SETUP[Math.max(2, n)]!.colours,
      seq: s.seq,
    };
  },
  activePlayers(s) {
    if (s.phase === 'promise') return s.players.filter((p) => !p.gone && !p.promise).map((p) => p.id);
    if (s.phase === 'court') return s.monarch ? [s.monarch] : [];
    if (s.phase === 'play') return [s.players[s.turn]!.id];
    return [];
  },
  result(s) {
    return s.winners ? { winners: s.winners } : null;
  },
  bot(s, playerId, rng) {
    return robotAction(s, playerId, rng);
  },
  onPlayerLeave(state, playerId, rng) {
    const s = clone(state);
    const p = s.players.find((x) => x.id === playerId);
    if (!p || p.gone || s.phase === 'over') return state;
    p.gone = true;
    s.sky.push(...p.hand);
    p.hand = [];
    const live = s.players.filter((x) => !x.gone);
    if (live.length < 2) {
      s.winners = live.map((x) => x.id);
      s.phase = 'over';
      return s;
    }
    if (s.monarch === playerId || s.allyId === playerId) {
      s.monarch = s.monarch === playerId ? null : s.monarch;
      s.allyId = null;
      if (s.phase === 'court') s.phase = 'play';
    }
    if (s.phase === 'promise' && s.players.every((x) => x.gone || x.promise)) afterPromises(s);
    if (s.phase === 'play') {
      if (holding(s).length <= 1) {
        endRound(s, rng);
        return s;
      }
      const idx = s.players.indexOf(p);
      if (s.turn === idx) {
        if (!s.top) {
          s.turn = nextInRound(s, idx, false);
          s.leader = s.turn;
        }
        else {
          p.passed = true;
          s.lastPlayer = s.lastPlayer === idx ? nextInRound(s, idx, false) : s.lastPlayer;
          advance(s, rng);
        }
      } else if (s.lastPlayer === idx) {
        s.lastPlayer = nextInRound(s, idx, false);
      }
    }
    s.seq++;
    return s;
  },
};
