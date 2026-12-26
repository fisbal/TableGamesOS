/**
 * Gribouille: one player draws a word, the others guess it, against the clock.
 * The words are the same for everybody, in both languages: each player reads and answers in their own.
 * The countdown of a drawing has four stages; more letters are shown at each one and a good answer is worth less.
 */
import type { ActionResult, Beat, GameModule, PlayerRef, Rng } from '../../shared/types';
import { botLevel, robotLevel } from '../../shared/level';
import { seeded, shuffle } from '../../shared/rng';
import { INK_MAX, OPS_MAX, goodOp, itemsOf, parts, weight, type Op } from './ink';
import { loadRobots, pack, recognise, robotsReady, sketch, sketchCount } from './robots';
import { WORDS } from './words';

export const PICK_MS = 20_000;
export const SHOW_MS = 9_000;
/** An artist who has drawn nothing after this long loses the turn. */
export const IDLE_MS = 28_000;
/** Share of the drawing time of each stage, what a good answer is worth in it, and the share of letters shown. */
export const STAGES = [0.4, 0.25, 0.2, 0.15] as const;
export const WORTH = [10, 8, 6, 4] as const;
const SHOWN = [0, 0.15, 0.3, 0.45] as const;
export const FIRST = 2;
/** The artist: up to this many points, by the share of players who found it, and a bonus for a harder word. */
export const ARTIST = 10;
export const BONUS = 2;

export type Lang = 'en' | 'fr';
export type Why = 'all' | 'time' | 'idle' | 'left';
/** One line of the answers: a wrong word (typed, or the number of a word for robots), a near miss, or a good answer. */
export interface Entry {
  n: number;
  by: string;
  k: 'no' | 'near' | 'ok';
  text?: string;
  w?: number;
  pts?: number;
}
export interface Past {
  turn: number;
  by: string;
  word: number;
  found: number;
  ops: Op[];
}
interface P {
  id: string;
  score: number;
}
export interface GState {
  players: P[];
  level: number;
  secs: number;
  /** whose turn it is to draw after this one */
  queue: string[];
  turn: number;
  phase: 'pick' | 'draw' | 'show' | 'over';
  artist: string;
  choices: number[];
  word: number;
  stage: number;
  /** order in which the letters are shown, for each language */
  order: Record<Lang, number[]>;
  ops: Op[];
  feed: Entry[];
  found: string[];
  gains: Record<string, number>;
  why: Why | null;
  past: Past[];
  used: number[];
  /** robots: how many times each has looked at this drawing, and how far the robot artist has got */
  looks: Record<string, number>;
  sketch: { n: number; t: number } | null;
}
export interface GView {
  players: P[];
  turn: number;
  turns: number;
  phase: GState['phase'];
  artist: string;
  /** the artist only: words to choose from */
  choices: number[] | null;
  /** for those who may know it */
  word: number | null;
  /** hidden letters are "_" */
  mask: Record<Lang, string> | null;
  stage: number;
  secs: number;
  /** how many orders the drawing has, to notice missing ones */
  ink: number;
  feed: Entry[];
  found: string[];
  gains: Record<string, number>;
  why: Why | null;
  past: Omit<Past, 'ops'>[];
}
export type GAction = { t: 'pick'; word: number } | { t: 'ink'; turn: number; at: number; ops: Op[] } | { t: 'guess'; text: string };
/** What is passed along while someone draws. */
export interface Ink {
  turn: number;
  at: number;
  ops: Op[];
}

const FEED = 24;
const no = (error: string): ActionResult<GState> => ({ ok: false, error });
const ok = (state: GState): ActionResult<GState> => ({ ok: true, state });

/* ------------------------------------------------------------- words */

const ARTICLES = /^(?:(?:the|an?|la|les?|une?|des|du)\s+|l\s*['’]\s*)/;
/** Accents, capitals, spaces, hyphens, a leading article and a final plural do not count. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(ARTICLES, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/(?<=..)[sx]$/, '');
}
const FORMS = WORDS.map((w) => [...new Set([...w.en, ...w.fr].map(plain))]);

/** One or two wrong, missing, extra or swapped letters. */
function near(a: string, b: string): boolean {
  if (b.length < 4 || Math.abs(a.length - b.length) > 2) return false;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]! <= (b.length >= 8 ? 2 : 1);
}
export function judge(text: string, word: number): 'ok' | 'near' | 'no' {
  const g = plain(text);
  if (!g) return 'no';
  const forms = FORMS[word]!;
  return forms.includes(g) ? 'ok' : forms.some((f) => near(g, f)) ? 'near' : 'no';
}

const isLetter = (c: string) => /[\p{L}\p{N}]/u.test(c);
const lettersOf = (s: string) => [...s].flatMap((c, i) => (isLetter(c) ? [i] : []));
export function maskOf(shown: string, order: number[], stage: number): string {
  const n = order.length;
  const open = new Set(order.slice(0, Math.min(n >> 1, Math.ceil(n * SHOWN[stage]!))));
  return [...shown].map((c, i) => (isLetter(c) && !open.has(i) ? '_' : c)).join('');
}
const maskFor = (s: GState, l: Lang, stage = s.stage) => maskOf(WORDS[s.word]![l][0]!, s.order[l], stage);

/* ------------------------------------------------------------- the game */

/** Three words nobody has drawn yet, from easy to hard, one of them at least known to the robots. */
function deal(used: number[], rng: Rng): number[] {
  const gone = new Set(used);
  const pick = (tier: number, known: boolean) => {
    const of = (fresh: boolean) => WORDS.flatMap((w, i) => (w.tier === tier && (!known || w.qd) && (!fresh || !gone.has(i)) ? [i] : []));
    const list = of(true).length ? of(true) : of(false);
    return list[Math.floor(rng() * list.length)]!;
  };
  const out = [pick(1, false), pick(2, false), pick(3, false)];
  if (!out.some((w) => WORDS[w]!.qd)) out[0] = pick(1, true);
  return out;
}

function nextTurn(s: GState, rng: Rng): GState {
  const [artist, ...queue] = s.queue;
  if (!artist || s.players.length < 2) return { ...s, phase: 'over', queue: [] };
  const choices = deal(s.used, rng);
  return { ...s, queue, artist, turn: s.turn + 1, phase: 'pick', choices, word: -1, stage: 0, ops: [], feed: [], found: [], gains: {}, why: null, used: [...s.used, ...choices], looks: {}, sketch: null };
}

function startDrawing(s: GState, word: number, rng: Rng): GState {
  const order = (l: Lang) => shuffle(lettersOf(WORDS[word]![l][0]!), rng);
  return { ...s, phase: 'draw', word, stage: 0, order: { en: order('en'), fr: order('fr') } };
}

function endTurn(s: GState, why: Why): GState {
  const guessers = s.players.filter((p) => p.id !== s.artist).length;
  const gains = { ...s.gains };
  if (s.found.length && s.players.some((p) => p.id === s.artist)) gains[s.artist] = Math.round((ARTIST * Math.min(s.found.length, guessers)) / Math.max(1, guessers)) + BONUS * (WORDS[s.word]!.tier - 1);
  return {
    ...s,
    phase: 'show',
    why,
    gains,
    players: s.players.map((p) => ({ ...p, score: p.score + (gains[p.id] ?? 0) })),
    past: s.word >= 0 ? [...s.past, { turn: s.turn, by: s.artist, word: s.word, found: s.found.length, ops: s.ops }] : s.past,
  };
}
const allFound = (s: GState) => s.players.every((p) => p.id === s.artist || s.found.includes(p.id));

function guess(s: GState, by: string, text: string, w?: number): GState {
  const k = judge(text, s.word);
  const e: Entry = { n: (s.feed.at(-1)?.n ?? 0) + 1, by, k, ...(w === undefined ? { text } : { w }) };
  if (k === 'ok') {
    e.pts = WORTH[s.stage]! + (s.found.length ? 0 : FIRST);
    delete e.text;
    delete e.w;
  }
  const next = { ...s, feed: [...s.feed, e].slice(-FEED) };
  if (k !== 'ok') return next;
  next.found = [...s.found, by];
  next.gains = { ...s.gains, [by]: e.pts! };
  return allFound(next) ? endTurn(next, 'all') : next;
}

const addInk = (s: GState, ops: Op[]): GState => ({ ...s, ops: [...s.ops, ...ops] });

/* ------------------------------------------------------------- robots */

/** How often a robot looks (ms), its first look, how badly it sees, how sure it wants to be, and from which stage it reads the letters shown. */
const EYES = [
  { every: 14_000, first: 22_000, blur: 3.6, sure: 0.3, reads: 9 },
  { every: 10_000, first: 15_000, blur: 2.4, sure: 0.35, reads: 3 },
  { every: 7_000, first: 9_000, blur: 1.4, sure: 0.4, reads: 2 },
] as const;

let seen: { key: string; scores: Map<string, number> | null } = { key: '', scores: null };
/** What the drawing looks like; robots around the same table share one look at it. */
function scoresOf(s: GState) {
  const key = `${s.turn}/${s.artist}/${s.word}/${s.ops.length}`;
  if (seen.key !== key) seen = { key, scores: recognise(itemsOf(s.ops)) };
  return seen.scores;
}
const gumbel = (rng: Rng) => -Math.log(-Math.log(Math.min(0.999999, Math.max(1e-6, rng()))));

/** The word a robot would say now, from the drawing and the letters shown, never from the answer. */
export function think(s: GState, level: number, rng: Rng): number | null {
  const scores = scoresOf(s);
  if (!scores) return null;
  const eye = EYES[level - 1] ?? EYES[1];
  const mask = s.stage >= eye.reads ? maskFor(s, 'fr') : null;
  const fits = (w: string) => !mask || (w.length === mask.length && [...mask].every((c, i) => (c === '_' ? isLetter(w[i]!) : c === w[i])));
  const said = new Set(s.feed.map((e) => e.w));
  const list: { w: number; v: number }[] = [];
  WORDS.forEach((w, i) => {
    if (said.has(i) || !fits(w.fr[0]!)) return;
    // a word it has never seen drawn: only worth saying when little else fits the letters
    list.push({ w: i, v: (w.qd ? (scores.get(w.qd) ?? 0) : -3) + gumbel(rng) * eye.blur });
  });
  if (!list.length) return null;
  const top = Math.max(...list.map((x) => x.v));
  const best = list.find((x) => x.v === top)!;
  const share = 1 / list.reduce((sum, x) => sum + Math.exp(x.v - top), 0);
  return share >= eye.sure ? best.w : null;
}

const stageStart = (s: GState) => STAGES.slice(0, s.stage).reduce((a, b) => a + b, 0) * s.secs * 1000;

function beat(s: GState, at: number, bots: string[], rng: Rng, levelOf: (id: string) => number = () => s.level): Beat<GState> | null {
  const over = at >= (clock(s)?.ms ?? Infinity);
  if (s.phase === 'pick') {
    const bot = bots.includes(s.artist);
    if (!over && !(bot && at > 2200)) return null;
    const known = s.choices.filter((w) => sketchCount(WORDS[w]!.qd));
    const from = bot && known.length ? known : s.choices;
    return { state: startDrawing(s, from[Math.floor(rng() * from.length)]!, rng), changed: true };
  }
  if (s.phase === 'show') return over ? { state: nextTurn(s, rng), changed: true } : null;
  if (s.phase !== 'draw') return null;

  const t = stageStart(s) + at;
  if (!s.ops.length && t >= IDLE_MS && !bots.includes(s.artist)) return { state: endTurn(s, 'idle'), changed: true };
  if (over) return { state: s.stage < STAGES.length - 1 ? { ...s, stage: s.stage + 1 } : endTurn(s, 'time'), changed: true };

  let state = s;
  const relay: Ink[] = [];
  const cat = WORDS[s.word]!.qd;
  if (bots.includes(s.artist) && sketchCount(cat)) {
    const { n, t: done } = s.sketch ?? { n: Math.floor(rng() * sketchCount(cat)), t: -1 };
    const ops = pack(sketch(cat!, n).filter((x) => x.t > done && x.t <= t).map((x) => x.op));
    if (ops.length || !s.sketch) state = { ...addInk(s, ops), sketch: { n, t } };
    if (ops.length) relay.push({ turn: s.turn, at: s.ops.length, ops });
  }
  // one robot at a time looks at the drawing; each has its own rhythm
  for (const id of bots) {
    if (id === s.artist || s.found.includes(id) || !s.players.some((p) => p.id === id)) continue;
    const eye = EYES[levelOf(id) - 1] ?? EYES[1];
    const seat = s.players.findIndex((p) => p.id === id);
    const mine = seeded(s.turn * 131 + seat * 17 + 5);
    const start = eye.first * (0.8 + mine() * 0.6), step = eye.every * (0.8 + mine() * 0.4);
    const k = Math.floor((t - start) / step) + 1;
    if (k <= (s.looks[id] ?? 0)) continue;
    state = { ...state, looks: { ...s.looks, [id]: k } };
    const w = think(state, levelOf(id), rng);
    if (w === null) break;
    return { state: guess(state, id, WORDS[w]!.fr[0]!, w), relay, changed: true, by: id };
  }
  return state === s ? null : { state, relay };
}

function clock(s: GState): { key: string; ms: number } | null {
  if (s.phase === 'over') return null;
  const ms = s.phase === 'pick' ? PICK_MS : s.phase === 'show' ? SHOW_MS : STAGES[s.stage]! * s.secs * 1000;
  return { key: `${s.turn}.${s.phase}.${s.stage}`, ms };
}
/** For tests: robots of different levels at the same table. */
export const beatWith = beat;

/* ------------------------------------------------------------- module */

export const gribouille: GameModule<GState, GAction, GView> = {
  id: 'gribouille',
  minPlayers: 2,
  maxPlayers: 10,
  options: [
    robotLevel,
    {
      key: 'rounds',
      label: 'opt.rounds',
      choices: [1, 2, 3].map((n) => ({ value: n, label: 'opt.rounds.' + n })),
      default: 2,
    },
    {
      key: 'secs',
      label: 'opt.secs',
      choices: [60, 80, 120].map((n) => ({ value: n, label: 'opt.secs.' + n })),
      default: 80,
    },
  ],

  prepare: loadRobots,
  ready: robotsReady,

  setup(players: PlayerRef[], options, rng) {
    const seats = shuffle(players.map((p) => p.id), rng);
    const rounds = Number(options.rounds ?? 2);
    const s: GState = {
      players: players.map((p) => ({ id: p.id, score: 0 })),
      level: botLevel(options),
      secs: Number(options.secs ?? 80),
      queue: Array.from({ length: rounds }, () => seats).flat(),
      turn: 0,
      phase: 'pick',
      artist: '',
      choices: [],
      word: -1,
      stage: 0,
      order: { en: [], fr: [] },
      ops: [],
      feed: [],
      found: [],
      gains: {},
      why: null,
      past: [],
      used: [],
      looks: {},
      sketch: null,
    };
    return nextTurn(s, rng);
  },

  apply(s, id, a, rng) {
    if (s.phase === 'over') return no('err.gameOver');
    if (!s.players.some((p) => p.id === id)) return no('err.badMove');
    switch (a?.t) {
      case 'pick':
        if (s.phase !== 'pick' || id !== s.artist) return no('err.notYourTurn');
        if (!s.choices.includes(a.word)) return no('err.badMove');
        return ok(startDrawing(s, a.word, rng));
      case 'ink': {
        if (s.phase !== 'draw' || id !== s.artist || a.turn !== s.turn) return no('gribouille.err.late');
        if (!Array.isArray(a.ops) || a.ops.length > OPS_MAX || !Number.isInteger(a.at) || a.at < 0 || a.at > s.ops.length) return no('err.badMove');
        // sent twice after a lost connection: only the new part counts
        const ops = a.ops.slice(s.ops.length - a.at);
        if (!ops.every(goodOp) || weight(s.ops) + weight(ops) > INK_MAX) return no('err.badMove');
        return ok(addInk(s, ops));
      }
      case 'guess': {
        const text = String(a.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
        if (s.phase !== 'draw') return no('gribouille.err.late');
        if (id === s.artist || s.found.includes(id)) return no('gribouille.err.know');
        if (!text) return no('gribouille.err.empty');
        return ok(guess(s, id, text));
      }
    }
    return no('err.badMove');
  },

  view(s, id) {
    const open = s.phase === 'show' || s.phase === 'over';
    const knows = open || id === s.artist || (!!id && s.found.includes(id));
    return {
      players: s.players,
      turn: s.turn,
      turns: s.turn + s.queue.length,
      phase: s.phase,
      artist: s.artist,
      choices: s.phase === 'pick' && id === s.artist ? s.choices : null,
      word: s.word >= 0 && knows ? s.word : null,
      mask: s.phase === 'draw' ? { en: maskFor(s, 'en'), fr: maskFor(s, 'fr') } : null,
      stage: s.stage,
      secs: s.secs,
      ink: s.ops.length,
      // a near miss gives the word away: only its author reads what it was
      feed: s.feed.map((e) => (e.k === 'near' && e.by !== id && !open ? { n: e.n, by: e.by, k: e.k } : e)),
      found: s.found,
      gains: s.phase === 'show' ? s.gains : {},
      why: s.why,
      past: s.past.map(({ ops, ...p }) => p),
    };
  },

  activePlayers: (s) => (s.phase === 'pick' || s.phase === 'draw' ? [s.artist] : []),

  result(s) {
    if (s.phase !== 'over') return null;
    const top = Math.max(0, ...s.players.map((p) => p.score));
    return { winners: s.players.length === 1 ? [s.players[0]!.id] : top ? s.players.filter((p) => p.score === top).map((p) => p.id) : [] };
  },

  /** Robots move with the clock (`live.beat`); this only tells the lobby that there are robots. */
  bot: () => null,

  live: {
    clock,
    beat: (s, at, bots, rng) => beat(s, at, bots, rng),
    relay(s, a) {
      if (a?.t !== 'ink') return null;
      // what everyone already has is not passed on again
      return { turn: a.turn, at: Math.max(a.at, s.ops.length), ops: Array.isArray(a.ops) ? a.ops.slice(Math.max(0, s.ops.length - a.at)) : [] } satisfies Ink;
    },
    sync(s, what) {
      const { turn, from } = (what ?? {}) as { turn?: number; from?: number };
      const ops = turn === s.turn ? s.ops : s.past.find((p) => p.turn === turn)?.ops;
      return ops ? parts(ops, Number(from) || 0).map((p): Ink => ({ turn: turn!, ...p })) : [];
    },
  },

  onPlayerLeave(s, id, rng) {
    const next: GState = { ...s, players: s.players.filter((p) => p.id !== id), queue: s.queue.filter((q) => q !== id), found: s.found.filter((f) => f !== id) };
    if (s.phase === 'over') return next;
    if (next.players.length < 2) return { ...next, phase: 'over', queue: [] };
    if (id === s.artist && s.phase === 'pick') return nextTurn(next, rng);
    if (s.phase !== 'draw') return next;
    if (id === s.artist) return endTurn(next, 'left');
    return allFound(next) ? endTurn(next, 'all') : next;
  },
};
