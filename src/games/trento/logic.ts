/**
 * TRENTO: a dice duel around the number 30 (the traditional game of "Thirty").
 * Everyone starts with 30 points. Roll six dice and keep at least one after each
 * roll until all six are kept. Under 30 you lose the difference; exactly 30 is
 * safe; over 30 you attack: roll six dice for the number of points above 30, and
 * every die that shows it takes that many points from a rival, for as long as it
 * keeps coming. At 0 you are out.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { botLevel, robotLevel } from '../../shared/level';
import { GOLD_TIER, tierOf } from '../../shared/dice';

export const GOAL = 30;
export const DICE = 6;
/** Stars that bring better dice (src/shared/dice.ts): 1 for reaching 30, 1 for each hit, 3 for knocking somebody out. */
export const STEPS = [2, 5, 9, 14, 20] as const;
/** How often golden dice bring a surprise with an attack: one more die, or a block once two players have gold. */
export const LUCK = 0.5;

export interface Rules {
  /** who gets hit: the attacker's choice, or always the next player */
  aim: 'choose' | 'next';
  /** 0 = until one player is left; otherwise the number of rounds */
  rounds: number;
  /** points everyone starts with */
  start: number;
}
export interface TPlayer {
  id: string;
  points: number;
  /** good moves so far (missing in tables saved by older versions) */
  stars?: number;
  /** a block in hand: it stops the next attack that hits, or somebody else's extra die, whichever comes first */
  block?: boolean;
  /** 0 = still playing; otherwise 1 for the first one out, 2 for the second… */
  out: number;
  /** left the table for good */
  left?: boolean;
}
export type Ev =
  | { k: 'roll'; by: string }
  | { k: 'under'; by: string; total: number; lost: number }
  | { k: 'even'; by: string }
  | { k: 'charge'; by: string; total: number; face: number; extra?: boolean }
  | { k: 'strike'; by: string; who: string; face: number; hits: number; dealt: number }
  | { k: 'guard'; who: string }
  | { k: 'block'; who: string; by: string; die?: boolean }
  | { k: 'dice'; who: string; tier: number }
  | { k: 'out'; who: string; by: string | null };

export interface TState {
  level?: number;
  rules: Rules;
  players: TPlayer[];
  turn: number;
  /** index of the first player: a round ends when play comes back there */
  first: number;
  round: number;
  phase: 'start' | 'pick' | 'attack';
  /** dice rolled and still to choose from */
  roll: number[];
  kept: number[];
  attack: { face: number; who: string | null; dice: number; dealt: number; hits: number } | null;
  /** the dice last thrown by a turn that is over, or by the attack under way */
  shown: { by: string; dice: number[]; kind: 'sum' | 'strike'; face: number } | null;
  winner: string[] | null;
  seq: number;
  /** goes up with each throw */
  rollId: number;
  ev: Ev[];
}
export type TAction = { t: 'roll'; keep?: number[] } | { t: 'strike'; who?: string };
export type TView = TState & {
  turnId: string;
  /** players who can be attacked now */
  targets: string[];
  /** when somebody has just gone out: how long the end of the game waits for them to leave the table (ms) */
  endWait?: number;
  /** best first; `sort` puts players who are out in the order they went */
  standings: { id: string; score: number; sort: number }[] | null;
};

/** Length of the scene shown when somebody goes out. */
export const EXIT_MS = 6400;
const leaving = (s: TState) => s.ev.some((e) => e.k === 'out' && !s.players.find((p) => p.id === e.who)!.left);
const throwDice = (n: number, rng: Rng) => Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
export const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);
const alive = (s: TState) => s.players.filter((p) => !p.out);

function clone(s: TState): TState {
  return { ...s, players: s.players.map((p) => ({ ...p })), roll: s.roll.slice(), kept: s.kept.slice(), attack: s.attack && { ...s.attack }, ev: [] };
}

export function rulesFrom(o: Record<string, string | number>): Rules {
  const rounds = Number(o.rounds);
  const start = Number(o.start);
  return { aim: o.aim === 'next' ? 'next' : 'choose', rounds: [5, 10].includes(rounds) ? rounds : 0, start: [20, 30, 50].includes(start) ? start : GOAL };
}

/** The next player still in the game after place `i`. */
function after(s: TState, i: number): TPlayer | null {
  for (let k = 1; k < s.players.length; k++) {
    const p = s.players[(i + k) % s.players.length]!;
    if (!p.out) return p;
  }
  return null;
}

function targets(s: TState): string[] {
  const me = s.players[s.turn]!;
  if (s.phase !== 'attack' || s.winner) return [];
  if (s.attack!.who) return [s.attack!.who];
  return alive(s).filter((p) => p !== me).map((p) => p.id);
}

/** Nobody to choose between: the target is known. */
function autoAim(s: TState) {
  const a = s.attack!;
  const others = alive(s).filter((p) => p !== s.players[s.turn]);
  if (s.rules.aim === 'next') a.who = after(s, s.turn)?.id ?? null;
  else a.who = others.length === 1 ? others[0]!.id : null;
}

function knockOut(s: TState, p: TPlayer, by: string | null) {
  p.points = 0;
  p.out = 1 + Math.max(0, ...s.players.map((x) => x.out));
  s.ev.push({ k: 'out', who: p.id, by });
}

/** Good moves bring better dice. */
function earn(s: TState, p: TPlayer, stars: number) {
  const old = tierOf(p.stars, STEPS);
  p.stars = (p.stars ?? 0) + stars;
  const tier = tierOf(p.stars, STEPS);
  if (tier > old) s.ev.push({ k: 'dice', who: p.id, tier });
}

function lastOne(s: TState): boolean {
  const left = alive(s);
  if (left.length > 1) return false;
  s.winner = left.map((p) => p.id);
  s.phase = 'start';
  s.attack = null;
  s.roll = [];
  s.kept = [];
  return true;
}

function nextTurn(s: TState) {
  s.phase = 'start';
  s.roll = [];
  s.kept = [];
  s.attack = null;
  if (lastOne(s)) return;
  do {
    s.turn = (s.turn + 1) % s.players.length;
    if (s.turn === s.first) s.round++;
  } while (s.players[s.turn]!.out);
  if (s.rules.rounds && s.round > s.rules.rounds) {
    s.round = s.rules.rounds;
    const best = Math.max(...alive(s).map((p) => p.points));
    s.winner = alive(s).filter((p) => p.points === best).map((p) => p.id);
  }
}

/** All six dice are kept: lose points, stay safe, or attack. */
function settle(s: TState, rng: Rng) {
  const me = s.players[s.turn]!;
  const total = sum(s.kept);
  s.shown = { by: me.id, dice: s.kept.slice(), kind: 'sum', face: 0 };
  if (total > GOAL) {
    const face = total - GOAL;
    s.phase = 'attack';
    s.roll = [];
    // golden dice: one more, when luck wants it
    const golden = (p: TPlayer) => tierOf(p.stars, STEPS) === GOLD_TIER;
    const lucky = golden(me) && rng() < LUCK;
    const guard = lucky && !me.block && alive(s).filter(golden).length > 1 && rng() < 0.5;
    const stopper = lucky && !guard ? alive(s).find((p) => p !== me && p.block) : undefined;
    const extra = lucky && !guard && !stopper;
    s.attack = { face, who: null, dice: DICE + +extra, dealt: 0, hits: 0 };
    autoAim(s);
    s.ev.push({ k: 'charge', by: me.id, total, face, ...(extra && { extra }) });
    if (stopper) {
      stopper.block = false;
      s.ev.push({ k: 'block', who: stopper.id, by: me.id, die: true });
    }
    if (guard) {
      me.block = true;
      s.ev.push({ k: 'guard', who: me.id });
    }
    earn(s, me, 1);
    return;
  }
  if (total === GOAL) {
    s.ev.push({ k: 'even', by: me.id });
    earn(s, me, 1);
  }
  else {
    const lost = Math.min(me.points, GOAL - total);
    me.points -= lost;
    s.ev.push({ k: 'under', by: me.id, total, lost });
    if (!me.points) knockOut(s, me, null);
  }
  nextTurn(s);
}

export const trento: GameModule<TState, TAction, TView> = {
  id: 'trento',
  minPlayers: 2,
  maxPlayers: 10,
  // time to see the dice land and the hits arrive, and a player go
  botMs: (s) => 1500 + (leaving(s) ? EXIT_MS : s.phase === 'pick' ? 0 : 500) + (s.ev.some((e) => ['dice', 'guard', 'block'].includes(e.k)) ? 1300 : 0),
  options: [
    robotLevel,
    {
      key: 'rounds',
      label: 'opt.rounds',
      default: 0,
      choices: [
        { value: 0, label: 'opt.rounds.0' },
        { value: 5, label: 'opt.rounds.5' },
        { value: 10, label: 'opt.rounds.10' },
      ],
    },
    {
      key: 'aim',
      label: 'opt.aim',
      default: 'choose',
      choices: [
        { value: 'choose', label: 'opt.aim.choose' },
        { value: 'next', label: 'opt.aim.next' },
      ],
    },
    {
      key: 'start',
      label: 'opt.start',
      default: GOAL,
      choices: [
        { value: 20, label: 'opt.start.20' },
        { value: 30, label: 'opt.start.30' },
        { value: 50, label: 'opt.start.50' },
      ],
    },
  ],

  setup(players: PlayerRef[], options, rng) {
    const rules = rulesFrom(options);
    const first = Math.floor(rng() * players.length);
    return {
      level: botLevel(options),
      rules,
      players: players.map((p) => ({ id: p.id, points: rules.start, stars: 0, out: 0 })),
      turn: first,
      first,
      round: 1,
      phase: 'start',
      roll: [],
      kept: [],
      attack: null,
      shown: null,
      winner: null,
      seq: 1,
      rollId: 0,
      ev: [],
    };
  },

  apply(state, playerId, action, rng) {
    if (state.winner) return { ok: false, error: 'err.gameOver' };
    if (state.players[state.turn]?.id !== playerId) return { ok: false, error: 'err.notYourTurn' };
    const s = clone(state);
    const me = s.players[s.turn]!;
    s.seq++;

    if (action?.t === 'roll' && s.phase !== 'attack') {
      if (s.phase === 'pick') {
        const keep = [...new Set(Array.isArray(action.keep) ? action.keep : [])];
        if (!keep.length) return { ok: false, error: 'trento.err.pick' };
        if (keep.some((i) => !Number.isInteger(i) || i < 0 || i >= s.roll.length)) return { ok: false, error: 'err.badMove' };
        s.kept.push(...keep.map((i) => s.roll[i]!));
        s.roll = [];
        if (s.kept.length === DICE) {
          settle(s, rng);
          return { ok: true, state: s };
        }
      }
      s.shown = null;
      s.roll = throwDice(DICE - s.kept.length, rng);
      s.rollId++;
      s.phase = 'pick';
      s.ev.push({ k: 'roll', by: me.id });
      // the last die leaves no choice
      if (s.roll.length === 1) {
        s.kept.push(s.roll[0]!);
        settle(s, rng);
      }
      return { ok: true, state: s };
    }

    if (action?.t === 'strike' && s.phase === 'attack') {
      const a = s.attack!;
      const who = a.who ?? action.who;
      if (!who) return { ok: false, error: 'trento.err.aim' };
      if (!targets(s).includes(who)) return { ok: false, error: 'err.badMove' };
      a.who = who;
      const foe = s.players.find((p) => p.id === who)!;
      const dice = throwDice(a.dice, rng);
      const hits = dice.filter((d) => d === a.face).length;
      const blocked = !!hits && !!foe.block;
      const dealt = blocked ? 0 : Math.min(foe.points, hits * a.face);
      s.rollId++;
      s.shown = { by: me.id, dice, kind: 'strike', face: a.face };
      if (blocked) {
        foe.block = false;
        s.ev.push({ k: 'strike', by: me.id, who, face: a.face, hits, dealt }, { k: 'block', who, by: me.id });
        nextTurn(s);
        return { ok: true, state: s };
      }
      foe.points -= dealt;
      a.dealt += dealt;
      a.hits += hits;
      a.dice -= hits;
      if (a.dice === 0) a.dice = DICE;
      s.ev.push({ k: 'strike', by: me.id, who, face: a.face, hits, dealt });
      earn(s, me, hits + (foe.points ? 0 : 3));
      if (!foe.points) knockOut(s, foe, me.id);
      if (!hits || !foe.points) nextTurn(s);
      return { ok: true, state: s };
    }
    return { ok: false, error: 'err.badMove' };
  },

  // open information: every die is on the table
  view(s) {
    const sort = (p: TPlayer) => (p.out ? p.out - 100 : p.points);
    return {
      ...s,
      turnId: s.players[s.turn]!.id,
      targets: targets(s),
      endWait: leaving(s) ? EXIT_MS + 1500 : undefined,
      standings: s.winner
        ? s.players.filter((p) => !p.left || s.winner!.includes(p.id)).map((p) => ({ id: p.id, score: p.points, sort: sort(p) })).sort((a, b) => b.sort - a.sort)
        : null,
    };
  },
  activePlayers: (s) => (s.winner ? [] : [s.players[s.turn]!.id]),
  result: (s) => (s.winner ? { winners: s.winner } : null),
  bot: (s, id, rng) => trentoBot(s, id, rng),

  onPlayerLeave(state, playerId) {
    const i = state.players.findIndex((p) => p.id === playerId);
    if (i < 0 || state.winner) return state;
    const s = clone(state);
    const p = s.players[i]!;
    p.left = true;
    s.seq++;
    if (p.out) return s;
    knockOut(s, p, null);
    if (i === s.turn || alive(s).length < 2) nextTurn(s);
    else if (s.attack?.who === playerId) {
      // the target walked away: the attack goes on against somebody else
      s.attack.who = null;
      autoAim(s);
    }
    return s;
  },
};

/* ---------------------------------------------------------------- robots */

const FACT = [1, 1, 2, 6, 24, 120, 720];
/** Every different throw of n dice, highest first, with its probability. */
const THROWS: { p: number; tops: number[] }[][] = Array.from({ length: DICE + 1 }, () => []);
for (let n = 1; n <= DICE; n++) {
  const go = (d: number[], from: number) => {
    if (d.length === n) {
      let ways = FACT[n]!;
      for (let f = 1; f <= 6; f++) ways /= FACT[d.filter((x) => x === f).length]!;
      // tops[k] = sum of the k highest dice
      THROWS[n]!.push({ p: ways / 6 ** n, tops: d.reduce((a, x) => [...a, a[a.length - 1]! + x], [0]) });
      return;
    }
    for (let f = from; f >= 1; f--) go([...d, f], f);
  };
  go([], 6);
}

/** Average number of hits in a whole attack (about 1.2). */
export const HITS = (() => {
  const C = (n: number, k: number) => FACT[n]! / (FACT[k]! * FACT[n - k]!);
  const from = (six: number) => {
    const h = [six];
    for (let n = 1; n <= DICE; n++) {
      h[n] = 0;
      for (let k = 1; k <= n; k++) h[n]! += C(n, k) * (1 / 6) ** k * (5 / 6) ** (n - k) * (k + h[n - k]!);
    }
    return h[DICE]!;
  };
  let x = 1;
  for (let i = 0; i < 30; i++) x = from(x);
  return x;
})();

const plans = new Map<string, number[][]>();
/** plan[n][s]: what it is worth to roll n dice with s already kept, playing perfectly from there. */
function planFor(points: number, weight: number): number[][] {
  const key = points + ':' + weight;
  const old = plans.get(key);
  if (old) return old;
  const end = (t: number) => (t > GOAL ? (t - GOAL) * HITS * weight : GOAL - t >= points ? -points - 12 : t - GOAL);
  const v: number[][] = [Array.from({ length: 37 }, (_, t) => end(t))];
  for (let n = 1; n <= DICE; n++)
    v[n] = Array.from({ length: 37 - n * 6 }, (_, s) => THROWS[n]!.reduce((a, { p, tops }) => a + p * Math.max(...tops.slice(1).map((x, k) => v[n - k - 1]![s + x]!)), 0));
  if (plans.size > 200) plans.clear();
  plans.set(key, v);
  return v;
}

/** How many of the highest dice to keep for the best result. */
export function bestKeep(roll: number[], kept: number[], points: number, weight = 1): number {
  const v = planFor(points, weight);
  const top = roll.slice().sort((a, b) => b - a);
  let best = 1;
  let value = -Infinity;
  for (let k = 1; k <= roll.length; k++) {
    const x = v[roll.length - k]![sum(kept) + sum(top.slice(0, k))]!;
    if (x > value + 1e-9) (value = x), (best = k);
  }
  return best;
}

/** Easy settles too fast for middling dice, Medium keeps every 5 and 6, Hard knows the exact odds and whom to hit. */
export function trentoBot(s: TState, playerId: string, rng: Rng): TAction | null {
  const me = s.players[s.turn];
  if (!me || me.id !== playerId || s.winner) return null;
  const level = s.level ?? 2;
  if (s.phase === 'attack') {
    const list = targets(s).map((id) => s.players.find((p) => p.id === id)!);
    if (s.attack!.who) return { t: 'strike' };
    if (level === 1) return { t: 'strike', who: list[Math.floor(rng() * list.length)]!.id };
    const low = list.reduce((a, b) => (b.points < a.points ? b : a));
    const high = list.reduce((a, b) => (b.points > a.points ? b : a));
    // Hard finishes off whoever is within reach, otherwise wears down the strongest
    return { t: 'strike', who: (level === 3 && !s.rules.rounds && low.points <= s.attack!.face * 2 ? low : high).id };
  }
  if (s.phase === 'start') return { t: 'roll' };
  const order = s.roll.map((_, i) => i).sort((a, b) => s.roll[b]! - s.roll[a]!);
  const over = (min: number) => Math.max(1, s.roll.filter((d) => d >= min).length);
  const n = level === 1 ? over(rng() < 0.4 ? 4 : 5) : level === 2 ? over(5) : bestKeep(s.roll, s.kept, me.points, 1 / Math.sqrt(alive(s).length - 1));
  return { t: 'roll', keep: order.slice(0, n) };
}
