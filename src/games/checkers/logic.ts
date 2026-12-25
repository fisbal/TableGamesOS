/**
 * DAMES / CHECKERS — three classic rule sets:
 *  - international (10×10, the French "jeu de dames"): men capture backward too, flying kings,
 *    capturing is compulsory and you must take the most pieces possible.
 *  - canadian (12×12): the same rules on the large Québec board.
 *  - english (8×8 checkers / draughts): men capture forward only, kings move one square,
 *    capturing is compulsory (any sequence), a man that is crowned ends its move.
 * A player with no legal move loses. Long king shuffles and repeated positions are draws.
 *
 * Squares: index = row * n + col, row 0 = the light side's back row, a1 (0) is a dark square.
 * Light ('w') plays upward, dark ('b') downward. Pieces: 'wm' 'wk' 'bm' 'bk'.
 */
import type { GameModule, PlayerRef, Rng } from '../../shared/types';

export type Color = 'w' | 'b';
export type DPiece = 'wm' | 'wk' | 'bm' | 'bk';
export type Variant = 'international' | 'canadian' | 'english';

export interface Rules {
  variant: Variant;
  n: number;
  rows: number; // rows of men each
  flying: boolean; // kings move any distance
  menBack: boolean; // men may capture backward
  majority: boolean; // must take the most pieces
  first: Color;
}

export interface DMove {
  path: number[]; // from, each landing, ..., to
  taken: number[]; // squares of the captured pieces, in order
}

export interface DState {
  rules: Rules;
  board: (DPiece | null)[];
  turn: Color;
  white: string;
  black: string;
  history: { path: number[]; taken: number[]; piece: DPiece; crowned: boolean; takenPieces: DPiece[] }[];
  quiet: number; // plies with only king moves and no capture
  seen: Record<string, number>;
  drawOffer: Color | null;
  end: { reason: 'noMoves' | 'repetition' | 'quiet' | 'resign' | 'agreed' | 'left'; winner: Color | null } | null;
  level: number;
}

export type DAction = { t: 'move'; path: number[] } | { t: 'resign' } | { t: 'offerDraw' } | { t: 'answerDraw'; accept: boolean };

export interface DView {
  rules: Rules;
  board: (DPiece | null)[];
  turn: Color;
  white: string;
  black: string;
  you: Color | null;
  legal: DMove[];
  history: DState['history'];
  drawOffer: Color | null;
  end: DState['end'];
}

export function rulesFor(variant: Variant): Rules {
  if (variant === 'english') return { variant, n: 8, rows: 3, flying: false, menBack: false, majority: false, first: 'b' };
  if (variant === 'canadian') return { variant, n: 12, rows: 5, flying: true, menBack: true, majority: true, first: 'w' };
  return { variant: 'international', n: 10, rows: 4, flying: true, menBack: true, majority: true, first: 'w' };
}

export function startBoard(r: Rules): (DPiece | null)[] {
  const b: (DPiece | null)[] = Array(r.n * r.n).fill(null);
  for (let row = 0; row < r.n; row++)
    for (let col = 0; col < r.n; col++) {
      if ((row + col) % 2 !== 0) continue;
      if (row < r.rows) b[row * r.n + col] = 'wm';
      else if (row >= r.n - r.rows) b[row * r.n + col] = 'bm';
    }
  return b;
}

const DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

function at(n: number, row: number, col: number) {
  return row >= 0 && row < n && col >= 0 && col < n ? row * n + col : -1;
}

/** Every legal move for the side to play, with the capture rules applied. */
export function legalMoves(r: Rules, b: (DPiece | null)[], c: Color): DMove[] {
  const n = r.n;
  const fwd = c === 'w' ? 1 : -1;
  const caps: DMove[] = [];
  const quiet: DMove[] = [];
  const lastRow = c === 'w' ? n - 1 : 0;

  for (let sq = 0; sq < b.length; sq++) {
    const p = b[sq];
    if (!p || p[0] !== c) continue;
    const king = p[1] === 'k';
    const row0 = Math.floor(sq / n), col0 = sq % n;

    // captures, depth first; captured pieces stay on the board until the move ends
    const dfs = (pos: number, path: number[], taken: number[], isKing: boolean) => {
      const row = Math.floor(pos / n), col = pos % n;
      let extended = false;
      for (const [dr, dc] of DIRS) {
        if (!isKing && !r.menBack && dr !== fwd) continue;
        if (isKing && r.flying) {
          let i = 1;
          let s = at(n, row + dr * i, col + dc * i);
          while (s >= 0 && (!b[s] || s === sq) ) {
            i++;
            s = at(n, row + dr * i, col + dc * i);
          }
          if (s < 0 || b[s]![0] === c || taken.includes(s)) continue;
          for (let j = i + 1; ; j++) {
            const land = at(n, row + dr * j, col + dc * j);
            if (land < 0 || (b[land] && land !== sq)) break;
            extended = true;
            dfs(land, [...path, land], [...taken, s], true);
          }
        } else {
          const s = at(n, row + dr, col + dc);
          const land = at(n, row + 2 * dr, col + 2 * dc);
          if (s < 0 || land < 0 || !b[s] || b[s]![0] === c || taken.includes(s)) continue;
          if (b[land] && land !== sq) continue;
          extended = true;
          const crowns = !isKing && Math.floor(land / n) === lastRow;
          if (crowns && r.variant === 'english') caps.push({ path: [...path, land], taken: [...taken, s] });
          else dfs(land, [...path, land], [...taken, s], isKing);
        }
      }
      if (!extended && taken.length) caps.push({ path, taken });
    };
    dfs(sq, [sq], [], king);

    for (const [dr, dc] of DIRS) {
      if (!king && dr !== fwd) continue;
      for (let i = 1; ; i++) {
        const s = at(n, row0 + dr * i, col0 + dc * i);
        if (s < 0 || b[s]) break;
        quiet.push({ path: [sq, s], taken: [] });
        if (!(king && r.flying)) break;
      }
    }
  }
  if (caps.length) {
    if (!r.majority) return caps;
    const most = Math.max(...caps.map((m) => m.taken.length));
    return caps.filter((m) => m.taken.length === most);
  }
  return quiet;
}

export function applyMove(r: Rules, b: (DPiece | null)[], m: DMove): { board: (DPiece | null)[]; crowned: boolean } {
  const nb = b.slice();
  const p = nb[m.path[0]!]!;
  nb[m.path[0]!] = null;
  for (const s of m.taken) nb[s] = null;
  const to = m.path[m.path.length - 1]!;
  const lastRow = p[0] === 'w' ? r.n - 1 : 0;
  const crowned = p[1] === 'm' && Math.floor(to / r.n) === lastRow;
  nb[to] = crowned ? (`${p[0]}k` as DPiece) : p;
  return { board: nb, crowned };
}

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const key = (b: (DPiece | null)[], c: Color) => b.map((x) => (x ? x[0] + x[1] : '.')).join('') + c;

export function makeState(white: string, black: string, variant: Variant = 'international', level = 2, board?: (DPiece | null)[], turn?: Color): DState {
  const rules = rulesFor(variant);
  const b = board ?? startBoard(rules);
  const t = turn ?? rules.first;
  return { rules, board: b, turn: t, white, black, history: [], quiet: 0, seen: { [key(b, t)]: 1 }, drawOffer: null, end: null, level };
}

export function doMove(s: DState, path: number[]): DState | null {
  const legal = legalMoves(s.rules, s.board, s.turn);
  const m = legal.find((x) => x.path.length === path.length && x.path.every((v, i) => v === path[i]));
  if (!m) return null;
  const piece = s.board[m.path[0]!]!;
  const { board, crowned } = applyMove(s.rules, s.board, m);
  const turn = other(s.turn);
  const k = key(board, turn);
  const seen = { ...s.seen, [k]: (s.seen[k] ?? 0) + 1 };
  const quiet = m.taken.length || piece[1] === 'm' ? 0 : s.quiet + 1;
  const next: DState = {
    ...s,
    board,
    turn,
    seen,
    quiet,
    drawOffer: null,
    history: [...s.history, { path: m.path, taken: m.taken, piece, crowned, takenPieces: m.taken.map((t) => s.board[t]!) }],
  };
  if (!legalMoves(s.rules, board, turn).length) next.end = { reason: 'noMoves', winner: s.turn };
  else if (seen[k]! >= 3) next.end = { reason: 'repetition', winner: null };
  else if (quiet >= 50) next.end = { reason: 'quiet', winner: null };
  return next;
}

/* ------------------------------------------------------------------- robot */

function evaluate(r: Rules, b: (DPiece | null)[], c: Color): number {
  let s = 0;
  const n = r.n;
  for (let sq = 0; sq < b.length; sq++) {
    const p = b[sq];
    if (!p) continue;
    const row = Math.floor(sq / n), col = sq % n;
    let v: number;
    if (p[1] === 'k') v = r.flying ? 330 : 250;
    else {
      const adv = p[0] === 'w' ? row : n - 1 - row;
      v = 100 + adv * 4 + (col > 0 && col < n - 1 ? 3 : 0) + (adv === 0 ? 6 : 0); // advance, keep the back row
    }
    s += p[0] === c ? v : -v;
  }
  return s;
}

function search(r: Rules, b: (DPiece | null)[], c: Color, depth: number, alpha: number, beta: number, budget: { n: number }): number {
  const moves = legalMoves(r, b, c);
  if (!moves.length) return -100000 - depth;
  if (depth <= 0 || budget.n <= 0) {
    // keep looking while captures are forced, so the robot does not stop mid-exchange
    if (!moves[0]!.taken.length || budget.n <= 0 || depth < -4) return evaluate(r, b, c);
  }
  for (const m of moves) {
    budget.n--;
    const v = -search(r, applyMove(r, b, m).board, other(c), depth - 1, -beta, -alpha, budget);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

export function bestMove(s: DState, rng: Rng): DMove | null {
  const moves = legalMoves(s.rules, s.board, s.turn);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0]!;
  const depth = s.level >= 3 ? 5 : s.level === 2 ? 3 : 1;
  const noise = s.level >= 3 ? 3 : s.level === 2 ? 15 : 70;
  const budget = { n: s.level >= 3 ? 40000 : 12000 };
  let best = moves[0]!, bestV = -Infinity;
  for (const m of moves) {
    const nb = applyMove(s.rules, s.board, m).board;
    let v = -search(s.rules, nb, other(s.turn), depth - 1, -1e9, 1e9, budget);
    if ((s.seen[key(nb, other(s.turn))] ?? 0) >= 2) v = Math.min(v, 0);
    v += (rng() - 0.5) * noise;
    if (v > bestV) (bestV = v), (best = m);
  }
  return best;
}

/* ------------------------------------------------------------------ module */

const colorFor = (s: DState, id: string): Color | null => (id === s.white ? 'w' : id === s.black ? 'b' : null);
const idOf = (s: DState, c: Color) => (c === 'w' ? s.white : s.black);

export const checkers: GameModule<DState, DAction, DView> = {
  id: 'checkers',
  minPlayers: 2,
  maxPlayers: 2,
  stallMs: 5 * 60_000,
  options: [
    {
      key: 'variant',
      label: 'opt.variant',
      choices: [
        { value: 'international', label: 'opt.international' },
        { value: 'canadian', label: 'opt.canadian' },
        { value: 'english', label: 'opt.english' },
      ],
      default: 'international',
    },
    { key: 'color', label: 'opt.color', choices: [{ value: 'random', label: 'opt.random' }, { value: 'host', label: 'opt.hostLight' }, { value: 'guest', label: 'opt.hostDark' }], default: 'random' },
    { key: 'level', label: 'opt.level', choices: [{ value: 1, label: 'opt.easy' }, { value: 2, label: 'opt.medium' }, { value: 3, label: 'opt.hard' }], default: 2 },
  ],
  setup(players: PlayerRef[], options, rng) {
    const [a, b] = [players[0]!.id, players[1]!.id];
    const hostLight = options.color === 'host' ? true : options.color === 'guest' ? false : rng() < 0.5;
    return makeState(hostLight ? a : b, hostLight ? b : a, (options.variant as Variant) ?? 'international', Number(options.level ?? 2));
  },
  apply(s, playerId, a) {
    if (s.end) return { ok: false, error: 'checkers.err.over' };
    const me = colorFor(s, playerId);
    if (!me) return { ok: false, error: 'err.notYourTurn' };
    if (a.t === 'resign') return { ok: true, state: { ...s, end: { reason: 'resign', winner: other(me) } } };
    if (a.t === 'offerDraw') {
      if (s.drawOffer) return { ok: false, error: 'checkers.err.offered' };
      return { ok: true, state: { ...s, drawOffer: me } };
    }
    if (a.t === 'answerDraw') {
      if (!s.drawOffer || s.drawOffer === me) return { ok: false, error: 'checkers.err.noOffer' };
      return { ok: true, state: a.accept ? { ...s, drawOffer: null, end: { reason: 'agreed', winner: null } } : { ...s, drawOffer: null } };
    }
    if (s.turn !== me) return { ok: false, error: 'err.notYourTurn' };
    const next = doMove(s, a.path);
    return next ? { ok: true, state: next } : { ok: false, error: 'checkers.err.illegal' };
  },
  view(s, playerId) {
    const you = playerId ? colorFor(s, playerId) : null;
    return {
      rules: s.rules,
      board: s.board,
      turn: s.turn,
      white: s.white,
      black: s.black,
      you,
      legal: !s.end && you === s.turn ? legalMoves(s.rules, s.board, s.turn) : [],
      history: s.history,
      drawOffer: s.drawOffer,
      end: s.end,
    };
  },
  activePlayers(s) {
    return s.end ? [] : [idOf(s, s.turn)];
  },
  result(s) {
    if (!s.end) return null;
    return { winners: s.end.winner ? [idOf(s, s.end.winner)] : [] };
  },
  bot(s, playerId, rng) {
    if (s.end) return null;
    const me = colorFor(s, playerId);
    if (!me) return null;
    if (s.drawOffer && s.drawOffer !== me) return { t: 'answerDraw', accept: evaluate(s.rules, s.board, me) < -150 };
    if (s.turn !== me) return null;
    const m = bestMove(s, rng);
    return m ? { t: 'move', path: m.path } : null;
  },
  onPlayerLeave(s, playerId) {
    const me = colorFor(s, playerId);
    if (!me || s.end) return s;
    return { ...s, end: { reason: 'left', winner: other(me) } };
  },
};
