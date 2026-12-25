/**
 * ÉCHECS / CHESS — the classic game, full FIDE rules of play:
 * castling, en passant, promotion, check, checkmate, stalemate, and the
 * automatic draws (threefold repetition, 50-move rule, insufficient material).
 * Players may resign, or offer a draw that the other accepts.
 *
 * Squares are 0..63, index = rank * 8 + file, rank 0 = White's back rank (a1 = 0, h8 = 63).
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';

export type Color = 'w' | 'b';
export type Kind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Piece = `${Color}${Kind}`;
export type Board = (Piece | null)[];

export interface Move {
  from: number;
  to: number;
  promo?: Kind;
}

export interface Played extends Move {
  piece: Piece;
  captured: Piece | null;
  san: string;
  castle?: 'K' | 'Q';
  ep?: boolean;
}

export type EndReason = 'mate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'resign' | 'agreed' | 'left';

export interface CState {
  board: Board;
  turn: Color;
  castling: string; // subset of 'KQkq'
  ep: number | null; // square a pawn may capture into en passant
  half: number; // half-moves since the last capture or pawn move
  full: number;
  white: string;
  black: string;
  history: Played[];
  seen: Record<string, number>; // position key -> times reached
  drawOffer: Color | null;
  end: { reason: EndReason; winner: Color | null } | null;
  level: number; // robot strength 1..3
}

export type CAction =
  | { t: 'move'; from: number; to: number; promo?: Kind }
  | { t: 'resign' }
  | { t: 'offerDraw' }
  | { t: 'answerDraw'; accept: boolean };

export interface CView {
  board: Board;
  turn: Color;
  white: string;
  black: string;
  you: Color | null;
  legal: Move[]; // only for the player to move
  history: { from: number; to: number; san: string; piece: Piece; captured: Piece | null; castle?: 'K' | 'Q'; ep?: boolean; promo?: Kind }[];
  check: number | null; // square of the king in check
  drawOffer: Color | null;
  end: CState['end'];
}

/* ------------------------------------------------------------ board helpers */

export const file = (sq: number) => sq & 7;
export const rank = (sq: number) => sq >> 3;
export const sqName = (sq: number) => 'abcdefgh'[file(sq)] + (rank(sq) + 1);
export const sqOf = (name: string) => 'abcdefgh'.indexOf(name[0]!) + (Number(name[1]) - 1) * 8;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const colorOf = (p: Piece) => p[0] as Color;
const kindOf = (p: Piece) => p[1] as Kind;

export function startBoard(): Board {
  const b: Board = Array(64).fill(null);
  const back: Kind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let f = 0; f < 8; f++) {
    b[f] = `w${back[f]!}`;
    b[8 + f] = 'wp';
    b[48 + f] = 'bp';
    b[56 + f] = `b${back[f]!}`;
  }
  return b;
}

/** Build a board from the piece-placement part of a FEN string (tests, puzzles). */
export function boardFromFen(fen: string): Board {
  const b: Board = Array(64).fill(null);
  const rows = fen.split(' ')[0]!.split('/');
  rows.forEach((row, i) => {
    let f = 0;
    const r = 7 - i;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const c: Color = ch === ch.toUpperCase() ? 'w' : 'b';
        b[r * 8 + f] = `${c}${ch.toLowerCase() as Kind}`;
        f++;
      }
    }
  });
  return b;
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

const at = (f: number, r: number) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);

/** Is `sq` attacked by any piece of colour `by`? */
export function attacked(b: Board, sq: number, by: Color): boolean {
  const f = file(sq), r = rank(sq);
  const dir = by === 'w' ? -1 : 1; // pawns of `by` attack from this side
  for (const df of [-1, 1]) {
    const s = at(f + df, r + dir);
    if (s >= 0 && b[s] === `${by}p`) return true;
  }
  for (const [df, dr] of KNIGHT) {
    const s = at(f + df!, r + dr!);
    if (s >= 0 && b[s] === `${by}n`) return true;
  }
  for (const [df, dr] of KING) {
    const s = at(f + df!, r + dr!);
    if (s >= 0 && b[s] === `${by}k`) return true;
  }
  for (const [dirs, kinds] of [[ROOK, 'rq'], [BISHOP, 'bq']] as const) {
    for (const [df, dr] of dirs) {
      for (let i = 1; ; i++) {
        const s = at(f + df! * i, r + dr! * i);
        if (s < 0) break;
        const p = b[s];
        if (!p) continue;
        if (colorOf(p) === by && kinds.includes(kindOf(p))) return true;
        break;
      }
    }
  }
  return false;
}

export const kingSq = (b: Board, c: Color) => b.indexOf(`${c}k`);
export const inCheck = (b: Board, c: Color) => attacked(b, kingSq(b, c), other(c));

interface Pos {
  board: Board;
  turn: Color;
  castling: string;
  ep: number | null;
}

function pseudo(p: Pos): Move[] {
  const { board: b, turn: c } = p;
  const out: Move[] = [];
  const push = (from: number, to: number) => {
    if (kindOf(b[from]!) === 'p' && (rank(to) === 7 || rank(to) === 0)) {
      for (const k of ['q', 'r', 'b', 'n'] as Kind[]) out.push({ from, to, promo: k });
    } else out.push({ from, to });
  };
  for (let sq = 0; sq < 64; sq++) {
    const pc = b[sq];
    if (!pc || colorOf(pc) !== c) continue;
    const f = file(sq), r = rank(sq), k = kindOf(pc);
    if (k === 'p') {
      const d = c === 'w' ? 1 : -1;
      const one = at(f, r + d);
      if (one >= 0 && !b[one]) {
        push(sq, one);
        const two = at(f, r + 2 * d);
        if ((c === 'w' ? r === 1 : r === 6) && !b[two]) out.push({ from: sq, to: two });
      }
      for (const df of [-1, 1]) {
        const s = at(f + df, r + d);
        if (s < 0) continue;
        if ((b[s] && colorOf(b[s]!) !== c) || s === p.ep) push(sq, s);
      }
    } else if (k === 'n' || k === 'k') {
      for (const [df, dr] of k === 'n' ? KNIGHT : KING) {
        const s = at(f + df!, r + dr!);
        if (s >= 0 && (!b[s] || colorOf(b[s]!) !== c)) out.push({ from: sq, to: s });
      }
      if (k === 'k') {
        const home = c === 'w' ? 4 : 60;
        const [K, Q] = c === 'w' ? ['K', 'Q'] : ['k', 'q'];
        if (sq === home && !inCheck(b, c)) {
          const o = other(c);
          if (p.castling.includes(K!) && !b[home + 1] && !b[home + 2] && b[home + 3] === `${c}r` && !attacked(b, home + 1, o) && !attacked(b, home + 2, o))
            out.push({ from: sq, to: home + 2 });
          if (p.castling.includes(Q!) && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === `${c}r` && !attacked(b, home - 1, o) && !attacked(b, home - 2, o))
            out.push({ from: sq, to: home - 2 });
        }
      }
    } else {
      const dirs = k === 'r' ? ROOK : k === 'b' ? BISHOP : [...ROOK, ...BISHOP];
      for (const [df, dr] of dirs) {
        for (let i = 1; ; i++) {
          const s = at(f + df! * i, r + dr! * i);
          if (s < 0) break;
          if (!b[s]) out.push({ from: sq, to: s });
          else {
            if (colorOf(b[s]!) !== c) out.push({ from: sq, to: s });
            break;
          }
        }
      }
    }
  }
  return out;
}

/** Play a move on a position (no legality check). */
export function play(p: Pos, m: Move): { pos: Pos; captured: Piece | null; castle?: 'K' | 'Q'; ep: boolean } {
  const b = p.board.slice();
  const pc = b[m.from]!;
  const c = colorOf(pc), k = kindOf(pc);
  let captured = b[m.to] ?? null;
  let ep = false;
  let castle: 'K' | 'Q' | undefined;
  if (k === 'p' && m.to === p.ep && !captured) {
    const victim = m.to + (c === 'w' ? -8 : 8);
    captured = b[victim] ?? null;
    b[victim] = null;
    ep = true;
  }
  b[m.to] = k === 'p' && (rank(m.to) === 7 || rank(m.to) === 0) ? (`${c}${m.promo ?? 'q'}` as Piece) : pc;
  b[m.from] = null;
  if (k === 'k' && Math.abs(m.to - m.from) === 2) {
    castle = m.to > m.from ? 'K' : 'Q';
    const rf = castle === 'K' ? m.from + 3 : m.from - 4;
    const rt = castle === 'K' ? m.from + 1 : m.from - 1;
    b[rt] = b[rf]!;
    b[rf] = null;
  }
  let castling = p.castling;
  const strip = (x: string) => (castling = castling.replace(x, ''));
  if (pc === 'wk') { strip('K'); strip('Q'); }
  if (pc === 'bk') { strip('k'); strip('q'); }
  for (const sq of [m.from, m.to]) {
    if (sq === 0) strip('Q');
    if (sq === 7) strip('K');
    if (sq === 56) strip('q');
    if (sq === 63) strip('k');
  }
  const nextEp = k === 'p' && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : null;
  return { pos: { board: b, turn: other(c), castling, ep: nextEp }, captured, castle, ep };
}

const apply1 = play;

export function legalMoves(p: Pos): Move[] {
  return pseudo(p).filter((m) => !inCheck(apply1(p, m).pos.board, p.turn));
}

function posKey(p: Pos): string {
  // en passant only counts if a capture is actually possible
  let ep = '-';
  if (p.ep !== null && pseudo(p).some((m) => m.to === p.ep && p.board[m.from]?.[1] === 'p')) ep = String(p.ep);
  return p.board.map((x) => x ?? '.').join('') + p.turn + p.castling + ep;
}

function insufficient(b: Board): boolean {
  const rest = b.map((p, i) => [p, i] as const).filter(([p]) => p && p[1] !== 'k');
  if (rest.length === 0) return true;
  if (rest.length === 1 && 'nb'.includes(rest[0]![0]![1]!)) return true;
  if (rest.every(([p]) => p![1] === 'b')) {
    const shade = (sq: number) => (file(sq) + rank(sq)) & 1;
    return new Set(rest.map(([, i]) => shade(i))).size === 1;
  }
  return false;
}

function san(p: Pos, m: Move, legal: Move[]): string {
  const pc = p.board[m.from]!;
  const k = kindOf(pc);
  const { pos, captured, castle } = apply1(p, m);
  let s: string;
  if (castle) s = castle === 'K' ? 'O-O' : 'O-O-O';
  else {
    const cap = !!captured;
    if (k === 'p') s = (cap ? 'abcdefgh'[file(m.from)] + 'x' : '') + sqName(m.to) + (m.promo || rank(m.to) % 7 === 0 ? '=' + (m.promo ?? 'q').toUpperCase() : '');
    else {
      const rivals = legal.filter((o) => o.to === m.to && o.from !== m.from && p.board[o.from] === pc);
      let dis = '';
      if (rivals.length) {
        if (rivals.every((o) => file(o.from) !== file(m.from))) dis = 'abcdefgh'[file(m.from)]!;
        else if (rivals.every((o) => rank(o.from) !== rank(m.from))) dis = String(rank(m.from) + 1);
        else dis = sqName(m.from);
      }
      s = k.toUpperCase() + dis + (cap ? 'x' : '') + sqName(m.to);
    }
  }
  if (inCheck(pos.board, pos.turn)) s += legalMoves(pos).length ? '+' : '#';
  return s;
}

/* -------------------------------------------------------------------- game */

const pos = (s: CState): Pos => ({ board: s.board, turn: s.turn, castling: s.castling, ep: s.ep });
const idOf = (s: CState, c: Color) => (c === 'w' ? s.white : s.black);
const colorFor = (s: CState, id: string): Color | null => (id === s.white ? 'w' : id === s.black ? 'b' : null);

export function makeState(white: string, black: string, level = 2, board = startBoard(), turn: Color = 'w', castling = 'KQkq'): CState {
  const s: CState = { board, turn, castling, ep: null, half: 0, full: 1, white, black, history: [], seen: {}, drawOffer: null, end: null, level };
  s.seen[posKey(pos(s))] = 1;
  return s;
}

export function doMove(s: CState, m: Move): CState | null {
  const p = pos(s);
  const legal = legalMoves(p);
  const pc = s.board[m.from];
  const promoting = pc?.[1] === 'p' && (rank(m.to) === 7 || rank(m.to) === 0);
  const mv = legal.find((o) => o.from === m.from && o.to === m.to && (!promoting || o.promo === (m.promo ?? 'q')));
  if (!mv) return null;
  const notation = san(p, mv, legal);
  const r = apply1(p, mv);
  const half = pc![1] === 'p' || r.captured ? 0 : s.half + 1;
  const key = posKey(r.pos);
  const seen = { ...s.seen, [key]: (s.seen[key] ?? 0) + 1 };
  const next: CState = {
    ...s,
    ...r.pos,
    half,
    full: s.full + (s.turn === 'b' ? 1 : 0),
    history: [...s.history, { ...mv, piece: pc!, captured: r.captured, san: notation, castle: r.castle, ep: r.ep || undefined }],
    seen,
    drawOffer: null,
  };
  const replies = legalMoves(r.pos);
  if (!replies.length) next.end = inCheck(r.pos.board, r.pos.turn) ? { reason: 'mate', winner: s.turn } : { reason: 'stalemate', winner: null };
  else if (seen[key]! >= 3) next.end = { reason: 'repetition', winner: null };
  else if (half >= 100) next.end = { reason: 'fifty', winner: null };
  else if (insufficient(r.pos.board)) next.end = { reason: 'material', winner: null };
  return next;
}

/* ------------------------------------------------------------------- robot */

const VALUE: Record<Kind, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// Piece-square tables from White's side, a1 first (classic "simplified evaluation").
const PST: Record<Kind, number[]> = {
  p: [0,0,0,0,0,0,0,0, 5,10,10,-20,-20,10,10,5, 5,-5,-10,0,0,-10,-5,5, 0,0,0,20,20,0,0,0, 5,5,10,25,25,10,5,5, 10,10,20,30,30,20,10,10, 50,50,50,50,50,50,50,50, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,5,5,0,-20,-40, -30,5,10,15,15,10,5,-30, -30,0,15,20,20,15,0,-30, -30,5,15,20,20,15,5,-30, -30,0,10,15,15,10,0,-30, -40,-20,0,0,0,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,5,0,0,0,0,5,-10, -10,10,10,10,10,10,10,-10, -10,0,10,10,10,10,0,-10, -10,5,5,10,10,5,5,-10, -10,0,5,10,10,5,0,-10, -10,0,0,0,0,0,0,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,5,5,0,0,0, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 5,10,10,10,10,10,10,5, 0,0,0,0,0,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,5,0,0,0,0,-10, -10,5,5,5,5,5,0,-10, 0,0,5,5,5,5,0,-5, -5,0,5,5,5,5,0,-5, -10,0,5,5,5,5,0,-10, -10,0,0,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [20,30,10,0,0,10,30,20, 20,20,0,0,0,0,20,20, -10,-20,-20,-20,-20,-20,-20,-10, -20,-30,-30,-40,-40,-30,-30,-20, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30],
};

/** Static score from White's point of view. */
export function evaluate(b: Board): number {
  let s = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p) continue;
    const k = kindOf(p);
    const t = colorOf(p) === 'w' ? sq : (7 - rank(sq)) * 8 + file(sq);
    const v = VALUE[k] + PST[k][t]!;
    s += colorOf(p) === 'w' ? v : -v;
  }
  return s;
}

const MATE = 100000;

function order(p: Pos, moves: Move[]): Move[] {
  const score = (m: Move) => {
    const victim = p.board[m.to];
    return (victim ? 10 * VALUE[kindOf(victim)] - VALUE[kindOf(p.board[m.from]!)] / 10 + 1000 : 0) + (m.promo === 'q' ? 800 : 0);
  };
  return moves.slice().sort((a, b) => score(b) - score(a));
}

function search(p: Pos, depth: number, alpha: number, beta: number, ply: number, budget: { n: number }): number {
  const moves = legalMoves(p);
  if (!moves.length) return inCheck(p.board, p.turn) ? -MATE + ply : 0;
  if (depth <= 0 || budget.n <= 0) return quiesce(p, alpha, beta, 4, budget);
  for (const m of order(p, moves)) {
    budget.n--;
    const v = -search(apply1(p, m).pos, depth - 1, -beta, -alpha, ply + 1, budget);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function quiesce(p: Pos, alpha: number, beta: number, depth: number, budget: { n: number }): number {
  const stand = (p.turn === 'w' ? 1 : -1) * evaluate(p.board);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  if (depth === 0 || budget.n <= 0) return alpha;
  const caps = pseudo(p).filter((m) => p.board[m.to]);
  for (const m of order(p, caps)) {
    const r = apply1(p, m).pos;
    if (inCheck(r.board, p.turn)) continue;
    budget.n--;
    const v = -quiesce(r, -beta, -alpha, depth - 1, budget);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

/** Robot move. Level 1 = beginner (shallow, playful), 2 = club, 3 = strong. */
export function bestMove(s: CState, rng: Rng): Move | null {
  const p = pos(s);
  const moves = legalMoves(p);
  if (!moves.length) return null;
  const depth = s.level >= 3 ? 3 : s.level === 2 ? 2 : 1;
  const noise = s.level >= 3 ? 4 : s.level === 2 ? 18 : 90;
  const budget = { n: s.level >= 3 ? 60000 : 15000 };
  let best: Move = moves[0]!, bestV = -Infinity;
  for (const m of order(p, moves)) {
    const r = apply1(p, m).pos;
    let v = -search(r, depth - 1, -MATE - 1, MATE + 1, 1, budget);
    // avoid walking into a draw by repetition when ahead
    if ((s.seen[posKey(r)] ?? 0) >= 2) v = Math.min(v, 0);
    v += (rng() - 0.5) * noise;
    if (v > bestV) (bestV = v), (best = m);
  }
  return best;
}

/* ------------------------------------------------------------------ module */

export const chess: GameModule<CState, CAction, CView> = {
  id: 'chess',
  minPlayers: 2,
  maxPlayers: 2,
  stallMs: 5 * 60_000,
  options: [
    { key: 'color', label: 'opt.color', choices: [{ value: 'random', label: 'opt.random' }, { value: 'host', label: 'opt.hostWhite' }, { value: 'guest', label: 'opt.hostBlack' }], default: 'random' },
    { key: 'level', label: 'opt.level', choices: [{ value: 1, label: 'opt.easy' }, { value: 2, label: 'opt.medium' }, { value: 3, label: 'opt.hard' }], default: 2 },
  ],
  setup(players: PlayerRef[], options, rng) {
    const [a, b] = [players[0]!.id, players[1]!.id];
    const hostWhite = options.color === 'host' ? true : options.color === 'guest' ? false : rng() < 0.5;
    return makeState(hostWhite ? a : b, hostWhite ? b : a, Number(options.level ?? 2));
  },
  apply(s, playerId, a) {
    if (s.end) return { ok: false, error: 'chess.err.over' };
    const me = colorFor(s, playerId);
    if (!me) return { ok: false, error: 'err.notYourTurn' };
    if (a.t === 'resign') return { ok: true, state: { ...s, end: { reason: 'resign', winner: other(me) } } };
    if (a.t === 'offerDraw') {
      if (s.drawOffer) return { ok: false, error: 'chess.err.offered' };
      return { ok: true, state: { ...s, drawOffer: me } };
    }
    if (a.t === 'answerDraw') {
      if (!s.drawOffer || s.drawOffer === me) return { ok: false, error: 'chess.err.noOffer' };
      return { ok: true, state: a.accept ? { ...s, drawOffer: null, end: { reason: 'agreed', winner: null } } : { ...s, drawOffer: null } };
    }
    if (s.turn !== me) return { ok: false, error: 'err.notYourTurn' };
    const next = doMove(s, a);
    return next ? { ok: true, state: next } : { ok: false, error: 'chess.err.illegal' };
  },
  view(s, playerId) {
    const you = playerId ? colorFor(s, playerId) : null;
    const p = pos(s);
    return {
      board: s.board,
      turn: s.turn,
      white: s.white,
      black: s.black,
      you,
      legal: !s.end && you === s.turn ? legalMoves(p) : [],
      history: s.history.map(({ from, to, san, piece, captured, castle, ep, promo }) => ({ from, to, san, piece, captured, castle, ep, promo })),
      check: inCheck(s.board, s.turn) ? kingSq(s.board, s.turn) : null,
      drawOffer: s.drawOffer,
      end: s.end,
    };
  },
  activePlayers(s) {
    if (s.end) return [];
    return [idOf(s, s.turn)];
  },
  result(s) {
    if (!s.end) return null;
    return { winners: s.end.winner ? [idOf(s, s.end.winner)] : [] };
  },
  bot(s, playerId, rng) {
    if (s.end) return null;
    const me = colorFor(s, playerId);
    if (!me) return null;
    if (s.drawOffer && s.drawOffer !== me) {
      // accept a draw only when not clearly better
      const sc = evaluate(s.board) * (me === 'w' ? 1 : -1);
      return { t: 'answerDraw', accept: sc < -150 };
    }
    if (s.turn !== me) return null;
    const m = bestMove(s, rng);
    return m ? { t: 'move', ...m } : null;
  },
  onPlayerLeave(s, playerId) {
    const me = colorFor(s, playerId);
    if (!me || s.end) return s;
    return { ...s, end: { reason: 'left', winner: other(me) } };
  },
};
