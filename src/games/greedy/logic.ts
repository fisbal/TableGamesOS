/**
 * GREEDY — push-your-luck dice (the 10,000 / Farkle / Greed family).
 * Roll the dice, set aside scoring dice, then roll the rest again or bank.
 * A roll with nothing that scores ("greedy!") loses the turn's points.
 * The host picks a rule set: Classic 10,000, Modern Farkle or 5-dice Greed,
 * plus target, opening minimum and hot dice.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { robotLevel, botLevel } from '../../shared/level';
import { GOLD_TIER, tierOf } from '../../shared/dice';

/** Stars that bring better dice (src/shared/dice.ts). */
export const stepsFor = (target: number) => (target >= 10000 ? [2, 6, 11, 17, 25] : target >= 5000 ? [2, 4, 7, 10, 14] : [1, 3, 5, 7, 10]);
/** How often golden dice start a turn with one more die. */
export const LUCK = 0.25;

export type Variant = 'classic' | 'modern' | 'five';

export interface Rules {
  variant: Variant;
  dice: number;
  target: number;
  entry: number; // points needed in one turn to get on the board
  hotDice: boolean; // all dice scored -> roll them all again
}

export interface GPlayer {
  id: string;
  score: number;
  /** good moves so far (missing in tables saved by older versions) */
  stars?: number;
  onBoard: boolean;
}

export interface GState {
  /** robot strength 1..3 (missing in tables saved by older versions) */
  level?: number;
  rules: Rules;
  players: GPlayer[];
  turn: number;
  roll: number[]; // dice on the table, not yet set aside
  kept: number[][]; // groups set aside this turn
  turnScore: number;
  diceLeft: number;
  phase: 'start' | 'choose' | 'kept';
  finalFrom: number | null; // index of the player who reached the target
  winner: string[] | null;
  rollId: number;
  lastEvent: GEvent | null;
}

export type GEvent =
  | { kind: 'bust'; playerId: string; roll: number[]; lost: number }
  | { kind: 'bank'; playerId: string; points: number; total: number }
  | { kind: 'hot'; playerId: string }
  | { kind: 'final'; playerId: string };

export type GAction =
  | { type: 'roll'; keep?: number[] }
  | { type: 'bank'; keep?: number[] };

export type GView = Omit<GState, 'players'> & { players: GPlayer[]; turnPlayer: string };

/* -------------------------------------------------------------- scoring */

const ofKind = (face: number, k: number, v: Variant): number => {
  const base = face === 1 ? 1000 : face * 100;
  if (v === 'modern') return k === 3 ? base : k === 4 ? 1000 : k === 5 ? 2000 : 3000;
  return base * 2 ** (k - 3); // classic & five: each extra die doubles
};

/** Whole-roll combinations (they use every die). */
function wholeCombos(counts: number[], n: number, v: Variant): number {
  let best = 0;
  const faces = counts.slice(1);
  const nonzero = faces.filter((c) => c > 0);
  if (n === 6 && nonzero.length === 6) best = Math.max(best, 1500);
  if (n === 6 && nonzero.length === 3 && nonzero.every((c) => c === 2)) best = Math.max(best, v === 'modern' ? 1500 : 750);
  if (v === 'modern' && n === 6) {
    if (nonzero.length === 2 && nonzero.every((c) => c === 3)) best = Math.max(best, 2500);
    if (nonzero.length === 2 && nonzero.includes(4) && nonzero.includes(2)) best = Math.max(best, 1500);
  }
  if (v === 'five' && n === 5 && nonzero.length === 5) {
    if (counts[6] === 0) best = Math.max(best, 500); // 1-2-3-4-5
    else if (counts[1] === 0) best = Math.max(best, 750); // 2-3-4-5-6
  }
  return best;
}

/** Best score using ALL of these dice, or 0 if some die would not score. */
export function scoreDice(dice: number[], v: Variant): number {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) counts[d]++;
  const memo = new Map<string, number>();
  const go = (c: number[]): number => {
    const n = c.reduce((a, b) => a + b, 0);
    if (n === 0) return 0;
    const key = c.join('');
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let best = -Infinity;
    const whole = wholeCombos(c, n, v);
    if (whole > 0) best = whole;
    for (let f = 1; f <= 6; f++) {
      if (!c[f]) continue;
      if (f === 1 || f === 5) {
        c[f]--;
        const r = go(c);
        c[f]++;
        if (r >= 0) best = Math.max(best, r + (f === 1 ? 100 : 50));
      }
      for (let k = 3; k <= c[f]; k++) {
        c[f] -= k;
        const r = go(c);
        c[f] += k;
        if (r >= 0) best = Math.max(best, r + ofKind(f, k, v));
      }
    }
    memo.set(key, best);
    return best;
  };
  const r = go(counts);
  return r > 0 ? r : 0;
}

/** Does any part of this roll score? */
export function hasScore(roll: number[], v: Variant): boolean {
  if (roll.some((d) => d === 1 || d === 5)) return true;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of roll) counts[d]++;
  if (counts.some((c) => c >= 3)) return true;
  return wholeCombos(counts, roll.length, v) > 0;
}

/** Highest score available in a roll (for hints). */
export function bestInRoll(roll: number[], v: Variant): { score: number; pick: number[] } {
  let best = { score: 0, pick: [] as number[] };
  const n = roll.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const pick: number[] = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) pick.push(i);
    const s = scoreDice(pick.map((i) => roll[i]), v);
    if (s > best.score || (s === best.score && s > 0 && pick.length < best.pick.length)) best = { score: s, pick };
  }
  return best;
}

export function rulesFrom(options: Record<string, string | number>): Rules {
  const variant = (['classic', 'modern', 'five'].includes(String(options.variant)) ? options.variant : 'classic') as Variant;
  const dice = variant === 'five' ? 5 : 6;
  const target = Number(options.target) || (variant === 'five' ? 5000 : 10000);
  const entry = options.entry === 'auto' || options.entry === undefined ? (variant === 'classic' ? 500 : 0) : Number(options.entry);
  return { variant, dice, target, entry, hotDice: options.hot !== 'off' };
}

/* ---------------------------------------------------------------- rules */

const rollDice = (n: number, rng: Rng) => Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));

function clone(s: GState): GState {
  return { ...s, players: s.players.map((p) => ({ ...p })), roll: s.roll.slice(), kept: s.kept.map((k) => k.slice()) };
}

/** Good moves bring better dice: 1 star for 300 points kept in a turn, 2 for 700, 3 for 1,500; 1 for hot dice. */
function earn(p: GPlayer, stars: number) {
  p.stars = (p.stars ?? 0) + stars;
}
const starsFor = (points: number) => (points >= 1500 ? 3 : points >= 700 ? 2 : points >= 300 ? 1 : 0);

function nextTurn(s: GState, rng?: Rng) {
  s.turn = (s.turn + 1) % s.players.length;
  s.roll = [];
  s.kept = [];
  s.turnScore = 0;
  // golden dice: one more, when luck wants it
  s.diceLeft = s.rules.dice + +(!!rng && tierOf(s.players[s.turn]!.stars, stepsFor(s.rules.target)) === GOLD_TIER && rng() < LUCK);
  s.phase = 'start';
  if (s.finalFrom !== null && s.turn === s.finalFrom) {
    const top = Math.max(...s.players.map((p) => p.score));
    s.winner = s.players.filter((p) => p.score === top).map((p) => p.id);
  }
}

/** Sets aside the chosen dice from the current roll. Returns an error key or null. */
function keep(s: GState, idx: number[] | undefined): string | null {
  if (s.phase !== 'choose') return idx?.length ? 'err.badMove' : null;
  const pick = [...new Set(idx ?? [])].filter((i) => Number.isInteger(i) && i >= 0 && i < s.roll.length);
  if (pick.length === 0) return 'greedy.err.pick';
  const dice = pick.map((i) => s.roll[i]);
  const pts = scoreDice(dice, s.rules.variant);
  if (pts <= 0) return 'greedy.err.noScore';
  s.turnScore += pts;
  s.kept.push(dice);
  s.roll = s.roll.filter((_, i) => !pick.includes(i));
  s.diceLeft -= dice.length;
  s.phase = 'kept';
  if (s.diceLeft === 0 && s.rules.hotDice) {
    s.diceLeft = s.rules.dice;
    s.lastEvent = { kind: 'hot', playerId: s.players[s.turn].id };
    earn(s.players[s.turn]!, 1);
  }
  return null;
}

export const greedy: GameModule<GState, GAction, GView> = {
  id: 'greedy',
  minPlayers: 1,
  maxPlayers: 10,
  options: [
    robotLevel,
    {
      key: 'variant',
      label: 'opt.variant',
      default: 'classic',
      choices: [
        { value: 'classic', label: 'opt.variant.classic' },
        { value: 'modern', label: 'opt.variant.modern' },
        { value: 'five', label: 'opt.variant.five' },
      ],
    },
    {
      key: 'target',
      label: 'opt.target',
      default: 'auto',
      choices: [
        { value: 'auto', label: 'opt.auto' },
        { value: 3000, label: 'opt.target.3000' },
        { value: 5000, label: 'opt.target.5000' },
        { value: 10000, label: 'opt.target.10000' },
      ],
    },
    {
      key: 'entry',
      label: 'opt.entry',
      default: 'auto',
      choices: [
        { value: 'auto', label: 'opt.auto' },
        { value: 0, label: 'opt.entry.0' },
        { value: 350, label: 'opt.entry.350' },
        { value: 500, label: 'opt.entry.500' },
        { value: 1000, label: 'opt.entry.1000' },
      ],
    },
    {
      key: 'hot',
      label: 'opt.hot',
      default: 'on',
      choices: [
        { value: 'on', label: 'opt.on' },
        { value: 'off', label: 'opt.off' },
      ],
    },
  ],

  setup(players: PlayerRef[], options, rng) {
    const rules = rulesFrom(options);
    return {
      rules,
      level: botLevel(options),
      players: players.map((p) => ({ id: p.id, score: 0, stars: 0, onBoard: rules.entry === 0 })),
      turn: Math.floor(rng() * players.length),
      roll: [],
      kept: [],
      turnScore: 0,
      diceLeft: rules.dice,
      phase: 'start',
      finalFrom: null,
      winner: null,
      rollId: 0,
      lastEvent: null,
    };
  },

  apply(state, playerId, action, rng) {
    if (state.winner) return { ok: false, error: 'err.gameOver' };
    if (state.players[state.turn]?.id !== playerId) return { ok: false, error: 'err.notYourTurn' };
    const s = clone(state);
    const p = s.players[s.turn];
    s.lastEvent = null;

    if (action?.type === 'roll') {
      if (s.phase === 'choose') {
        const e = keep(s, action.keep);
        if (e) return { ok: false, error: e };
      } else if (action.keep?.length) return { ok: false, error: 'err.badMove' };
      if (s.diceLeft === 0) return { ok: false, error: 'greedy.err.mustBank' };
      s.roll = rollDice(s.diceLeft, rng);
      s.rollId++;
      if (!hasScore(s.roll, s.rules.variant)) {
        s.lastEvent = { kind: 'bust', playerId, roll: s.roll.slice(), lost: s.turnScore };
        nextTurn(s, rng);
        return { ok: true, state: s };
      }
      s.phase = 'choose';
      return { ok: true, state: s };
    }

    if (action?.type === 'bank') {
      if (s.phase === 'start') return { ok: false, error: 'greedy.err.rollFirst' };
      if (s.phase === 'choose') {
        const e = keep(s, action.keep);
        if (e) return { ok: false, error: e };
      }
      if (!p.onBoard && s.turnScore < s.rules.entry) {
        if (s.diceLeft > 0) return { ok: false, error: 'greedy.err.entry' };
        // every die used, hot dice off, still under the opening score: the turn ends empty
        s.lastEvent = { kind: 'bust', playerId, roll: [], lost: s.turnScore };
        nextTurn(s, rng);
        return { ok: true, state: s };
      }
      p.onBoard = true;
      p.score += s.turnScore;
      earn(p, starsFor(s.turnScore));
      s.lastEvent = { kind: 'bank', playerId, points: s.turnScore, total: p.score };
      if (s.finalFrom === null && p.score >= s.rules.target) {
        s.finalFrom = s.turn;
        s.lastEvent = { kind: 'final', playerId };
        if (s.players.length === 1) {
          s.winner = [p.id];
          return { ok: true, state: s };
        }
      }
      nextTurn(s, rng);
      return { ok: true, state: s };
    }
    return { ok: false, error: 'err.badMove' };
  },

  view(s) {
    return { ...clone(s), turnPlayer: s.players[s.turn].id };
  },

  activePlayers(s) {
    return s.winner ? [] : [s.players[s.turn].id];
  },

  result(s) {
    return s.winner ? { winners: s.winner } : null;
  },

  bot: (s, id, rng) => greedyBot(s, id, rng),

  onPlayerLeave(state, playerId) {
    const idx = state.players.findIndex((p) => p.id === playerId);
    if (idx < 0 || state.winner) return state;
    const s = clone(state);
    const wasTurn = idx === s.turn;
    s.players.splice(idx, 1);
    if (s.finalFrom !== null) {
      if (idx === s.finalFrom) s.finalFrom = null;
      else if (idx < s.finalFrom) s.finalFrom--;
    }
    if (s.players.length === 0) return s;
    if (idx < s.turn) s.turn--;
    if (wasTurn) {
      s.turn = (s.turn - 1 + s.players.length) % s.players.length;
      nextTurn(s);
    }
    if (s.players.length === 1 && s.finalFrom === null && state.players.length > 1) s.winner = [s.players[0].id];
    return s;
  },
};

/* ---------------------------------------------------------------- robot */

/** Easy is moody (stops too early or pushes too far), Medium is a careful family player, Hard knows the odds. */
export function greedyBot(s: GState, playerId: string, rng: Rng = () => 0.5): GAction | null {
  const p = s.players[s.turn];
  if (!p || p.id !== playerId || s.winner) return null;
  const level = s.level ?? 2;
  if (s.phase === 'start') return { type: 'roll' };
  if (level >= 3) return oddsBot(s, p);
  const mood = level === 1 ? (rng() < 0.5 ? 0.3 : 4) : 1;
  const canBank = (total: number) => p.onBoard || total >= s.rules.entry;
  const wantBank = (total: number, left: number) => {
    if (!canBank(total)) return false;
    if (p.score + total >= s.rules.target) return true;
    // in the last round, chase the leader
    if (s.finalFrom !== null) return p.score + total > Math.max(...s.players.filter((x) => x.id !== p.id).map((x) => x.score));
    if (left === 0) return !s.rules.hotDice;
    const need = left >= 5 ? 2000 : left === 4 ? 700 : left === 3 ? 400 : 250;
    return total >= need * mood;
  };
  if (s.phase === 'kept') return wantBank(s.turnScore, s.diceLeft) || s.diceLeft === 0 ? { type: 'bank' } : { type: 'roll' };
  const best = bestInRoll(s.roll, s.rules.variant);
  const total = s.turnScore + best.score;
  let left = s.diceLeft - best.pick.length;
  if (left === 0 && s.rules.hotDice) left = s.rules.dice;
  return { type: left === 0 || wantBank(total, left) ? 'bank' : 'roll', keep: best.pick };
}

/* Hard robot: the exact value of rolling on, worked out once for each situation. */

const STEP = 50;
type Keep = { pts: number; used: number };
/** Every different roll of n dice: how likely it is, and what can be set aside from it. */
const rollsMemo = new Map<string, { p: number; keeps: Keep[] }[]>();
function rollsOf(n: number, v: Variant) {
  const key = v + n;
  const old = rollsMemo.get(key);
  if (old) return old;
  const out: { p: number; keeps: Keep[] }[] = [];
  const fact = [1, 1, 2, 6, 24, 120, 720];
  const go = (dice: number[], from: number) => {
    if (dice.length === n) {
      let ways = fact[n];
      for (let f = 1; f <= 6; f++) ways /= fact[dice.filter((d) => d === f).length];
      const keeps = new Map<number, number>();
      for (let mask = 1; mask < 1 << n; mask++) {
        const pts = scoreDice(dice.filter((_, i) => mask & (1 << i)), v);
        const used = mask.toString(2).split('1').length - 1;
        // for a number of dice, only the best score matters
        if (pts > (keeps.get(used) ?? 0)) keeps.set(used, pts);
      }
      out.push({ p: ways / 6 ** n, keeps: [...keeps].map(([used, pts]) => ({ used, pts })) });
      return;
    }
    for (let f = from; f <= 6; f++) go([...dice, f], f);
  };
  go([], 1);
  rollsMemo.set(key, out);
  return out;
}

const plans = new Map<string, Float64Array[]>();
/**
 * What rolling is worth, by dice left and points at risk. Normally the value is
 * the points a turn brings; with a `chase` it is the chance to reach that many.
 */
function planFor(r: Rules, min: number, chase: number): Float64Array[] {
  const key = [r.variant, r.hotDice, min, chase].join();
  const old = plans.get(key);
  if (old) return old;
  const top = Math.ceil((chase || 4000) / STEP);
  const bank = (t: number) => (chase ? +(t >= top) : t * STEP >= min ? t * STEP : 0);
  const roll = Array.from({ length: r.dice + 1 }, () => new Float64Array(top + 1));
  for (let t = top - 1; t >= 0; t--)
    for (let n = 1; n <= r.dice; n++) {
      let sum = 0;
      for (const { p, keeps } of rollsOf(n, r.variant)) {
        let best = 0;
        for (const k of keeps) {
          const u = t + Math.round(k.pts / STEP);
          let left = n - k.used;
          if (!left && r.hotDice) left = r.dice;
          const v = Math.max(bank(u), left && u < top ? roll[left][u] : 0);
          if (v > best) best = v;
        }
        sum += p * best;
      }
      roll[n][t] = sum;
    }
  if (plans.size > 60) plans.clear();
  plans.set(key, roll);
  return roll;
}

function oddsBot(s: GState, p: GState['players'][number]): GAction {
  const r = s.rules;
  const min = p.onBoard ? 0 : r.entry;
  const lead = Math.max(0, ...s.players.filter((x) => x.id !== p.id).map((x) => x.score));
  // last round: only passing the leader counts
  const chase = s.finalFrom !== null ? Math.max(min, lead - p.score + STEP) : 0;
  const roll = planFor(r, min, chase);
  const top = roll[1].length - 1;
  const bankValue = (pts: number) => (chase ? +(pts >= chase) : pts >= min ? (p.score + pts >= r.target ? 1e6 : pts) : -1);
  const rollValue = (pts: number, left: number) => (left ? roll[left][Math.min(top, Math.round(pts / STEP))] : -2);
  if (s.phase === 'kept') return s.diceLeft === 0 || bankValue(s.turnScore) >= rollValue(s.turnScore, s.diceLeft) ? { type: 'bank' } : { type: 'roll' };
  let best: { v: number; a: GAction } | null = null;
  for (let mask = 1; mask < 1 << s.roll.length; mask++) {
    const keep = s.roll.map((_, i) => i).filter((i) => mask & (1 << i));
    const pts = scoreDice(keep.map((i) => s.roll[i]), r.variant);
    if (pts <= 0) continue;
    const total = s.turnScore + pts;
    let left = s.diceLeft - keep.length;
    if (!left && r.hotDice) left = r.dice;
    const b = bankValue(total);
    const v = rollValue(total, left);
    const x = b >= v || !left ? { v: b, a: { type: 'bank', keep } as GAction } : { v, a: { type: 'roll', keep } as GAction };
    if (!best || x.v > best.v || (x.v === best.v && pts > scoreDice((best.a as { keep: number[] }).keep.map((i) => s.roll[i]), r.variant))) best = x;
  }
  return best!.a;
}
