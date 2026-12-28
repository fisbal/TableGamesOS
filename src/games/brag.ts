/**
 * What counts as a very good move in each game: the player's avatar then walks in and shows off.
 * Each rule only uses what the whole table sees, so a show never gives a hidden card away.
 * `memo` is empty at the start of a game and kept between moves, for feats that take several of them.
 * A rule answers true for the player who moved, or the id of another player whose feat it was.
 * A new game needs its rule here (src/games/brag.test.ts plays them and counts the shows).
 */
import { attacked, type CState as Chess } from './chess/logic';
import type { CState as Cascade } from './cascade/logic';
import type { DState as Checkers } from './checkers/logic';
import type { GState as Greedy } from './greedy/logic';
import type { LState as Lettra } from './lettra/logic';
import type { MState as Jokero } from './jokero/logic';
import { missionById } from './jokero/logic';
import type { OState as Finalo } from './finalo/logic';
import type { SState as Surpass } from './surpass/logic';
import type { TState as Trento } from './trento/logic';
import type { GState as Gribouille } from './gribouille/logic';
import type { CState as Chevaux } from './chevaux/logic';
import type { LState as Loto } from './loto/logic';
import type { KState as Klondike } from './klondike/logic';
import type { SState as Spider } from './spider/logic';
import type { BState as Blocks } from './blocks/logic';

export type Memo = Record<string, number>;
type Rule<S = any> = (now: S, before: S, by: string, memo: Memo) => boolean | string;
const rule = <S>(r: Rule<S>): Rule => r;

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };

export const BRAGS: Record<string, Rule> = {
  /** first to go out, an Eclipse of four cards or more, or a climb of six or more */
  surpass: rule<Surpass>((s, b, by) => {
    // with two players the round is over at once, and the next one already dealt
    if (!b.finished.length && (s.finished[0] === by || (s.lastRound !== b.lastRound && s.lastRound?.order[0] === by))) return true;
    const p = s.top !== b.top && s.top?.by === by ? s.top.shape : null;
    return !!p && ((p.kind === 'eclipse' && p.size >= 4) || (p.kind === 'climb' && p.size >= 6));
  }),
  /** a hard mission laid down, or the hand emptied */
  jokero: rule<Jokero>((s, b, by) => {
    if (s.lastRound !== b.lastRound && s.lastRound?.out === by) return true;
    const was = b.players.find((p) => p.id === by), is = s.players.find((p) => p.id === by);
    return !!was && !!is && is.done.length > was.done.length && missionById(is.done.at(-1)!).level === 3;
  }),
  /** a round won, a bluff uncovered, or six cards or more handed to someone */
  finalo: rule<Finalo>((s, _b, by) => s.ev.some((e) => (e.k === 'round' && e.winner === by) || (e.k === 'doubt' && e.by === by && e.ok)) || (s.pending?.by === by && s.pending.n >= 6)),
  /** four cards off the stock in a single turn */
  cascade: rule<Cascade>((s, b, by, memo) => {
    if (memo.turn !== b.turnCount) (memo.turn = b.turnCount), (memo.run = 0);
    if (s.lastMove?.kind !== 'play' || s.lastMove.from !== 'stock' || s.lastMove.playerId !== by) return false;
    memo.run = (memo.run ?? 0) + 1;
    return memo.run === 4;
  }),
  /** a turn that banks 1500 points, or 15% of a short game */
  greedy: rule<Greedy>((s, b, by) => s.lastEvent !== b.lastEvent && s.lastEvent?.kind === 'bank' && s.lastEvent.playerId === by && s.lastEvent.points >= Math.min(1500, s.rules.target * 0.15)),
  /** a turn of 40 points or more; using all seven tiles always is */
  lettra: rule<Lettra>((s, b, by) => {
    const m = s.history.at(-1);
    return s.history.length > b.history.length && m?.by === by && m.kind === 'play' && m.score >= 40;
  }),
  /** a rook or a queen won for something smaller or for nothing, or a new queen */
  chess: rule<Chess>((s, b) => {
    const m = s.history.at(-1);
    if (!m || s.history.length === b.history.length) return false;
    const mine = m.piece[0] as 'w' | 'b', kind = m.piece[1] as keyof typeof WORTH;
    const safe = !attacked(s.board, m.to, mine === 'w' ? 'b' : 'w');
    if (m.promo) return safe;
    const got = m.captured ? WORTH[m.captured[1] as keyof typeof WORTH] : 0;
    return got >= 5 && (safe ? got : got - WORTH[kind]) >= 4;
  }),
  /** three pieces or more taken at once, or a new king */
  checkers: rule<Checkers>((s, b) => {
    const m = s.history.at(-1);
    return !!m && s.history.length > b.history.length && (m.taken.length >= 3 || m.crowned);
  }),
  /** ten points or more taken in a single attack (somebody knocked out has a scene of their own) */
  trento: rule<Trento>(
    (s, b, by) =>
      (by === s.players[s.turn]?.id && (s.attack?.dealt ?? 0) >= 10 && (b.attack?.dealt ?? 0) < 10) ||
      (s.seq !== b.seq && s.ev.some((e) => e.k === 'gain' && e.who === by && (e.why === 'six' || e.why === 'straight' || e.why === 'jackpot'))),
  ),
  /** a drawing everybody recognised before a single letter was shown: the artist takes a bow */
  gribouille: rule<Gribouille>((s, b) => b.phase === 'draw' && s.phase === 'show' && s.why === 'all' && b.stage === 0 && s.players.length > 2 && s.artist),
  /** a horse brought home, or a rival caught after three quarters of its way */
  chevaux: rule<Chevaux>((s, b, by) => s.seq !== b.seq && s.ev.some((e) => (e.k === 'home' && e.by === by) || (e.k === 'hit' && e.by === by && e.from >= s.lap * 0.75))),
  /** two lines or a whole card, shouted first */
  loto: rule<Loto>((s, b, by) => s.seq !== b.seq && s.ev.some((e) => e.k === 'win' && e.win.id === by && e.win.stage >= 2)),

  /* one-player games */
  klondike: rule<Klondike>((s, b, _by, memo) => suitDone(s.core.found.filter((f) => f.length === 13).length, b.core.found.filter((f) => f.length === 13).length, memo)),
  spider: rule<Spider>((s, b, _by, memo) => suitDone(s.core.done.length, b.core.done.length, memo)),
  /** three lines or squares at once */
  blocks: rule<Blocks>((s, b) => s.moves > b.moves && s.cleared - b.cleared >= 3),
  // Sudoku and Mahjong are games of patience: the show waits for the end, on the podium
  sudoku: () => false,
  mahjong: () => false,
};

/** A finished suit counts once, even after an undo. */
function suitDone(now: number, before: number, memo: Memo) {
  if (now <= before || now <= (memo.best ?? 0)) return false;
  memo.best = now;
  return true;
}
