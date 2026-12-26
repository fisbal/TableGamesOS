/**
 * PETITS CHEVAUX: the traditional French horse race, a cousin of the Indian Pachisi.
 * A 6 lets a horse out of its stable and gives another throw. Each horse goes once around the track,
 * stops at the foot of its own staircase, then climbs the six steps. Landing exactly on a rival sends
 * that horse back to its stable; nobody may jump over a horse. First to bring every horse home wins.
 *
 * The board has four arms for 2 to 4 players (56 squares, as on the classic board), then one arm per player.
 * Where a horse is = one number, `at`: -1 in the stable, 0 on its start square, `lap - 1` at the foot of
 * its staircase, then one more per step; the sixth step is home.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { botLevel, robotLevel } from '../../shared/level';

export const STEPS = 6;
export const STABLE = -1;

/** Squares along each side of an arm: shorter arms when there are more of them, so that a lap stays about as long. */
export const sideOf = (arms: number) => (arms <= 4 ? 6 : arms === 5 ? 5 : arms <= 7 ? 4 : arms === 8 ? 3 : 2);
/** Squares from one start to the next: two sides, the end of the arm and the inner corner. */
export const perArm = (arms: number) => sideOf(arms) * 2 + 2;
export const lapOf = (arms: number) => arms * perArm(arms);

/** What the table shows after a throw (Board.tsx): the robots wait for it, in ms. */
export const ROLL_MS = 750;
export const HOP_MS = 170;
export const EXIT_MS = 600;
export const HIT_MS = 1000;
export const HOME_MS = 1500;

export interface Rules {
  horses: number;
  /** quick: one horse starts on the track, a 5 also opens the stable, and the staircase is climbed by simple counting */
  pace: 'classic' | 'quick';
}
export interface CPlayer {
  id: string;
  arm: number;
  horses: number[];
  /** left the table for good */
  left?: boolean;
}
export interface Move {
  horse: number;
  from: number;
  to: number;
}
export type Ev =
  | { k: 'roll'; by: string; die: number }
  | { k: 'move'; by: string; horse: number; from: number; to: number }
  | { k: 'hit'; by: string; who: string; horse: number; from: number }
  | { k: 'home'; by: string; horse: number; n: number }
  /** nothing could move */
  | { k: 'stuck'; by: string }
  | { k: 'again'; by: string };

export interface CState {
  level?: number;
  rules: Rules;
  arms: number;
  lap: number;
  players: CPlayer[];
  turn: number;
  /** 'move' = the die is thrown and its owner chooses a horse */
  phase: 'roll' | 'move';
  die: number;
  winner: string | null;
  seq: number;
  ev: Ev[];
}
export type CAction = { t: 'roll' } | { t: 'move'; horse: number };
export type CView = CState & {
  turnId: string;
  moves: Move[];
  /** the winners' show waits until the last horse is home (ms) */
  endWait?: number;
  standings: { id: string; score: number; sort: number }[] | null;
};

export const homeAt = (s: Pick<CState, 'lap'>) => s.lap - 1 + STEPS;
/** The square of the common track a horse stands on, or -1 (stable, staircase). Square 0 = the start of arm 0. */
export const cellOf = (s: Pick<CState, 'arms' | 'lap'>, arm: number, at: number) => (at < 0 || at >= s.lap ? -1 : (arm * perArm(s.arms) + at) % s.lap);
export const homeCount = (s: Pick<CState, 'lap'>, p: CPlayer) => p.horses.filter((h) => h === homeAt(s)).length;
/**
 * Big tables (5 players and more) have shelters, marked with a horseshoe: the start squares, the feet of the
 * stairs and the inner corners. A horse there cannot be taken (except on a start square, by a horse coming out of
 * that stable), and does not stand in anybody's way. Without
 * them horses are sent back faster than they get home, and a game with ten players would last hours.
 */
export const hasShelters = (arms: number) => arms > 4;
export const isShelter = (arms: number, cell: number) => {
  const k = cell % perArm(arms);
  return hasShelters(arms) && (k === 0 || k === perArm(arms) - 1 || k === perArm(arms) / 2 - 1);
};
/** Fewer horses each when the table is full, for the same reason. */
export const maxHorses = (players: number) => (players <= 4 ? 4 : players <= 6 ? 3 : 2);
const opens = (r: Rules, die: number) => die === 6 || (r.pace === 'quick' && die === 5);

/** Horses on the common track, by square. */
function crowd(s: CState) {
  const m = new Map<number, { p: number; h: number }>();
  s.players.forEach((q, p) => q.horses.forEach((at, h) => at >= 0 && at < s.lap && m.set(cellOf(s, q.arm, at), { p, h })));
  return m;
}

/** Where a throw may take a horse, or null when it may not move. */
function target(s: CState, i: number, h: number, die: number, on = crowd(s)): number | null {
  const p = s.players[i]!;
  const at = p.horses[h]!;
  const foot = s.lap - 1, home = homeAt(s);
  const mine = (x: number) => x !== home && p.horses.includes(x);
  if (at === home) return null;
  if (at === STABLE) return opens(s.rules, die) && !mine(0) ? 0 : null;
  let to = at + die;
  if (s.rules.pace === 'classic') {
    // each step asks for its own number, starting from the foot of the stairs
    if (at >= foot) {
      if (die !== at - foot + 1) return null;
      to = at + 1;
    } else if (to > foot) return null;
  }
  if (to > home || mine(to)) return null;
  const cell = (x: number) => cellOf(s, p.arm, x);
  if (to < s.lap && on.has(cell(to)) && isShelter(s.arms, cell(to))) return null;
  for (let x = at + 1; x < to; x++) if (x < s.lap ? on.has(cell(x)) && !isShelter(s.arms, cell(x)) : mine(x)) return null;
  return to;
}

/** Every different move for a throw (horses waiting in the stable are all the same). */
export function movesFor(s: CState, i: number, die: number): Move[] {
  const on = crowd(s);
  const out: Move[] = [];
  s.players[i]!.horses.forEach((from, horse) => {
    if (from === STABLE && out.some((m) => m.from === STABLE)) return;
    const to = target(s, i, horse, die, on);
    if (to !== null) out.push({ horse, from, to });
  });
  return out;
}

const clone = (s: CState): CState => ({ ...s, players: s.players.map((p) => ({ ...p, horses: p.horses.slice() })), ev: [] });
const racing = (s: CState) => s.players.filter((p) => !p.left);

function pass(s: CState) {
  s.phase = 'roll';
  do s.turn = (s.turn + 1) % s.players.length;
  while (s.players[s.turn]!.left);
}

function play(s: CState, m: Move) {
  const me = s.players[s.turn]!;
  const rival = m.to < s.lap ? crowd(s).get(cellOf(s, me.arm, m.to)) : undefined;
  me.horses[m.horse] = m.to;
  s.ev.push({ k: 'move', by: me.id, ...m });
  if (rival) {
    const foe = s.players[rival.p]!;
    s.ev.push({ k: 'hit', by: me.id, who: foe.id, horse: rival.h, from: foe.horses[rival.h]! });
    foe.horses[rival.h] = STABLE;
  }
  if (m.to === homeAt(s)) {
    const n = homeCount(s, me);
    s.ev.push({ k: 'home', by: me.id, horse: m.horse, n });
    if (n === s.rules.horses) {
      s.winner = me.id;
      s.phase = 'roll';
      return;
    }
  }
  after(s);
}

/** A 6 plays again, whether a horse could move or not. */
function after(s: CState) {
  if (s.die !== 6) return pass(s);
  s.phase = 'roll';
  s.ev.push({ k: 'again', by: s.players[s.turn]!.id });
}

/** How long the table needs to show the last move. */
export function showMs(s: Pick<CState, 'ev'>): number {
  return s.ev.reduce((ms, e) => ms + (e.k === 'roll' ? ROLL_MS : e.k === 'move' ? (e.from < 0 ? EXIT_MS : (e.to - e.from) * HOP_MS + 120) : e.k === 'hit' ? HIT_MS : e.k === 'home' ? HOME_MS : e.k === 'stuck' ? 250 : 0), 0);
}

export const chevaux: GameModule<CState, CAction, CView> = {
  id: 'chevaux',
  minPlayers: 2,
  maxPlayers: 10,
  botMs: (s) => showMs(s) + (s.phase === 'move' ? 650 : 350),
  options: [
    robotLevel,
    { key: 'horses', label: 'opt.horses', default: 2, choices: [1, 2, 3, 4].map((n) => ({ value: n, label: 'opt.horses.' + n })) },
    {
      key: 'pace',
      label: 'opt.pace',
      default: 'classic',
      choices: [
        { value: 'classic', label: 'opt.pace.classic' },
        { value: 'quick', label: 'opt.pace.quick' },
      ],
    },
  ],

  setup(players: PlayerRef[], o, rng) {
    const n = Number(o.horses);
    const rules: Rules = { horses: Math.min(n >= 1 && n <= 4 ? Math.floor(n) : 2, maxHorses(players.length)), pace: o.pace === 'quick' ? 'quick' : 'classic' };
    const arms = Math.max(4, players.length);
    return {
      level: botLevel(o),
      rules,
      arms,
      lap: lapOf(arms),
      // two players sit face to face
      players: players.map((p, i) => ({ id: p.id, arm: players.length === 2 ? i * 2 : i, horses: Array.from({ length: rules.horses }, (_, h) => (rules.pace === 'quick' && !h ? 0 : STABLE)) })),
      turn: Math.floor(rng() * players.length),
      phase: 'roll',
      die: 0,
      winner: null,
      seq: 1,
      ev: [],
    };
  },

  apply(state, playerId, action, rng) {
    if (state.winner) return { ok: false, error: 'err.gameOver' };
    if (state.players[state.turn]?.id !== playerId) return { ok: false, error: 'err.notYourTurn' };
    const s = clone(state);
    s.seq++;
    if (action?.t === 'roll' && s.phase === 'roll') {
      s.die = 1 + Math.floor(rng() * 6);
      s.ev.push({ k: 'roll', by: playerId, die: s.die });
      const moves = movesFor(s, s.turn, s.die);
      if (!moves.length) {
        s.ev.push({ k: 'stuck', by: playerId });
        after(s);
      } else if (moves.length === 1) play(s, moves[0]!);
      else s.phase = 'move';
      return { ok: true, state: s };
    }
    if (action?.t === 'move' && s.phase === 'move') {
      const want = s.players[s.turn]!.horses[action.horse];
      const m = movesFor(s, s.turn, s.die).find((x) => x.horse === action.horse || (want === STABLE && x.from === STABLE));
      if (!m) return { ok: false, error: 'err.badMove' };
      play(s, m);
      return { ok: true, state: s };
    }
    return { ok: false, error: 'err.badMove' };
  },

  // open information: everything is on the board
  view(s) {
    const far = (p: CPlayer) => p.horses.reduce((a, h) => a + h + 1, 0);
    return {
      ...s,
      turnId: s.players[s.turn]!.id,
      moves: s.phase === 'move' && !s.winner ? movesFor(s, s.turn, s.die) : [],
      endWait: s.winner ? showMs(s) + 700 : undefined,
      standings: s.winner
        ? s.players
            .filter((p) => !p.left)
            .map((p) => ({ id: p.id, score: homeCount(s, p), sort: far(p) }))
            .sort((a, b) => Number(b.id === s.winner) - Number(a.id === s.winner) || b.sort - a.sort)
        : null,
    };
  },
  activePlayers: (s) => (s.winner ? [] : [s.players[s.turn]!.id]),
  result: (s) => (s.winner ? { winners: [s.winner] } : null),
  bot(s, id, rng) {
    if (s.winner || s.players[s.turn]!.id !== id) return null;
    return s.phase === 'roll' ? { t: 'roll' } : { t: 'move', horse: choose(s, rng).horse };
  },

  onPlayerLeave(state, playerId) {
    const i = state.players.findIndex((p) => p.id === playerId);
    if (i < 0 || state.winner || state.players[i]!.left) return state;
    const s = clone(state);
    s.seq++;
    const p = s.players[i]!;
    p.left = true;
    p.horses.fill(STABLE);
    const rest = racing(s);
    if (rest.length === 1) {
      s.winner = rest[0]!.id;
      s.phase = 'roll';
    } else if (s.turn === i) pass(s);
    return s;
  },
};

/* ---------------------------------------------------------------- robots */

/** Chance that a rival lands on this square before we play again (each throw that would do it counts 1 in 6). */
function danger(s: CState, i: number, at: number): number {
  if (at < 0 || at >= s.lap) return 0;
  const cell = cellOf(s, s.players[i]!.arm, at);
  let safe = 1;
  s.players.forEach((q, k) => {
    if (k === i || q.left) return;
    let n = 0;
    for (let d = 1; d <= 6; d++) if (movesFor(s, k, d).some((m) => cellOf(s, q.arm, m.to) === cell)) n++;
    safe *= 1 - n / 6;
  });
  return 1 - safe;
}

/**
 * Easy moves any horse. Hard has good habits: catch, then leave the stable, then climb, then push the leading horse,
 * but keeps away from squares where it could easily be caught. Medium has the same habits and forgets them now and then.
 * (Simulated games showed that finer sums do not win more often: the die decides the rest.)
 */
function choose(s: CState, rng: Rng): Move {
  const list = movesFor(s, s.turn, s.die);
  const level = s.level ?? 2;
  if (level === 1 || (level === 2 && rng() < 0.4)) return list[Math.floor(rng() * list.length)]!;
  const me = s.players[s.turn]!;
  const on = crowd(s);
  const score = (m: Move) => {
    let v = (m.to < s.lap && on.has(cellOf(s, me.arm, m.to)) ? 1000 : 0) + (m.from < 0 ? 800 : 0) + (m.to >= s.lap ? 500 : 0) + m.to;
    if (level === 3) {
      const n = clone(s);
      play(n, m);
      for (const at of n.players[s.turn]!.horses) v -= danger(n, s.turn, at) * (at + 15) * 2;
    }
    return v;
  };
  return list.reduce((a, b) => (score(b) > score(a) ? b : a));
}
