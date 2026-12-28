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
 * With golden dice, dice that show the same number win more: three a defence or attack
 * gift, four points to take instead of playing the total, five a gift of your choice,
 * six the jackpot (points, and nobody can touch you until your next turn).
 * Gifts pile up, several of the same kind too, and nothing is ever used by itself: their
 * holder always chooses the moment.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { botLevel, robotLevel } from '../../shared/level';
import { GOLD_TIER, tierOf } from '../../shared/dice';

export const GOAL = 30;
export const DICE = 6;
/** Stars that bring better dice (src/shared/dice.ts): 1 for reaching 30, 1 for each hit, 3 for knocking somebody out. */
export const STEPS = [2, 4, 7, 10, 14] as const;
/** How often golden dice bring a surprise with an attack: one more die, or a block once two players have gold. */
export const LUCK = 0.5;

/** Points won: exactly 30; six of a kind or a straight (never a loss, whatever the total); a rival knocked out; a gift of points. */
export const GAIN = { even: 5, six: 10, straight: 10, out: 5, gift: 5, four: 6, five: 8, jackpot: 15 } as const;
/** Points come back, so a long game heats up: from these rounds on, each hit counts double, then triple, and one more every few rounds. */
export const FURY = [6, 10] as const;
/** From the second heat on the dice are already good, and points come in faster: it heats up sooner. */
export const FURY_SOON = [4, 7] as const;
export const power = (s: Pick<TState, 'round' | 'heat'>) => {
  const [from, next] = (s.heat ?? 1) > 1 ? FURY_SOON : FURY;
  return s.round < from ? 1 : 2 + Math.floor((s.round - from) / (next - from));
};
/**
 * What a gift can be: points, throwing the dice on the table once more, ice that saves from the next loss under 30;
 * and with golden dice also: a block, a mirror that sends hits back; and for one attack, hits that count double, points stolen instead of lost, or a storm that hits every rival at once. A skip makes a rival miss a turn.
 */
export type Gift = 'points' | 'reroll' | 'ice' | 'block' | 'mirror' | 'double' | 'steal' | 'storm' | 'skip';
export type Held = Exclude<Gift, 'points'>;
export const DEFENCE: readonly Held[] = ['ice', 'block', 'mirror'];
export const ATTACK: readonly Held[] = ['double', 'steal', 'storm', 'skip'];
export const HELD: readonly Held[] = [...DEFENCE, ...ATTACK, 'reroll'];
/** Gifts played when an attack begins, before its first throw. */
export type Boost = 'double' | 'steal' | 'storm';
/** The numbers kept three times or more: how often the best one shows, and how many there are. */
export function alike(d: number[]): { n: number; face: number; sets: number } {
  const count = [0, 0, 0, 0, 0, 0, 0];
  for (const x of d) count[x]!++;
  const n = Math.max(...count);
  return { n, face: count.lastIndexOf(n), sets: count.filter((c) => c >= 3).length };
}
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
type Count = number | boolean;
export interface TPlayer {
  id: string;
  points: number;
  /** good moves so far (missing in tables saved by older versions) */
  stars?: number;
  /** gifts in hand, how many of each (`count`; true = 1, in tables saved by older versions) */
  /** stops an attack that hits, or somebody else's extra die */
  block?: Count;
  /** a second throw */
  reroll?: Count;
  /** cancels a loss under 30 */
  ice?: Count;
  /** the hits go back to whoever sent them */
  mirror?: Count;
  /** for one attack: hits count double, what it takes comes to the attacker, everybody is hit */
  double?: Count;
  steal?: Count;
  storm?: Count;
  /** used before rolling: a rival misses their next turn */
  skip?: Count;
  /** will miss the next turn; and has just missed one (nobody misses two in a row) */
  miss?: boolean;
  missed?: boolean;
  /** jackpot: nobody can attack this player until their next turn */
  safe?: boolean;
  /** 0 = still playing (in this heat); otherwise 1 for the first one out, 2 for the second… */
  out: number;
  /** heats won */
  wins?: number;
  /** watches the deciding heat */
  sit?: boolean;
  /** left the table for good */
  left?: boolean;
}
type Why = 'even' | 'six' | 'straight' | 'out' | 'four' | 'jackpot';
export type Ev =
  | { k: 'roll'; by: string }
  | { k: 'under'; by: string; total: number; lost: number; saved?: boolean }
  | { k: 'even'; by: string }
  | { k: 'charge'; by: string; total: number; face: number }
  | { k: 'extra'; by: string }
  | { k: 'strike'; by: string; who: string; face: number; hits: number; dealt: number; steal?: boolean; all?: boolean }
  /** `who` sends the hits back to `by`; `nth` = how many times they have been sent back; `open` = `by` may send them back again, so nothing is lost yet */
  | { k: 'mirror'; who: string; by: string; dealt: number; nth?: number; open?: boolean }
  /** hits sent back, and not sent back again */
  | { k: 'hurt'; who: string; dealt: number }
  | { k: 'guard'; who: string }
  | { k: 'block'; who: string; by: string; die?: boolean }
  | { k: 'gain'; who: string; why: Why; n: number }
  | { k: 'gift'; who: string; what: Gift; n: number }
  | { k: 'reroll'; by: string }
  /** a gift goes into the attack */
  | { k: 'use'; by: string; what: Boost }
  /** golden dice: n of the same number */
  | { k: 'set'; who: string; n: number; face: number }
  /** nobody can touch this player until their next turn */
  | { k: 'safe'; who: string }
  | { k: 'skip'; by: string; who: string }
  /** somebody's turn is jumped over */
  | { k: 'missed'; who: string }
  /** an attack with nobody left to hit */
  | { k: 'bounce'; by: string; who: string }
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
  /** 'block' = play waits for somebody who can use a gift (`ask`); 'prize' = four or five of a kind with golden dice: the player chooses */
  phase: 'start' | 'pick' | 'attack' | 'block' | 'prize';
  /** dice rolled and still to choose from */
  roll: number[];
  kept: number[];
  attack: { face: number; who: string | null; dice: number; dealt: number; hits: number; double?: boolean; steal?: boolean; /** everybody at once, nobody can block */ all?: boolean } | null;
  /** how many of a kind are being paid */
  prize?: { n: 4 | 5; face: number } | null;
  /** who is asked to use a gift, against what: an extra die, hits that have not landed yet, their own loss under 30 (`hits` = points), or hits sent back to them (`nth` times) */
  ask?: { who: string; what: 'die' | 'hit' | 'loss' | 'back'; hits: number; nth?: number } | null;
  /** the dice last thrown by a turn that is over, or by the attack under way */
  shown: { by: string; dice: number[]; kind: 'sum' | 'strike'; face: number } | null;
  winner: string[] | null;
  seq: number;
  /** goes up with each throw */
  rollId: number;
  ev: Ev[];
}
export type TAction = { t: 'roll'; keep?: number[] } | { t: 'strike'; who?: string } | { t: 'block'; use: boolean | 'mirror' } | { t: 'use'; what: Boost } | { t: 'reroll' } | { t: 'prize'; pick: Gift | 'go' } | { t: 'skip'; who: string };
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
const SHOW_MS: Partial<Record<Ev['k'], number>> = { dice: 1500, guard: 1300, block: 1300, extra: 1500, gain: 1300, gift: 1700, reroll: 300, fury: 1500, heat: 4800, set: 1100, safe: 1300, bounce: 1700, mirror: 2200, hurt: 700, use: 900, skip: 1900, missed: 1400 };
/** Length of the scene shown when somebody goes out. */
export const EXIT_MS = 6400;
const extraMs = (s: TState) => s.ev.reduce((ms, e) => ms + (SHOW_MS[e.k] ?? 0), 0);
const leaving = (s: TState) => s.ev.some((e) => e.k === 'out' && !s.players.find((p) => p.id === e.who)!.left);
const throwDice = (n: number, rng: Rng) => Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
export const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);
const alive = (s: Pick<TState, 'players'>) => s.players.filter((p) => !p.out);
const golden = (p: TPlayer) => tierOf(p.stars, STEPS) === GOLD_TIER;
/** How many of a gift a player holds. */
export const count = (p: TPlayer, g: Held) => Number(p[g] ?? 0);
const add = (p: TPlayer, g: Held, n: number) => (p[g] = count(p, g) + n);
/** Gifts the attacker can put into the attack under way: before the first throw, one of each kind, rain of fire or the magnet but not both. */
export function boosts(s: Pick<TState, 'phase' | 'attack' | 'players' | 'turn'>): Boost[] {
  const a = s.attack;
  const me = s.players[s.turn]!;
  if (s.phase !== 'attack' || !a || a.hits) return [];
  // stealing from a whole table at once would end the game
  const free = { double: !a.double, steal: !a.steal && !a.all, storm: !a.steal && !a.all && alive(s).filter((p) => p !== me && !p.safe).length > 1 };
  return (['double', 'steal', 'storm'] as const).filter((g) => free[g] && count(me, g));
}
/** What each hit of the attack under way takes. */
export const bite = (s: Pick<TState, 'round' | 'heat' | 'attack'>) => (s.attack ? s.attack.face * power(s) * (s.attack.double ? 2 : 1) : 0);
/** What the player whose turn it is may choose from, with four or five of a kind. */
export function prizes(s: Pick<TState, 'prize' | 'players' | 'turn'>): (Gift | 'go')[] {
  if (!s.prize) return [];
  if (s.prize.n === 4) return ['points', 'go'];
  return ['points', ...HELD.filter((g) => g !== 'storm' || alive(s).length > 2)];
}

function clone(s: TState): TState {
  return { ...s, players: s.players.map((p) => ({ ...p })), roll: s.roll.slice(), kept: s.kept.slice(), attack: s.attack && { ...s.attack }, ask: s.ask && { ...s.ask }, ev: [] };
}

export function rulesFrom(o: Record<string, string | number>): Rules {
  const rounds = Number(o.rounds);
  const start = Number(o.start);
  return { aim: o.aim === 'next' ? 'next' : 'choose', rounds: [3, 5, 10].includes(rounds) ? rounds : 0, start: [20, 30, 50].includes(start) ? start : GOAL };
}

/** The next player who can be attacked after place `i`. */
function after(s: TState, i: number): TPlayer | null {
  for (let k = 1; k < s.players.length; k++) {
    const p = s.players[(i + k) % s.players.length]!;
    if (!p.out && !p.safe) return p;
  }
  return null;
}

function targets(s: TState): string[] {
  const me = s.players[s.turn]!;
  if (s.phase !== 'attack' || s.winner) return [];
  if (s.attack!.who) return [s.attack!.who];
  return alive(s).filter((p) => p !== me && !p.safe).map((p) => p.id);
}

/** Who can be made to miss a turn: nobody untouchable, and nobody twice in a row. */
export const skippable = (s: Pick<TState, 'players' | 'turn'>) => alive(s).filter((p) => p !== s.players[s.turn] && !p.safe && !p.miss && !p.missed);

/** Nobody to choose between: the target is known. */
function autoAim(s: TState) {
  const a = s.attack!;
  const others = alive(s).filter((p) => p !== s.players[s.turn] && !p.safe);
  if (s.rules.aim === 'next') a.who = after(s, s.turn)?.id ?? null;
  else a.who = others.length === 1 ? others[0]!.id : null;
}

function knockOut(s: TState, p: TPlayer, by: string | null) {
  p.points = 0;
  p.out = 1 + Math.max(0, ...s.players.map((x) => x.out));
  s.ev.push({ k: 'out', who: p.id, by });
}

function gain(s: TState, p: TPlayer, why: Why) {
  p.points += GAIN[why];
  s.ev.push({ k: 'gain', who: p.id, why, n: GAIN[why] });
}

function give(s: TState, p: TPlayer, what: Gift, points: number) {
  if (what === 'points') p.points += points;
  else add(p, what, 1);
  s.ev.push({ k: 'gift', who: p.id, what, n: what === 'points' ? points : 0 });
}

/** Golden dice, three of a kind (or four, when the total was played): something to defend with or something to attack with, one of each for two sets of three. */
function trio(s: TState, p: TPlayer, rng: Rng) {
  const { n, sets, face } = alike(s.shown!.dice);
  if (p.out || (n !== 3 && n !== 4)) return;
  const first = rng() < 0.5 ? DEFENCE : ATTACK;
  let told = n === 4;
  for (const kind of sets > 1 ? [DEFENCE, ATTACK] : [first]) {
    // a storm is only worth something against several rivals
    const list = kind.filter((g) => g !== 'storm' || alive(s).length > 2);
    if (!told) s.ev.push({ k: 'set', who: p.id, n, face });
    told = true;
    give(s, p, list[Math.floor(rng() * list.length)]!, 0);
  }
}

/** Good moves bring better dice, and each new kind before gold comes with a gift. */
function earn(s: TState, p: TPlayer, stars: number, rng: Rng) {
  const old = tierOf(p.stars, STEPS);
  p.stars = (p.stars ?? 0) + stars;
  const tier = tierOf(p.stars, STEPS);
  if (tier > old) s.ev.push({ k: 'dice', who: p.id, tier });
  for (let i = old + 1; i <= Math.min(tier, GOLD_TIER - 1); i++) {
    const list: Gift[] = ['points', 'reroll', 'ice'];
    const what = list[Math.floor(rng() * list.length)]!;
    give(s, p, what, GAIN.gift);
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
  s.prize = null;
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
    p.safe = p.miss = p.missed = false;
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

/** The player whose turn has come misses it. */
function jumped(s: TState): boolean {
  const p = s.players[s.turn]!;
  if (!p.miss) return false;
  p.miss = p.safe = false;
  p.missed = true;
  s.ev.push({ k: 'missed', who: p.id });
  return true;
}

function nextTurn(s: TState) {
  s.phase = 'start';
  s.roll = [];
  s.kept = [];
  s.attack = null;
  s.ask = null;
  s.prize = null;
  if (lastOne(s)) return;
  do {
    s.turn = (s.turn + 1) % s.players.length;
    if (s.turn !== s.first) continue;
    s.round++;
    if (power(s) > power({ heat: s.heat, round: s.round - 1 })) s.ev.push({ k: 'fury', n: power(s) });
  } while (s.players[s.turn]!.out || jumped(s));
  const next = s.players[s.turn]!;
  next.safe = next.missed = false;
}

/** How many players are asked about one extra die: on a big table, asking everybody would take a minute. */
const ASKS = 3;
/** An extra die has come: players with a block may stop it, one after the other from the player after `from`. */
function askDie(s: TState, from: number) {
  const n = s.players.length;
  const nth = (s.ask?.nth ?? 0) + 1;
  for (let k = (from - s.turn + n) % n + 1; k < n && nth <= ASKS; k++) {
    const p = s.players[(s.turn + k) % n]!;
    if (p.out || !count(p, 'block')) continue;
    s.phase = 'block';
    s.ask = { who: p.id, what: 'die', hits: 0, nth };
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
  const dealt = Math.min(foe.points, hits * bite(s));
  s.phase = 'attack';
  s.ask = null;
  foe.points -= dealt;
  if (a.steal) me.points += dealt;
  a.dealt += dealt;
  a.hits += hits;
  a.dice -= hits;
  if (a.dice === 0) a.dice = DICE;
  s.ev.push({ k: 'strike', by: me.id, who: foe.id, face: a.face, hits, dealt, ...(a.steal && dealt && { steal: true }) });
  if (!foe.points) {
    knockOut(s, foe, me.id);
    gain(s, me, 'out');
  }
  earn(s, me, hits + (foe.points ? 0 : 3), rng);
  if (!hits || !foe.points) nextTurn(s);
}

/** A storm: the hits of the last throw reach every rival who can be touched. */
function landAll(s: TState, hits: number, rng: Rng) {
  const me = s.players[s.turn]!;
  const a = s.attack!;
  const foes = targets(s).map((id) => s.players.find((p) => p.id === id)!);
  a.hits += hits;
  a.dice -= hits;
  if (a.dice === 0) a.dice = DICE;
  let out = 0;
  for (const foe of hits ? foes : foes.slice(0, 1)) {
    const dealt = Math.min(foe.points, hits * bite(s));
    foe.points -= dealt;
    a.dealt += dealt;
    s.ev.push({ k: 'strike', by: me.id, who: foe.id, face: a.face, hits, dealt, all: true });
  }
  for (const foe of foes)
    if (!foe.points) {
      out++;
      knockOut(s, foe, me.id);
      gain(s, me, 'out');
    }
  earn(s, me, hits + 3 * out, rng);
  if (!hits || !targets(s).length) nextTurn(s);
}

/** A mirror: `p` sends the hits back to the other one, who may send them back again, for as long as somebody holds a mirror. */
function reflect(s: TState, p: TPlayer, hits: number, rng: Rng) {
  const me = s.players[s.turn]!;
  const foe = s.players.find((x) => x.id === s.attack!.who)!;
  const other = p === me ? foe : me;
  const nth = s.ask?.what === 'back' ? s.ask.nth! + 1 : 1;
  add(p, 'mirror', -1);
  if (nth === 1) s.ev.push({ k: 'strike', by: me.id, who: foe.id, face: s.attack!.face, hits, dealt: 0 });
  const open = count(other, 'mirror') > 0;
  s.ev.push({ k: 'mirror', who: p.id, by: other.id, dealt: Math.min(other.points, hits * bite(s)), nth, ...(open && { open }) });
  if (!open) return sentBack(s, other, p, hits, rng);
  s.phase = 'block';
  s.ask = { who: other.id, what: 'back', hits, nth };
}

/** Hits sent back reach `p`, and the attack is over. */
function sentBack(s: TState, p: TPlayer, by: TPlayer, hits: number, rng: Rng) {
  p.points -= Math.min(p.points, hits * bite(s));
  if (!p.points) {
    knockOut(s, p, by.id);
    gain(s, by, 'out');
    earn(s, by, 3, rng);
  }
  nextTurn(s);
}

/** All six dice are kept: with golden dice, four or five of a kind first ask what the player wants. */
function settle(s: TState, rng: Rng) {
  const me = s.players[s.turn]!;
  s.shown = { by: me.id, dice: s.kept.slice(), kind: 'sum', face: 0 };
  const { n, face } = alike(s.kept);
  if (golden(me) && (n === 4 || n === 5)) {
    s.phase = 'prize';
    s.roll = [];
    s.prize = { n, face };
    s.ev.push({ k: 'set', who: me.id, n, face });
    return;
  }
  const combo = comboOf(s.kept);
  if (combo === 'six' && golden(me)) {
    gain(s, me, 'jackpot');
    me.safe = true;
    s.ev.push({ k: 'safe', who: me.id });
  } else if (combo) gain(s, me, combo);
  if (combo) earn(s, me, 2, rng);
  play(s, rng, !!combo);
}

/** The total: lose points (unless the dice have already paid), stay safe, or attack. */
function play(s: TState, rng: Rng, paid: boolean) {
  const me = s.players[s.turn]!;
  const total = sum(s.kept);
  s.prize = null;
  if (total > GOAL) {
    const face = total - GOAL;
    s.phase = 'attack';
    s.roll = [];
    s.attack = { face, who: null, dice: DICE, dealt: 0, hits: 0 };
    s.ev.push({ k: 'charge', by: me.id, total, face });
    if (!targets(s).length) {
      // the only rival left cannot be touched
      s.ev.push({ k: 'bounce', by: me.id, who: alive(s).find((p) => p !== me)!.id });
      earn(s, me, 1, rng);
      if (golden(me)) trio(s, me, rng);
      return nextTurn(s);
    }
    autoAim(s);
    // golden dice: one more, when luck wants it
    const lucky = golden(me) && rng() < LUCK;
    const guard = lucky && alive(s).filter(golden).length > 1 && rng() < 0.5;
    if (guard) {
      add(me, 'block', 1);
      s.ev.push({ k: 'guard', who: me.id });
    }
    const gold = golden(me);
    earn(s, me, 1, rng);
    if (gold) trio(s, me, rng);
    if (lucky && !guard) askDie(s, s.turn);
    return;
  }
  if (paid) return nextTurn(s);
  if (total === GOAL) {
    s.ev.push({ k: 'even', by: me.id });
    gain(s, me, 'even');
    if (golden(me)) trio(s, me, rng);
    earn(s, me, 1, rng);
  } else if (count(me, 'ice')) {
    // the dice stay on the table until the player has answered
    s.phase = 'block';
    s.roll = [];
    s.ask = { who: me.id, what: 'loss', hits: GOAL - total };
    return;
  } else return under(s, rng, false);
  nextTurn(s);
}

/** Under 30: the difference is lost, unless ice is used. */
function under(s: TState, rng: Rng, saved: boolean) {
  const me = s.players[s.turn]!;
  const total = sum(s.kept);
  const lost = saved ? 0 : Math.min(me.points, GOAL - total);
  if (saved) add(me, 'ice', -1);
  me.points -= lost;
  s.ev.push({ k: 'under', by: me.id, total, lost, ...(saved && { saved }) });
  if (!me.points) knockOut(s, me, null);
  if (golden(me)) trio(s, me, rng);
  nextTurn(s);
}

/** The holder of a block, a mirror or ice uses it, or keeps it for later. */
function answer(state: TState, playerId: string, action: TAction, rng: Rng): ReturnType<GameModule<TState, TAction, TView>['apply']> {
  if (state.ask!.who !== playerId) return { ok: false, error: 'err.notYourTurn' };
  if (action?.t !== 'block' || (typeof action.use !== 'boolean' && action.use !== 'mirror')) return { ok: false, error: 'err.badMove' };
  const s = clone(state);
  s.seq++;
  const { what, hits } = s.ask!;
  const i = s.players.findIndex((p) => p.id === playerId);
  const p = s.players[i]!;
  const by = s.players[s.turn]!.id;
  const gift = action.use === 'mirror' ? 'mirror' : what === 'loss' ? 'ice' : 'block';
  if (action.use && (!count(p, gift) || (gift === 'mirror' && what !== 'hit' && what !== 'back') || (gift === 'block' && what === 'back'))) return { ok: false, error: 'err.badMove' };
  if (what === 'loss') {
    under(s, rng, !!action.use);
    return { ok: true, state: s };
  }
  if (what === 'back' && !action.use) {
    const from = s.players.find((x) => x.id === (p.id === by ? s.attack!.who : by))!;
    s.ev.push({ k: 'hurt', who: p.id, dealt: Math.min(p.points, hits * bite(s)) });
    sentBack(s, p, from, hits, rng);
    return { ok: true, state: s };
  }
  if (gift === 'mirror') {
    reflect(s, p, hits, rng);
    return { ok: true, state: s };
  }
  if (!action.use) {
    if (what === 'die') askDie(s, i);
    else land(s, hits, rng);
    return { ok: true, state: s };
  }
  add(p, 'block', -1);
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

    if (s.phase === 'prize') {
      if (action?.t !== 'prize' || !prizes(s).includes(action.pick)) return { ok: false, error: 'err.badMove' };
      const four = s.prize!.n === 4;
      if (four && action.pick === 'points') {
        // the points instead of the total: nothing lost, no attack
        gain(s, me, 'four');
        nextTurn(s);
      } else {
        if (action.pick !== 'go') give(s, me, action.pick, GAIN.five);
        play(s, rng, !four);
      }
      return { ok: true, state: s };
    }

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

    // a gift: a rival will miss a turn, then the player plays as usual
    if (action?.t === 'skip' && s.phase === 'start' && count(me, 'skip')) {
      const foe = skippable(s).find((p) => p.id === action.who);
      if (!foe) return { ok: false, error: 'err.badMove' };
      add(me, 'skip', -1);
      foe.miss = true;
      s.ev.push({ k: 'skip', by: me.id, who: foe.id });
      return { ok: true, state: s };
    }

    // a gift: all the dice on the table fly again
    if (action?.t === 'reroll' && s.phase === 'pick' && count(me, 'reroll')) {
      add(me, 'reroll', -1);
      s.roll = throwDice(s.roll.length, rng);
      s.rollId++;
      s.ev.push({ k: 'roll', by: me.id }, { k: 'reroll', by: me.id });
      return { ok: true, state: s };
    }

    // gifts for this attack, before its first throw
    if (action?.t === 'use' && boosts(s).includes(action.what)) {
      const a = s.attack!;
      add(me, action.what, -1);
      if (action.what === 'storm') (a.all = true), (a.who = null);
      else a[action.what] = true;
      s.ev.push({ k: 'use', by: me.id, what: action.what });
      return { ok: true, state: s };
    }

    if (action?.t === 'strike' && s.phase === 'attack') {
      const a = s.attack!;
      if (a.all) {
        const dice = throwDice(a.dice, rng);
        s.rollId++;
        s.shown = { by: me.id, dice, kind: 'strike', face: a.face };
        landAll(s, dice.filter((d) => d === a.face).length, rng);
        return { ok: true, state: s };
      }
      const who = a.who ?? action.who;
      if (!who) return { ok: false, error: 'trento.err.aim' };
      if (!targets(s).includes(who)) return { ok: false, error: 'err.badMove' };
      a.who = who;
      const foe = s.players.find((p) => p.id === who)!;
      const dice = throwDice(a.dice, rng);
      const hits = dice.filter((d) => d === a.face).length;
      s.rollId++;
      s.shown = { by: me.id, dice, kind: 'strike', face: a.face };
      // a block or a mirror in hand: its holder sees the hits coming and decides
      if (hits && (count(foe, 'block') || count(foe, 'mirror'))) {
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
    p.block = 0;
    if (lastOne(s)) return s;
    if (i === s.turn) nextTurn(s);
    else if (s.ask?.who === playerId && s.ask.what === 'die') askDie(s, i);
    // hits on their way back have nobody left to go to
    else if (s.ask?.what === 'back' && s.attack!.who === playerId) nextTurn(s);
    else if (s.attack && (s.attack.all || s.attack.who === playerId)) {
      // the target walked away: the attack goes on against somebody else
      s.ask = null;
      s.phase = 'attack';
      s.attack.who = null;
      if (!s.attack.all) autoAim(s);
      if (!targets(s).length) nextTurn(s);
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

/** Golden dice: which numbers are kept matters, not only their total. A hand is a number in base 7, one digit for each face. */
const CODE = [0, 1, 7, 49, 343, 2401, 16807];
const codeOf = (d: number[]) => d.reduce((a, x) => a + CODE[x]!, 0);
/** For n dice: every different throw, and every way to keep some of it. */
const KEEPS: { p: number; subs: number[] }[][] = THROWS.map((list) =>
  list.map(({ p, tops }) => {
    const dice = tops.slice(1).map((x, i) => x - tops[i]!);
    const subs = new Set<number>();
    for (let m = 1; m < 1 << dice.length; m++) subs.add(codeOf(dice.filter((_, i) => m & (1 << i))));
    return { p, subs: [...subs] };
  }),
);
const HANDS: number[][][] = [[[]]];
for (let n = 1; n <= DICE; n++) HANDS[n] = HANDS[n - 1]!.flatMap((h) => [1, 2, 3, 4, 5, 6].filter((f) => f >= (h.at(-1) ?? 1)).map((f) => [...h, f]));
const goldPlans = new Map<string, Float64Array>();
/** What every hand kept so far is worth with golden dice, playing perfectly from there. */
function goldPlan(points: number, weight: number, ice: boolean): Float64Array {
  const pts = Math.min(points, GOAL);
  const key = [pts, weight, ice].join();
  const old = goldPlans.get(key);
  if (old) return old;
  const plain = planFor(pts, weight, ice)[0]!;
  const v = new Float64Array(7 ** 6);
  for (const h of HANDS[DICE]!) {
    const t = sum(h);
    const { n, sets } = alike(h);
    const war = Math.max(0, plain[t]!);
    v[codeOf(h)] =
      n === 6 ? GAIN.jackpot + 6 + war : n === 5 ? GAIN.five + war : n === 4 ? Math.max(GAIN.four, plain[t]!) : comboOf(h) ? GAIN.straight : plain[t]! + (n === 3 ? 4 * sets : 0);
  }
  for (let k = DICE - 1; k >= 0; k--)
    for (const h of HANDS[k]!) {
      const c = codeOf(h);
      let x = 0;
      for (const { p, subs } of KEEPS[DICE - k]!) {
        let best = -Infinity;
        for (const u of subs) if (v[c + u]! > best) best = v[c + u]!;
        x += p * best;
      }
      v[c] = x;
    }
  if (goldPlans.size > 60) goldPlans.clear();
  goldPlans.set(key, v);
  return v;
}

/** Four of a kind: the points, unless the attack is worth more. Five: whatever is missing most. */
function choosePrize(s: TState, level: number, weight: number, rng: Rng): TAction {
  const list = prizes(s);
  if (level === 1) return { t: 'prize', pick: list[Math.floor(rng() * list.length)]! };
  const me = s.players[s.turn]!;
  const over = sum(s.kept) - GOAL;
  if (s.prize!.n === 4) return { t: 'prize', pick: over * HITS * weight > GAIN.four ? 'go' : 'points' };
  // a big attack is about to start: make it bigger
  const wish: Gift[] = over >= 4 ? (['storm', 'steal', 'double'] as const).filter((g) => !count(me, g)) : me.points >= GOAL ? [count(me, 'mirror') ? 'block' : 'mirror'] : [];
  return { t: 'prize', pick: wish.find((g) => list.includes(g)) ?? 'points' };
}

/** Easy defends on a whim, Medium keeps its gifts for a real blow, Hard for a deadly one or a big one. With several in hand, neither saves them so long. */
function wantsBlock(s: TState, level: number, rng: Rng): boolean | 'mirror' {
  const me = s.players.find((p) => p.id === s.ask!.who)!;
  const { what, hits } = s.ask!;
  const has = count(me, 'block') + count(me, 'mirror');
  const mirror = count(me, 'mirror') > 0;
  if (level === 1) return rng() < 0.5 && (what !== 'die' && what !== 'loss' && mirror ? 'mirror' : true);
  if (what === 'loss') return hits >= me.points || hits >= (level === 3 ? 4 : 2) / count(me, 'ice');
  const a = s.attack!;
  // an extra die only matters to its target
  if (what === 'die') return a.who === me.id && a.face >= 5 && level === 3 && me.points <= bite(s);
  const blow = hits * bite(s);
  return (blow >= me.points || blow >= (level === 3 ? 6 : 4) / (has > 2 ? 2 : 1)) && (mirror ? 'mirror' : true);
}

/** Gifts for the attack that begins: any of them for Easy, one after the other; the others keep them for numbers that hurt, unless the hand is full of them. */
function wantsBoost(s: TState, level: number, rng: Rng): Boost | undefined {
  const list = boosts(s);
  if (level === 1) return rng() < 0.4 ? list[Math.floor(rng() * list.length)] : undefined;
  const me = s.players[s.turn]!;
  const worth = (g: Boost) => s.attack!.face * power(s) >= (level === 3 ? 4 : 3) - (count(me, g) > 1 ? 2 : 0);
  return (['storm', 'steal', 'double'] as const).find((g) => list.includes(g) && worth(g));
}

/** Easy settles too fast for middling dice, Medium keeps every 5 and 6, Hard knows the exact odds and whom to hit. */
export function trentoBot(s: TState, playerId: string, rng: Rng): TAction | null {
  const me = s.players[s.turn];
  const level = s.level ?? 2;
  if (s.phase === 'block' && !s.winner) return s.ask!.who === playerId ? { t: 'block', use: wantsBlock(s, level, rng) } : null;
  if (!me || me.id !== playerId || s.winner) return null;
  if (s.phase === 'attack') {
    const boost = wantsBoost(s, level, rng);
    if (boost) return { t: 'use', what: boost };
    const list = targets(s).map((id) => s.players.find((p) => p.id === id)!);
    if (s.attack!.who || s.attack!.all) return { t: 'strike' };
    if (level === 1) return { t: 'strike', who: list[Math.floor(rng() * list.length)]!.id };
    // better not to hit a mirror
    const plain = list.filter((p) => !count(p, 'mirror'));
    if (plain.length) list.splice(0, list.length, ...plain);
    const low = list.reduce((a, b) => (b.points < a.points ? b : a));
    const high = list.reduce((a, b) => (b.points > a.points ? b : a));
    // Hard finishes off whoever is within reach, otherwise wears down the strongest
    return { t: 'strike', who: (level === 3 && low.points <= 2 * bite(s) ? low : high).id };
  }
  const weight = ((count(me, 'double') ? 2 : 1) * power(s)) / Math.sqrt(alive(s).length - 1);
  if (s.phase === 'prize') return choosePrize(s, level, weight, rng);
  if (s.phase === 'start') {
    const list = count(me, 'skip') && (level > 1 || rng() < 0.5) ? skippable(s) : [];
    if (!list.length) return { t: 'roll' };
    // the strongest rival, or anybody for Easy
    const who = level === 1 ? list[Math.floor(rng() * list.length)]! : list.reduce((a, b) => (b.points > a.points ? b : a));
    return { t: 'skip', who: who.id };
  }
  const order = s.roll.map((_, i) => i).sort((a, b) => s.roll[b]! - s.roll[a]!);
  const over = (min: number) => Math.max(1, s.roll.filter((d) => d >= min).length);
  // a second throw: on a whim for Easy, when nothing good shows for Medium, when the odds say so for Hard
  const ice = count(me, 'ice') > 0;
  if (count(me, 'reroll') && s.roll.length > 1) {
    const poor = s.roll.every((d) => d < 5);
    if (level === 1 ? poor && rng() < 0.4 : level === 2 ? poor : rerollGain(s.roll, s.kept, me.points, weight, ice) > 2.5) return { t: 'reroll' };
  }
  if (golden(me) && level === 3) {
    const v = goldPlan(me.points, weight, ice);
    const base = codeOf(s.kept);
    let keep: number[] = [];
    let best = -Infinity;
    for (let m = 1; m < 1 << s.roll.length; m++) {
      const pick = order.filter((_, i) => m & (1 << i));
      const x = v[base + codeOf(pick.map((i) => s.roll[i]!))]!;
      if (x > best + 1e-9) (best = x), (keep = pick);
    }
    return { t: 'roll', keep };
  }
  if (golden(me) && level === 2) {
    // three alike on the table, or four with those already kept: worth taking
    const all = alike([...s.kept, ...s.roll]);
    const pick = order.filter((i) => s.roll[i] === all.face);
    if (pick.length && all.n >= 4) return { t: 'roll', keep: pick };
  }
  const n = level === 1 ? over(rng() < 0.4 ? 4 : 5) : level === 2 ? over(5) : bestKeep(s.roll, s.kept, me.points, weight, ice);
  return { t: 'roll', keep: order.slice(0, n) };
}
