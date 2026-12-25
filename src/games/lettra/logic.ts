/**
 * LETTRA — a crossword tile game for 2 to 4 players (robots welcome).
 * Draw 7 letter tiles, lay words on the 15×15 grid so they cross the words already
 * there, and score letter values times the bonus squares. Using all 7 tiles in one
 * turn earns the Lettra bonus (+50). French or English word list.
 *
 * The bonus-square layout, tile counts and letter values are Lettra's own.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';
import { shuffle } from '../../shared/rng';
import { dictionary, loadDictionary, type Lang, type Trie } from './dict';

export const SIZE = 15;
export const RACK = 7;
export const BONUS_ALL = 50;
export const CENTER = 7 * SIZE + 7;

export type Bonus = 'dl' | 'tl' | 'dw' | 'tw' | 'start';

/** Bonus squares, built by symmetry from one eighth of the board. */
export const BONUS: (Bonus | null)[] = (() => {
  const b: (Bonus | null)[] = Array(SIZE * SIZE).fill(null);
  const eighth: [number, number, Bonus][] = [
    [0, 3, 'tw'], [0, 7, 'tl'], [0, 0, 'dl'],
    [1, 1, 'tl'], [1, 5, 'dl'], [1, 7, 'dw'],
    [2, 2, 'dw'], [2, 6, 'dl'],
    [3, 3, 'dl'], [3, 7, 'dl'],
    [4, 4, 'dw'],
    [5, 5, 'tl'],
    [6, 6, 'dl'],
  ];
  for (const [r0, c0, kind] of eighth)
    for (const [r, c] of [[r0, c0], [c0, r0]])
      for (const rr of [r!, SIZE - 1 - r!]) for (const cc of [c!, SIZE - 1 - c!]) b[rr * SIZE + cc] = kind;
  b[CENTER] = 'start';
  return b;
})();

/** Tiles: [letter, count, points]. '?' is a blank (any letter, 0 points). */
export const TILES: Record<Lang, [string, number, number][]> = {
  en: [
    ['A', 9, 1], ['B', 2, 3], ['C', 3, 3], ['D', 4, 2], ['E', 11, 1], ['F', 2, 4], ['G', 3, 2], ['H', 2, 3], ['I', 8, 1],
    ['J', 1, 9], ['K', 1, 6], ['L', 4, 1], ['M', 3, 3], ['N', 6, 1], ['O', 7, 1], ['P', 2, 3], ['Q', 1, 10], ['R', 6, 1],
    ['S', 5, 1], ['T', 6, 1], ['U', 4, 1], ['V', 2, 5], ['W', 2, 4], ['X', 1, 7], ['Y', 2, 3], ['Z', 1, 9], ['?', 2, 0],
  ],
  fr: [
    ['A', 9, 1], ['B', 2, 3], ['C', 2, 3], ['D', 3, 2], ['E', 15, 1], ['F', 2, 4], ['G', 2, 2], ['H', 2, 4], ['I', 8, 1],
    ['J', 1, 8], ['K', 1, 10], ['L', 4, 1], ['M', 3, 2], ['N', 6, 1], ['O', 6, 1], ['P', 2, 3], ['Q', 1, 8], ['R', 6, 1],
    ['S', 6, 1], ['T', 6, 1], ['U', 5, 1], ['V', 2, 4], ['W', 1, 10], ['X', 1, 9], ['Y', 1, 9], ['Z', 1, 10], ['?', 2, 0],
  ],
};
export const points = (lang: Lang, letter: string) => TILES[lang].find((t) => t[0] === letter)?.[2] ?? 0;

export interface Cell {
  l: string; // letter A-Z
  blank?: boolean;
  by: string; // player id
  turn: number;
}

export interface Placement {
  sq: number;
  l: string; // letter shown (A-Z)
  blank?: boolean; // played from a blank tile
}

export interface LPlayer {
  id: string;
  rack: string[]; // letters, '?' = blank
  score: number;
}

export interface LMove {
  by: string;
  kind: 'play' | 'swap' | 'pass';
  tiles?: Placement[];
  words?: { word: string; score: number }[];
  score: number;
  swapped?: number;
}

export interface LState {
  lang: Lang;
  board: (Cell | null)[];
  bag: string[];
  players: LPlayer[];
  turn: number;
  moveNo: number;
  scoreless: number; // turns in a row without points
  history: LMove[];
  end: { winners: string[]; rackPenalty: Record<string, number> } | null;
  level: number;
}

export type LAction =
  | { t: 'play'; tiles: Placement[] }
  | { t: 'swap'; letters: string[] }
  | { t: 'pass' };

export interface LView {
  lang: Lang;
  board: (Cell | null)[];
  bag: number;
  rack: string[]; // your tiles (empty for spectators)
  players: { id: string; score: number; tiles: number }[];
  turn: string;
  history: LMove[];
  end: LState['end'];
  ready: boolean; // the word list is loaded (host side)
}

/* ------------------------------------------------------------------ rules */

const row = (sq: number) => Math.floor(sq / SIZE);
const col = (sq: number) => sq % SIZE;
const at = (r: number, c: number) => (r >= 0 && r < SIZE && c >= 0 && c < SIZE ? r * SIZE + c : -1);

export interface Scored {
  words: { word: string; score: number; squares: number[] }[];
  score: number;
}

/**
 * Checks a placement against the board: tiles in one line, no gaps, touching existing
 * words (or covering the centre on the first move). Returns the words formed and the score,
 * or an error key. Does not check the dictionary.
 */
export function measure(lang: Lang, board: (Cell | null)[], tiles: Placement[]): Scored | { error: string } {
  if (!tiles.length) return { error: 'lettra.err.empty' };
  const sqs = tiles.map((t) => t.sq);
  if (new Set(sqs).size !== sqs.length || sqs.some((s) => s < 0 || s >= SIZE * SIZE || board[s])) return { error: 'lettra.err.taken' };
  if (tiles.some((t) => !/^[A-Z]$/.test(t.l))) return { error: 'lettra.err.letter' };
  const rows = new Set(sqs.map(row)), cols = new Set(sqs.map(col));
  if (rows.size > 1 && cols.size > 1) return { error: 'lettra.err.line' };
  const horiz = rows.size === 1 && (cols.size > 1 || tiles.length === 1);
  const placed = new Map(tiles.map((t) => [t.sq, t]));
  const get = (sq: number) => placed.get(sq)?.l ?? board[sq]?.l ?? null;
  const empty = board.every((c) => !c);

  // the main line must be continuous
  const [dr, dc] = horiz ? [0, 1] : [1, 0];
  const sorted = [...sqs].sort((a, b) => a - b);
  for (let s = sorted[0]!; s !== sorted[sorted.length - 1]; s = at(row(s) + dr, col(s) + dc)) if (!get(s)) return { error: 'lettra.err.gap' };

  const wordAt = (start: number, r: number, c: number) => {
    // walk back to the start of the word through (start), along (r, c)
    let s = start;
    while (at(row(s) - r, col(s) - c) >= 0 && get(at(row(s) - r, col(s) - c))) s = at(row(s) - r, col(s) - c);
    const squares: number[] = [];
    for (let x = s; x >= 0 && get(x); x = at(row(x) + r, col(x) + c)) squares.push(x);
    return squares;
  };
  const scoreOf = (squares: number[]) => {
    let sum = 0, mult = 1;
    for (const s of squares) {
      const t = placed.get(s);
      const cell = board[s];
      const v = t ? (t.blank ? 0 : points(lang, t.l)) : cell?.blank ? 0 : points(lang, cell!.l);
      const b = t ? BONUS[s] : null;
      sum += v * (b === 'dl' ? 2 : b === 'tl' ? 3 : 1);
      if (b === 'dw' || b === 'start') mult *= 2;
      if (b === 'tw') mult *= 3;
    }
    return sum * mult;
  };

  const words: Scored['words'] = [];
  const main = wordAt(sorted[0]!, dr, dc);
  if (main.length > 1) words.push({ word: main.map((s) => get(s)).join(''), score: scoreOf(main), squares: main });
  for (const s of sqs) {
    const cross = wordAt(s, dc, dr);
    if (cross.length > 1) words.push({ word: cross.map((x) => get(x)).join(''), score: scoreOf(cross), squares: cross });
  }
  if (!words.length) return { error: empty ? 'lettra.err.short' : 'lettra.err.touch' };
  if (empty) {
    if (!sqs.includes(CENTER)) return { error: 'lettra.err.center' };
  } else {
    const touches = words.some((w) => w.squares.some((s) => board[s]));
    if (!touches) return { error: 'lettra.err.touch' };
  }
  let score = words.reduce((a, w) => a + w.score, 0);
  if (tiles.length === RACK) score += BONUS_ALL;
  return { words, score };
}

/** Takes the placed letters out of a rack ('?' for blanks). Null if the rack does not hold them. */
function takeFromRack(rack: string[], tiles: Placement[]): string[] | null {
  const left = [...rack];
  for (const t of tiles) {
    const i = left.indexOf(t.blank ? '?' : t.l);
    if (i < 0) return null;
    left.splice(i, 1);
  }
  return left;
}

const rackValue = (lang: Lang, rack: string[]) => rack.reduce((s, l) => s + points(lang, l), 0);

function nextTurn(s: LState, move: LMove, scored: boolean): LState {
  const scoreless = scored ? 0 : s.scoreless + 1;
  const next: LState = { ...s, history: [...s.history, move], moveNo: s.moveNo + 1, scoreless, turn: (s.turn + 1) % s.players.length };
  const me = s.players[s.turn]!;
  const outNow = next.players.find((p) => p.id === me.id)!.rack.length === 0 && next.bag.length === 0;
  if (outNow || scoreless >= s.players.length * 2) return finish(next, outNow ? me.id : null);
  return next;
}

function finish(s: LState, wentOut: string | null): LState {
  const penalty: Record<string, number> = {};
  let bonus = 0;
  const players = s.players.map((p) => {
    const v = rackValue(s.lang, p.rack);
    penalty[p.id] = v;
    bonus += v;
    return { ...p, score: p.score - v };
  });
  if (wentOut) for (const p of players) if (p.id === wentOut) p.score += bonus;
  const best = Math.max(...players.map((p) => p.score));
  return { ...s, players, end: { winners: players.filter((p) => p.score === best).map((p) => p.id), rackPenalty: penalty } };
}

export function playMove(s: LState, playerId: string, a: LAction, rng: Rng, trie: Trie): LState | { error: string } {
  const me = s.players[s.turn]!;
  if (me.id !== playerId) return { error: 'err.notYourTurn' };
  if (a.t === 'pass') return nextTurn(s, { by: me.id, kind: 'pass', score: 0 }, false);
  if (a.t === 'swap') {
    if (s.bag.length < RACK) return { error: 'lettra.err.bagLow' };
    const letters = a.letters ?? [];
    if (!letters.length) return { error: 'lettra.err.empty' };
    const left = [...me.rack];
    for (const l of letters) {
      const i = left.indexOf(l);
      if (i < 0) return { error: 'lettra.err.notInRack' };
      left.splice(i, 1);
    }
    const bag = shuffle([...s.bag], rng);
    const drawn = bag.splice(0, letters.length);
    const newBag = shuffle([...bag, ...letters], rng);
    const players = s.players.map((p) => (p.id === me.id ? { ...p, rack: [...left, ...drawn] } : p));
    return nextTurn({ ...s, bag: newBag, players }, { by: me.id, kind: 'swap', score: 0, swapped: letters.length }, false);
  }
  const tiles = (a.tiles ?? []).map((t) => ({ sq: t.sq, l: String(t.l).toUpperCase(), blank: !!t.blank }));
  if (tiles.length > RACK) return { error: 'lettra.err.notInRack' };
  const left = takeFromRack(me.rack, tiles);
  if (!left) return { error: 'lettra.err.notInRack' };
  const m = measure(s.lang, s.board, tiles);
  if ('error' in m) return m;
  const bad = m.words.find((w) => !trie.has(w.word));
  if (bad) return { error: 'lettra.err.word:' + bad.word };
  const board = s.board.slice();
  for (const t of tiles) board[t.sq] = { l: t.l, blank: t.blank || undefined, by: me.id, turn: s.moveNo };
  const bag = [...s.bag];
  const drawn = bag.splice(0, RACK - left.length);
  const players = s.players.map((p) => (p.id === me.id ? { ...p, rack: [...left, ...drawn], score: p.score + m.score } : p));
  return nextTurn(
    { ...s, board, bag, players },
    { by: me.id, kind: 'play', tiles, words: m.words.map(({ word, score }) => ({ word, score })), score: m.score },
    true,
  );
}

/* ------------------------------------------------------------------ robot */

export interface Candidate {
  tiles: Placement[];
  score: number;
}

/**
 * Every legal move for a rack (classic anchor-and-cross-check search over the trie).
 * `limit` caps the work on big racks with blanks.
 */
export function findMoves(lang: Lang, board: (Cell | null)[], rack: string[], trie: Trie, limit = 60000): Candidate[] {
  const out: Candidate[] = [];
  const empty = board.every((c) => !c);
  let budget = limit;
  for (const horiz of [true, false]) {
    const idx = (line: number, pos: number) => (horiz ? line * SIZE + pos : pos * SIZE + line);
    for (let line = 0; line < SIZE; line++) {
      const cell = (p: number) => (p >= 0 && p < SIZE ? board[idx(line, p)] : null);
      // letters allowed in each empty square so that the crossing word is a word
      const cross: (number | null)[] = []; // bitmask of allowed letters, null = no constraint
      for (let p = 0; p < SIZE; p++) {
        if (cell(p)) {
          cross.push(0);
          continue;
        }
        const sq = idx(line, p);
        const r = row(sq), c = col(sq);
        const [pr, pc] = horiz ? [1, 0] : [0, 1];
        let before = '';
        for (let x = at(r - pr, c - pc); x >= 0 && board[x]; x = at(row(x) - pr, col(x) - pc)) before = board[x]!.l + before;
        let after = '';
        for (let x = at(r + pr, c + pc); x >= 0 && board[x]; x = at(row(x) + pr, col(x) + pc)) after += board[x]!.l;
        if (!before && !after) {
          cross.push(null);
          continue;
        }
        let mask = 0;
        for (let l = 0; l < 26; l++) if (trie.has(before + String.fromCharCode(65 + l) + after)) mask |= 1 << l;
        cross.push(mask);
      }
      const isAnchor = (p: number) => {
        if (cell(p)) return false;
        const sq = idx(line, p);
        if (empty) return sq === CENTER;
        const r = row(sq), c = col(sq);
        return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => {
          const x = at(r + a!, c + b!);
          return x >= 0 && !!board[x];
        });
      };
      const counts = new Map<string, number>();
      for (const l of rack) counts.set(l, (counts.get(l) ?? 0) + 1);

      const record = (placed: Placement[]) => {
        if (!placed.length) return;
        const m = measure(lang, board, placed);
        if ('error' in m) return;
        if (m.words.every((w) => trie.has(w.word))) out.push({ tiles: placed.map((t) => ({ ...t })), score: m.score });
      };

      // extend to the right from position p, at trie node `node`
      const extendRight = (p: number, node: number, placed: Placement[], anchorPassed: boolean) => {
        if (--budget <= 0) return;
        if (p >= SIZE || !cell(p)) {
          if (anchorPassed && trie.end[node] && (p >= SIZE || !cell(p))) record(placed);
        }
        if (p >= SIZE) return;
        const existing = cell(p);
        if (existing) {
          const nx = trie.next(node, existing.l.charCodeAt(0) - 65);
          if (nx >= 0) extendRight(p + 1, nx, placed, anchorPassed);
          return;
        }
        const allowed = cross[p];
        const f = trie.first[node]!, n = trie.count[node]!;
        for (let e = f; e < f + n; e++) {
          const l = trie.letter[e]!;
          if (allowed !== null && !(allowed! & (1 << l))) continue;
          const ch = String.fromCharCode(65 + l);
          for (const useBlank of [false, true]) {
            const key = useBlank ? '?' : ch;
            if (!counts.get(key)) continue;
            counts.set(key, counts.get(key)! - 1);
            placed.push({ sq: idx(line, p), l: ch, blank: useBlank || undefined });
            extendRight(p + 1, trie.child[e]!, placed, anchorPassed || isAnchor(p));
            placed.pop();
            counts.set(key, counts.get(key)! + 1);
          }
        }
      };

      for (let a = 0; a < SIZE; a++) {
        if (!isAnchor(a)) continue;
        // left part: either existing tiles just before the anchor, or rack tiles in empty non-anchor squares
        if (a > 0 && cell(a - 1)) {
          let s = a - 1;
          while (s > 0 && cell(s - 1)) s--;
          let node = 0;
          for (let p = s; p < a && node >= 0; p++) node = trie.next(node, cell(p)!.l.charCodeAt(0) - 65);
          if (node >= 0) extendRight(a, node, [], false);
          continue;
        }
        let maxLeft = 0;
        while (maxLeft < a && !cell(a - maxLeft - 1) && !isAnchor(a - maxLeft - 1) && maxLeft < RACK - 1) maxLeft++;
        const leftPart = (startP: number, node: number, placed: Placement[]) => {
          extendRight(a, node, placed, false);
          void startP;
        };
        // try every left length, building words that end just before the anchor
        for (let len = 0; len <= maxLeft; len++) {
          const startP = a - len;
          const go = (p: number, node: number, placed: Placement[]) => {
            if (budget <= 0) return;
            if (p === a) return leftPart(startP, node, placed);
            const allowed = cross[p];
            const f = trie.first[node]!, n = trie.count[node]!;
            for (let e = f; e < f + n; e++) {
              const l = trie.letter[e]!;
              if (allowed !== null && !(allowed! & (1 << l))) continue;
              const ch = String.fromCharCode(65 + l);
              for (const useBlank of [false, true]) {
                const key = useBlank ? '?' : ch;
                if (!counts.get(key)) continue;
                counts.set(key, counts.get(key)! - 1);
                placed.push({ sq: idx(line, p), l: ch, blank: useBlank || undefined });
                go(p + 1, trie.child[e]!, placed);
                placed.pop();
                counts.set(key, counts.get(key)! + 1);
              }
            }
          };
          go(startP, 0, []);
        }
      }
    }
  }
  // the same move can be found twice (single tiles, both directions)
  const seen = new Set<string>();
  return out.filter((m) => {
    const k = m.tiles.map((t) => t.sq + t.l + (t.blank ? '*' : '')).sort().join();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function robotAction(s: LState, playerId: string, rng: Rng): LAction {
  const trie = dictionary(s.lang);
  const me = s.players.find((p) => p.id === playerId)!;
  if (!trie) return { t: 'pass' };
  const moves = findMoves(s.lang, s.board, me.rack, trie, s.level >= 3 ? 150000 : 50000);
  if (!moves.length) {
    if (s.bag.length >= RACK) {
      // keep good letters, swap the rest
      const keep = new Set(['E', 'S', 'A', 'R', 'I', 'N', 'T', '?']);
      const out = me.rack.filter((l) => !keep.has(l));
      return { t: 'swap', letters: out.length ? out : [me.rack[0]!] };
    }
    return { t: 'pass' };
  }
  // keep blanks for big moves; a gentle penalty on spending them cheaply
  const value = (m: Candidate) => m.score - m.tiles.filter((t) => t.blank).length * (m.score < 30 ? 12 : 2);
  moves.sort((a, b) => value(b) - value(a));
  let pick = moves[0]!;
  if (s.level <= 1) pick = moves[Math.min(moves.length - 1, Math.floor(moves.length * (0.45 + rng() * 0.4)))]!;
  else if (s.level === 2) pick = moves[Math.min(moves.length - 1, Math.floor(rng() * Math.min(4, moves.length)))]!;
  return { t: 'play', tiles: pick.tiles };
}

/* ------------------------------------------------------------------ module */

function makeBag(lang: Lang, rng: Rng): string[] {
  const bag: string[] = [];
  for (const [l, n] of TILES[lang]) for (let i = 0; i < n; i++) bag.push(l);
  return shuffle(bag, rng);
}

export function makeState(ids: string[], lang: Lang, rng: Rng, level = 2): LState {
  const bag = makeBag(lang, rng);
  const players = ids.map((id) => ({ id, rack: bag.splice(0, RACK), score: 0 }));
  return { lang, board: Array(SIZE * SIZE).fill(null), bag, players, turn: 0, moveNo: 0, scoreless: 0, history: [], end: null, level };
}

export const lettra: GameModule<LState, LAction, LView> = {
  id: 'lettra',
  minPlayers: 1,
  maxPlayers: 4,
  stallMs: 5 * 60_000,
  options: [
    { key: 'lang', label: 'opt.lang', choices: [{ value: 'fr', label: 'opt.fr' }, { value: 'en', label: 'opt.en' }], default: 'fr' },
    { key: 'level', label: 'opt.level', choices: [{ value: 1, label: 'opt.easy' }, { value: 2, label: 'opt.medium' }, { value: 3, label: 'opt.hard' }], default: 2 },
  ],
  prepare(options) {
    return loadDictionary((options.lang as Lang) ?? 'fr');
  },
  ready(options) {
    return !!dictionary((options.lang as Lang) ?? 'fr');
  },
  setup(players: PlayerRef[], options, rng) {
    return makeState(
      shuffle(players.map((p) => p.id), rng),
      (options.lang as Lang) ?? 'fr',
      rng,
      Number(options.level ?? 2),
    );
  },
  apply(s, playerId, a, rng) {
    if (s.end) return { ok: false, error: 'lettra.err.over' };
    const trie = dictionary(s.lang);
    if (!trie) return { ok: false, error: 'lettra.err.loading' };
    const r = playMove(s, playerId, a, rng, trie);
    return 'error' in r ? { ok: false, error: r.error } : { ok: true, state: r };
  },
  view(s, playerId) {
    return {
      lang: s.lang,
      board: s.board,
      bag: s.bag.length,
      rack: s.players.find((p) => p.id === playerId)?.rack ?? [],
      players: s.players.map((p) => ({ id: p.id, score: p.score, tiles: p.rack.length })),
      turn: s.players[s.turn]!.id,
      history: s.history,
      end: s.end,
      ready: !!dictionary(s.lang),
    };
  },
  activePlayers(s) {
    return s.end ? [] : [s.players[s.turn]!.id];
  },
  result(s) {
    return s.end ? { winners: s.end.winners } : null;
  },
  bot(s, playerId, rng) {
    if (s.end || s.players[s.turn]!.id !== playerId || !dictionary(s.lang)) return null;
    return robotAction(s, playerId, rng);
  },
  onPlayerLeave(s, playerId, rng) {
    const i = s.players.findIndex((p) => p.id === playerId);
    if (i < 0 || s.end) return s;
    const gone = s.players[i]!;
    const players = s.players.filter((p) => p.id !== playerId);
    if (!players.length) return s;
    const bag = shuffle([...s.bag, ...gone.rack], rng);
    let turn = s.turn;
    if (i < turn) turn--;
    turn %= players.length;
    const next = { ...s, players, bag, turn };
    return players.length === 1 ? finish(next, null) : next;
  },
};
