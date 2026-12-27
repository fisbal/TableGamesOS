/**
 * TRENTO: a dice duel around the number 30 (the traditional game of "Thirty").
 * Everyone starts with 30 points. Roll six dice and keep at least one after each
 * roll until all six are kept. Under 30 you lose the difference; exactly 30 is
 * safe; over 30 you attack: roll six dice for the number of points above 30, and
 * every die that shows it takes that many points from a rival, for as long as it
 * keeps coming. At 0 you are out.
 * Or in several heats: the last player standing wins the heat, everybody starts again, and
 * the most heats win the game.
 * Points also come back: for exactly 30, for six of a kind or a straight, and for
 * knocking somebody out. Better dice bring a surprise gift each time.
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

/** Points won: exactly 30; six of a kind or a straight (never a loss, whatever the total); a rival knocked out; a gift of points. */
export const GAIN = { even: 5, six: 10, straight: 10, out: 5, gift: 5 } as const;
/** Points come back, so a long game heats up: from these rounds on, each hit counts double, then triple. */
export const FURY = [6, 10] as const;
export const power = (s: Pick<TState, 'round'>) => 1 + FURY.filter((r) => s.round >= r).length;
/** What a gift can be: points, throwing the dice on the table once more, or ice that saves from the next loss under 30. */
export type Gift = 'points' | 'reroll' | 'ice';
/** What six dice make besides their total. */
export function comboOf(d: number[]): 'six' | 'straight' | null {
  const kinds = new Set(d).size;
  return d.length !== DICE ? null : kinds === 1 ? 'six' : kinds === DICE ? 'straight' : null;
}

export interface Rules {
  /** who gets hit: the attacker's choice, or always the next player */
  aim: 'choose' | 'next';
  /** 0 = until one player is left; otherwise the number of heats, each won by the last player standing */
  rounds: number;
  /** points everyone starts with */
  start: number;
}
export interface TPlayer {
  id: string;
  points: number;
  /** good moves so far (missing in tables saved by older versions) */
  stars?: number;
  /** a block in hand: once, it stops an attack that hits or somebody else's extra die. Its holder is asked each time. */
  block?: boolean;
  /** gifts in hand: a second throw, and ice against the next loss under 30 */
  reroll?: boolean;
  ice?: boolean;
  /** 0 = still playing (in this heat); otherwise 1 for the first one out, 2 for the second… */
  out: number;
  /** heats won */
  wins?: number;
  /** watches the deciding heat */
  sit?: boolean;
  /** left the table for good */
  left?: boolean;
}
export type Ev =
  | { k: 'roll'; by: string }
  | { k: 'under'; by: string; total: number; lost: number; saved?: boolean }
  | { k: 'even'; by: string }
  | { k: 'charge'; by: string; total: number; face: number }
  | { k: 'extra'; by: string }
  | { k: 'strike'; by: string; who: string; face: number; hits: number; dealt: number }
  | { k: 'guard'; who: string }
  | { k: 'block'; who: string; by: string; die?: boolean }
  | { k: 'gain'; who: string; why: 'even' | 'six' | 'straight' | 'out'; n: number }
  | { k: 'gift'; who: string; what: Gift; n: number }
  | { k: 'reroll'; by: string }
  | { k: 'fury'; n: number }
  /** a heat is over and the next one begins */
  | { k: 'heat'; n: number; who: string; decider: boolean }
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
  /** which heat this is (missing = the first one) */
  heat?: number;
  /** 'block' = play waits for somebody who can block */
  phase: 'start' | 'pick' | 'attack' | 'block';
  /** dice rolled and still to choose from */
  roll: number[];
  kept: number[];
  attack: { face: number; who: string | null; dice: number; dealt: number; hits: number } | null;
  /** who is asked to block, and what: an extra die, or hits that have not landed yet */
  ask?: { who: string; what: 'die' | 'hit'; hits: number } | null;
  /** the dice last thrown by a turn that is over, or by the attack under way */
  shown: { by: string; dice: number[]; kind: 'sum' | 'strike'; face: number } | null;
  winner: string[] | null;
  seq: number;
  /** goes up with each throw */
  rollId: number;
  ev: Ev[];
}
export type TAction = { t: 'roll'; keep?: number[] } | { t: 'strike'; who?: string } | { t: 'block'; use: boolean } | { t: 'reroll' };
export type TView = TState & {
  turnId: string;
  /** players who can be attacked now */
  targets: string[];
  /** at the end: how long the winners' show waits for the last move to be seen, and for whoever has just gone out to leave the table (ms) */
  endWait?: number;
  /** why it ended, for the results */
  end?: { reason: 'heats' };
  /** best first; `sort` puts players who are out in the order they went */
  standings: { id: string; score: number; sort: number }[] | null;
};

/** What the table shows one after the other (Board.tsx): the robots wait for it, in ms. */
const SHOW_MS: Partial<Record<Ev['k'], number>> = { dice: 1500, guard: 1300, block: 1300, extra: 1500, gain: 1300, gift: 1700, reroll: 300, fury: 1500, heat: 4800 };
/** Length of the scene shown when somebody goes out. */
export const EXIT_MS = 6400;
const extraMs = (s: TState) => s.ev.reduce((ms, e) => ms + (SHOW_MS[e.k] ?? 0), 0);
const leaving = (s: TState) => s.ev.some((e) => e.k === 'out' && !s.players.find((p) => p.id === e.who)!.left);
const throwDice = (n: number, rng: Rng) => Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
export const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);
const alive = (s: TState) => s.players.filter((p) => !p.out);

function clone(s: TState): TState {
  return { ...s, players: s.players.map((p) => ({ ...p })), roll: s.roll.slice(), kept: s.kept.slice(), attack: s.attack && { ...s.attack }, ask: s.ask && { ...s.ask }, ev: [] };
}

export function rulesFrom(o: Record<string, string | number>): Rules {
  const rounds = Number(o.rounds);
  const start = Number(o.start);
  return { aim: o.aim === 'next' ? 'next' : 'choose', rounds: [3, 5, 10].includes(rounds) ? rounds : 0, start: [20, 30, 50].includes(start) ? start : GOAL };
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

function gain(s: TState, p: TPlayer, why: 'even' | 'six' | 'straight' | 'out') {
  p.points += GAIN[why];
  s.ev.push({ k: 'gain', who: p.id, why, n: GAIN[why] });
}

/** Good moves bring better dice, and each new kind before gold comes with a gift. */
function earn(s: TState, p: TPlayer, stars: number, rng: Rng) {
  const old = tierOf(p.stars, STEPS);
  p.stars = (p.stars ?? 0) + stars;
  const tier = tierOf(p.stars, STEPS);
  if (tier > old) s.ev.push({ k: 'dice', who: p.id, tier });
  for (let i = old + 1; i <= Math.min(tier, GOLD_TIER - 1); i++) {
    // never a second one of something that only fits once in the hand
    const list: Gift[] = ['points', ...(p.reroll ? [] : ['reroll' as const]), ...(p.ice ? [] : ['ice' as const])];
    const what = list[Math.floor(rng() * list.length)]!;
    if (what === 'points') p.points += GAIN.gift;
    else p[what] = true;
    s.ev.push({ k: 'gift', who: p.id, what, n: what === 'points' ? GAIN.gift : 0 });
  }
}

/** One player left: the heat is over. The next one begins, or the game ends after the last. */
function endHeat(s: TState): boolean {
  if (!s.rules.rounds) return false;
  const left = alive(s);
  if (left.length > 1) return false;
  const here = s.players.filter((p) => !p.left);
  if (here.length < 2) return false;
  const won = left[0]!;
  won.wins = (won.wins ?? 0) + 1;
  const heat = s.heat ?? 1;
  const most = Math.max(...here.map((p) => p.wins ?? 0));
  const ahead = here.filter((p) => (p.wins ?? 0) === most);
  s.phase = 'start';
  s.roll = [];
  s.kept = [];
  s.attack = null;
  s.ask = null;
  if (heat >= s.rules.rounds && ahead.length === 1) {
    s.winner = [ahead[0]!.id];
    return true;
  }
  // level after the last heat: those in front play one more between themselves
  const decider = heat >= s.rules.rounds;
  s.heat = heat + 1;
  s.round = 1;
  for (const p of here) {
    p.points = s.rules.start;
    p.sit = decider && !ahead.includes(p);
    p.out = 0;
    if (p.sit) (p.points = 0), (p.out = 1);
  }
  // each heat is opened by the next player
  do s.first = (s.first + 1) % s.players.length;
  while (s.players[s.first]!.out);
  s.turn = s.first;
  s.ev.push({ k: 'heat', n: s.heat, who: won.id, decider });
  return true;
}

function lastOne(s: TState): boolean {
  if (endHeat(s)) return true;
  const left = s.rules.rounds ? s.players.filter((p) => !p.left) : alive(s);
  if (left.length > 1) return false;
  s.winner = left.map((p) => p.id);
  s.phase = 'start';
  s.attack = null;
  s.ask = null;
  s.roll = [];
  s.kept = [];
  return true;
}

function nextTurn(s: TState) {
  s.phase = 'start';
  s.roll = [];
  s.kept = [];
  s.attack = null;
  s.ask = null;
  if (lastOne(s)) return;
  do {
    s.turn = (s.turn + 1) % s.players.length;
    if (s.turn !== s.first) continue;
    s.round++;
    if ((FURY as readonly number[]).includes(s.round)) s.ev.push({ k: 'fury', n: power(s) });
  } while (s.players[s.turn]!.out);
}

/** An extra die has come: everybody with a block may stop it, one after the other from the player after `from`. */
function askDie(s: TState, from: number) {
  const n = s.players.length;
  for (let k = (from - s.turn + n) % n + 1; k < n; k++) {
    const p = s.players[(s.turn + k) % n]!;
    if (p.out || !p.block) continue;
    s.phase = 'block';
    s.ask = { who: p.id, what: 'die', hits: 0 };
    return;
  }
  s.phase = 'attack';
  s.ask = null;
  s.attack!.dice++;
  s.ev.push({ k: 'extra', by: s.players[s.turn]!.id });
}

/** The hits of the last throw reach the target. */
function land(s: TState, hits: number, rng: Rng) {
  const me = s.players[s.turn]!;
  const a = s.attack!;
  const foe = s.players.find((p) => p.id === a.who)!;
  const dealt = Math.min(foe.points, hits * a.face * power(s));
  s.phase = 'attack';
  s.ask = null;
  foe.points -= dealt;
  a.dealt += dealt;
  a.hits += hits;
  a.dice -= hits;
  if (a.dice === 0) a.dice = DICE;
  s.ev.push({ k: 'strike', by: me.id, who: foe.id, face: a.face, hits, dealt });
  if (!foe.points) {
    knockOut(s, foe, me.id);
    gain(s, me, 'out');
  }
  earn(s, me, hits + (foe.points ? 0 : 3), rng);
  if (!hits || !foe.points) nextTurn(s);
}

/** All six dice are kept: lose points, stay safe, or attack. */
function settle(s: TState, rng: Rng) {
  const me = s.players[s.turn]!;
  const total = sum(s.kept);
  s.shown = { by: me.id, dice: s.kept.slice(), kind: 'sum', face: 0 };
  const combo = comboOf(s.kept);
  if (combo) {
    gain(s, me, combo);
    earn(s, me, 2, rng);
  }
  if (total > GOAL) {
    const face = total - GOAL;
    s.phase = 'attack';
    s.roll = [];
    // golden dice: one more, when luck wants it
    const golden = (p: TPlayer) => tierOf(p.stars, STEPS) === GOLD_TIER;
    const lucky = golden(me) && rng() < LUCK;
    const guard = lucky && !me.block && alive(s).filter(golden).length > 1 && rng() < 0.5;
    s.attack = { face, who: null, dice: DICE, dealt: 0, hits: 0 };
    autoAim(s);
    s.ev.push({ k: 'charge', by: me.id, total, face });
    if (guard) {
      me.block = true;
      s.ev.push({ k: 'guard', who: me.id });
    }
    earn(s, me, 1, rng);
    if (lucky && !guard) askDie(s, s.turn);
    return;
  }
  // the combination has paid already
  if (combo) return nextTurn(s);
  if (total === GOAL) {
    s.ev.push({ k: 'even', by: me.id });
    gain(s, me, 'even');
    earn(s, me, 1, rng);
  } else {
    const saved = !!me.ice;
    const lost = saved ? 0 : Math.min(me.points, GOAL - total);
    if (saved) me.ice = false;
    me.points -= lost;
    s.ev.push({ k: 'under', by: me.id, total, lost, ...(saved && { saved }) });
    if (!me.points) knockOut(s, me, null);
  }
  nextTurn(s);
}

/** The holder of a block uses it, or keeps it for later. */
function answer(state: TState, playerId: string, action: TAction, rng: Rng): ReturnType<GameModule<TState, TAction, TView>['apply']> {
  if (state.ask!.who !== playerId) return { ok: false, error: 'err.notYourTurn' };
  if (action?.t !== 'block' || typeof action.use !== 'boolean') return { ok: false, error: 'err.badMove' };
  const s = clone(state);
  s.seq++;
  const { what, hits } = s.ask!;
  const i = s.players.findIndex((p) => p.id === playerId);
  const by = s.players[s.turn]!.id;
  if (!action.use) {
    if (what === 'die') askDie(s, i);
    else land(s, hits, rng);
    return { ok: true, state: s };
  }
  s.players[i]!.block = false;
  s.ask = null;
  if (what === 'die') {
    s.phase = 'attack';
    s.ev.push({ k: 'block', who: playerId, by, die: true });
  } else {
    s.ev.push({ k: 'strike', by, who: playerId, face: s.attack!.face, hits, dealt: 0 }, { k: 'block', who: playerId, by });
    nextTurn(s);
  }
  return { ok: true, state: s };
}

export const trento: GameModule<TState, TAction, TView> = {
  id: 'trento',
  minPlayers: 2,
  maxPlayers: 10,
  // time to see the dice land and the hits arrive, and a player go
  botMs: (s) => 1500 + (leaving(s) ? EXIT_MS : s.phase === 'pick' ? 0 : 500) + extraMs(s),
  options: [
    robotLevel,
    {
      key: 'rounds',
      label: 'opt.rounds',
      default: 0,
      choices: [
        { value: 0, label: 'opt.rounds.0' },
        { value: 3, label: 'opt.rounds.3' },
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
    if (state.phase === 'block') return answer(state, playerId, action, rng);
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

    // a gift: all the dice on the table fly again
    if (action?.t === 'reroll' && s.phase === 'pick' && me.reroll) {
      me.reroll = false;
      s.roll = throwDice(s.roll.length, rng);
      s.rollId++;
      s.ev.push({ k: 'roll', by: me.id }, { k: 'reroll', by: me.id });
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
      s.rollId++;
      s.shown = { by: me.id, dice, kind: 'strike', face: a.face };
      // a block in hand: its holder sees the hits coming and decides
      if (hits && foe.block) {
        s.phase = 'block';
        s.ask = { who, what: 'hit', hits };
      } else land(s, hits, rng);
      return { ok: true, state: s };
    }
    return { ok: false, error: 'err.badMove' };
  },

  // open information: every die is on the table
  view(s) {
    const heats = s.rules.rounds > 0;
    const sort = (p: TPlayer) => (heats ? (p.wins ?? 0) : p.out ? p.out - 100 : p.points);
    return {
      ...s,
      turnId: s.players[s.turn]!.id,
      targets: targets(s),
      // the trophy never cuts the last move short
      endWait: s.winner ? (leaving(s) ? EXIT_MS + 1500 : 2400) + extraMs(s) : undefined,
      end: s.winner && heats ? { reason: 'heats' } : undefined,
      standings: s.winner
        ? s.players.filter((p) => !p.left || s.winner!.includes(p.id)).map((p) => ({ id: p.id, score: heats ? (p.wins ?? 0) : p.points, sort: sort(p) })).sort((a, b) => b.sort - a.sort)
        : null,
    };
  },
  activePlayers: (s) => (s.winner ? [] : [s.phase === 'block' ? s.ask!.who : s.players[s.turn]!.id]),
  result: (s) => (s.winner ? { winners: s.winner } : null),
  bot: (s, id, rng) => trentoBot(s, id, rng),

  onPlayerLeave(state, playerId) {
    const i = state.players.findIndex((p) => p.id === playerId);
    if (i < 0 || state.winner) return state;
    const s = clone(state);
    const p = s.players[i]!;
    p.left = true;
    s.seq++;
    if (p.out) return lastOne(s), s;
    knockOut(s, p, null);
    p.block = false;
    if (lastOne(s)) return s;
    if (i === s.turn) nextTurn(s);
    else if (s.ask?.who === playerId && s.ask.what === 'die') askDie(s, i);
    else if (s.attack?.who === playerId) {
      // the target walked away: the attack goes on against somebody else
      s.ask = null;
      s.phase = 'attack';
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
function planFor(points: number, weight: number, ice = false): number[][] {
  const key = points + ':' + weight + ice;
  const old = plans.get(key);
  if (old) return old;
  const end = (t: number) => (t > GOAL ? (t - GOAL) * HITS * weight : t === GOAL ? GAIN.even : ice ? -3 : GOAL - t >= points ? -points - 12 : t - GOAL);
  const v: number[][] = [Array.from({ length: 37 }, (_, t) => end(t))];
  for (let n = 1; n <= DICE; n++)
    v[n] = Array.from({ length: 37 - n * 6 }, (_, s) => THROWS[n]!.reduce((a, { p, tops }) => a + p * Math.max(...tops.slice(1).map((x, k) => v[n - k - 1]![s + x]!)), 0));
  if (plans.size > 200) plans.clear();
  plans.set(key, v);
  return v;
}

/** How many of the highest dice to keep for the best result. */
export function bestKeep(roll: number[], kept: number[], points: number, weight = 1, ice = false): number {
  const v = planFor(points, weight, ice);
  const top = roll.slice().sort((a, b) => b - a);
  let best = 1;
  let value = -Infinity;
  for (let k = 1; k <= roll.length; k++) {
    const x = v[roll.length - k]![sum(kept) + sum(top.slice(0, k))]!;
    if (x > value + 1e-9) (value = x), (best = k);
  }
  return best;
}

/** What throwing these dice again is worth, on average, next to playing them as well as possible. */
function rerollGain(roll: number[], kept: number[], points: number, weight: number, ice = false): number {
  const v = planFor(points, weight, ice);
  const top = roll.slice().sort((a, b) => b - a);
  const now = Math.max(...top.map((_, k) => v[roll.length - k - 1]![sum(kept) + sum(top.slice(0, k + 1))]!));
  return v[roll.length]![sum(kept)]! - now;
}

/** Easy blocks on a whim, Medium keeps the block for a real blow, Hard for a deadly one or a big one. */
function wantsBlock(s: TState, level: number, rng: Rng): boolean {
  if (level === 1) return rng() < 0.5;
  const me = s.players.find((p) => p.id === s.ask!.who)!;
  const a = s.attack!;
  // an extra die only matters to its target
  if (s.ask!.what === 'die') return a.who === me.id && a.face >= 5 && level === 3 && me.points <= a.face * power(s);
  const blow = s.ask!.hits * a.face * power(s);
  return blow >= me.points || blow >= (level === 3 ? 6 : 4);
}

/** Easy settles too fast for middling dice, Medium keeps every 5 and 6, Hard knows the exact odds and whom to hit. */
export function trentoBot(s: TState, playerId: string, rng: Rng): TAction | null {
  const me = s.players[s.turn];
  const level = s.level ?? 2;
  if (s.phase === 'block' && !s.winner) return s.ask!.who === playerId ? { t: 'block', use: wantsBlock(s, level, rng) } : null;
  if (!me || me.id !== playerId || s.winner) return null;
  if (s.phase === 'attack') {
    const list = targets(s).map((id) => s.players.find((p) => p.id === id)!);
    if (s.attack!.who) return { t: 'strike' };
    if (level === 1) return { t: 'strike', who: list[Math.floor(rng() * list.length)]!.id };
    const low = list.reduce((a, b) => (b.points < a.points ? b : a));
    const high = list.reduce((a, b) => (b.points > a.points ? b : a));
    // Hard finishes off whoever is within reach, otherwise wears down the strongest
    return { t: 'strike', who: (level === 3 && low.points <= s.attack!.face * 2 * power(s) ? low : high).id };
  }
  if (s.phase === 'start') return { t: 'roll' };
  const order = s.roll.map((_, i) => i).sort((a, b) => s.roll[b]! - s.roll[a]!);
  const over = (min: number) => Math.max(1, s.roll.filter((d) => d >= min).length);
  const weight = power(s) / Math.sqrt(alive(s).length - 1);
  // a second throw: on a whim for Easy, when nothing good shows for Medium, when the odds say so for Hard
  if (me.reroll && s.roll.length > 1) {
    const poor = s.roll.every((d) => d < 5);
    if (level === 1 ? poor && rng() < 0.4 : level === 2 ? poor : rerollGain(s.roll, s.kept, me.points, weight, me.ice) > 2.5) return { t: 'reroll' };
  }
  const n = level === 1 ? over(rng() < 0.4 ? 4 : 5) : level === 2 ? over(5) : bestKeep(s.roll, s.kept, me.points, weight, me.ice);
  return { t: 'roll', keep: order.slice(0, n) };
}
