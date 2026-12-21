import { describe, expect, it } from 'vitest';
import { chess, legalMoves, play, boardFromFen, makeState, doMove, sqOf, type CState } from './logic';
import { seeded } from '../../shared/rng';

type P = Parameters<typeof legalMoves>[0];
function perft(p: P, d: number): number {
  if (d === 0) return 1;
  let n = 0;
  for (const m of legalMoves(p)) n += perft(play(p, m).pos, d - 1);
  return n;
}
const fenPos = (fen: string): P => {
  const [, turn, castling, ep] = fen.split(' ');
  return { board: boardFromFen(fen), turn: turn as 'w' | 'b', castling: castling === '-' ? '' : castling!, ep: ep && ep !== '-' ? sqOf(ep) : null };
};
const mv = (s: CState, uci: string) => {
  const n = doMove(s, { from: sqOf(uci.slice(0, 2)), to: sqOf(uci.slice(2, 4)), promo: (uci[4] as any) || undefined });
  if (!n) throw new Error('illegal ' + uci);
  return n;
};

describe('chess move generation (perft, known counts)', () => {
  it('start position', () => {
    const p = fenPos('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
    expect(perft(p, 1)).toBe(20);
    expect(perft(p, 2)).toBe(400);
    expect(perft(p, 3)).toBe(8902);
  });
  it('"Kiwipete" (castling, en passant, promotions, pins)', () => {
    const p = fenPos('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -');
    expect(perft(p, 1)).toBe(48);
    expect(perft(p, 2)).toBe(2039);
    expect(perft(p, 3)).toBe(97862);
  });
  it('position 3 (en passant edge cases)', () => {
    const p = fenPos('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -');
    expect(perft(p, 1)).toBe(14);
    expect(perft(p, 2)).toBe(191);
    expect(perft(p, 3)).toBe(2812);
    expect(perft(p, 4)).toBe(43238);
  });
  it('position 4 (promotions and checks)', () => {
    const p = fenPos('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -');
    expect(perft(p, 1)).toBe(6);
    expect(perft(p, 2)).toBe(264);
    expect(perft(p, 3)).toBe(9467);
  });
});

describe('chess game', () => {
  it("fool's mate ends the game with SAN notation", () => {
    let s = makeState('w1', 'b1');
    for (const m of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) s = mv(s, m);
    expect(s.end).toEqual({ reason: 'mate', winner: 'b' });
    expect(s.history.map((h) => h.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(chess.result(s)).toEqual({ winners: ['b1'] });
  });
  it('castling, en passant and promotion', () => {
    let s = makeState('w', 'b', 2, boardFromFen('r3k2r/1P6/8/3pP3/8/8/8/R3K2R'), 'w', 'KQkq');
    s = { ...s, ep: sqOf('d6') };
    const ep = mv(s, 'e5d6');
    expect(ep.board[sqOf('d5')]).toBeNull();
    expect(ep.history[0]!.ep).toBe(true);
    const oo = mv(s, 'e1g1');
    expect(oo.board[sqOf('f1')]).toBe('wr');
    expect(oo.history[0]!.san).toBe('O-O');
    const promo = mv(s, 'b7a8n');
    expect(promo.board[sqOf('a8')]).toBe('wn');
    expect(promo.castling).toBe('KQk');
  });
  it('stalemate and threefold repetition are draws', () => {
    let s = makeState('w', 'b', 2, boardFromFen('7k/8/5Q2/8/8/8/8/K7'), 'w', '');
    s = mv(s, 'f6f7');
    expect(s.end).toEqual({ reason: 'stalemate', winner: null });
    s = makeState('w', 'b');
    for (const m of ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']) s = mv(s, m);
    expect(s.end).toEqual({ reason: 'repetition', winner: null });
    expect(chess.result(s)).toEqual({ winners: [] });
  });
  it('rejects illegal moves and moving out of turn', () => {
    const s = chess.setup([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { color: 'host', level: 1 }, seeded(1));
    expect(chess.apply(s, 'b', { t: 'move', from: sqOf('e7'), to: sqOf('e5') }, seeded(1)).ok).toBe(false);
    expect(chess.apply(s, 'a', { t: 'move', from: sqOf('e2'), to: sqOf('e5') }, seeded(1)).ok).toBe(false);
    expect(chess.apply(s, 'a', { t: 'move', from: sqOf('e2'), to: sqOf('e4') }, seeded(1)).ok).toBe(true);
    expect(chess.view(s, 'b').legal).toEqual([]);
    expect(chess.view(s, 'a').legal.length).toBe(20);
  });
  it('robot finds mate in one', () => {
    const s = makeState('w', 'b', 1, boardFromFen('6k1/5ppp/8/8/8/8/8/R5K1'), 'w', '');
    const a = chess.bot!(s, 'w', seeded(3));
    expect(a).toMatchObject({ t: 'move', from: sqOf('a1'), to: sqOf('a8') });
  });
  it('robot vs robot games always finish', () => {
    for (const seed of [1, 2]) {
      const rng = seeded(seed);
      let s = chess.setup([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { color: 'random', level: 1 }, rng);
      for (let i = 0; i < 600 && !chess.result(s); i++) {
        const who = chess.activePlayers(s)[0]!;
        const r = chess.apply(s, who, chess.bot!(s, who, rng)!, rng);
        expect(r.ok).toBe(true);
        if (r.ok) s = r.state;
      }
      if (!chess.result(s)) s = chess.apply(s, s.white, { t: 'resign' }, rng).ok ? (chess.apply(s, s.white, { t: 'resign' }, rng) as any).state : s;
      expect(chess.result(s)).not.toBeNull();
    }
  }, 60000);
});
