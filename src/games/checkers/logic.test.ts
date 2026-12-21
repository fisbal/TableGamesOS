import { describe, expect, it } from 'vitest';
import { checkers, legalMoves, applyMove, rulesFor, startBoard, makeState, doMove, type DPiece, type Rules, type Color } from './logic';
import { seeded } from '../../shared/rng';

function perft(r: Rules, b: (DPiece | null)[], c: Color, d: number): number {
  if (d === 0) return 1;
  let n = 0;
  for (const m of legalMoves(r, b, c)) n += perft(r, applyMove(r, b, m).board, c === 'w' ? 'b' : 'w', d - 1);
  return n;
}
/** Board from rows written top (far row) to bottom, '.' empty, w/b men, W/B kings. */
function board(n: number, rows: string[]): (DPiece | null)[] {
  const b: (DPiece | null)[] = Array(n * n).fill(null);
  rows.forEach((line, i) => {
    const row = n - 1 - i;
    [...line.replace(/ /g, '')].forEach((ch, col) => {
      if (ch === '.') return;
      b[row * n + col] = (ch.toLowerCase() + (ch === ch.toUpperCase() ? 'k' : 'm')) as DPiece;
    });
  });
  return b;
}
const sq = (n: number, row: number, col: number) => row * n + col;

describe('checkers move generation (perft, known counts)', () => {
  it('English 8×8 from the start', () => {
    const r = rulesFor('english');
    const b = startBoard(r);
    expect([1, 2, 3, 4, 5].map((d) => perft(r, b, 'b', d))).toEqual([7, 49, 302, 1469, 7361]);
  });
  it('International 10×10 from the start', () => {
    const r = rulesFor('international');
    const b = startBoard(r);
    expect([1, 2, 3, 4].map((d) => perft(r, b, 'w', d))).toEqual([9, 81, 658, 4265]);
  });
  it('Canadian 12×12 starts with 30 men each', () => {
    const b = startBoard(rulesFor('canadian'));
    expect(b.filter((p) => p === 'wm').length).toBe(30);
    expect(b.filter((p) => p === 'bm').length).toBe(30);
  });
});

const place = (n: number, pieces: [number, number, DPiece][]) => {
  const b: (DPiece | null)[] = Array(n * n).fill(null);
  for (const [row, col, p] of pieces) b[row * n + col] = p;
  return b;
};

describe('capture rules', () => {
  it('international: men capture backward, and the longest capture is compulsory', () => {
    const r = rulesFor('international');
    const b = place(10, [[4, 4, 'wm'], [3, 5, 'bm'], [5, 3, 'bm'], [7, 3, 'bm']]);
    expect(legalMoves(r, b, 'w')).toEqual([{ path: [sq(10, 4, 4), sq(10, 6, 2), sq(10, 8, 4)], taken: [sq(10, 5, 3), sq(10, 7, 3)] }]);
    // with only the piece behind, the man takes backward
    const back = place(10, [[4, 4, 'wm'], [3, 5, 'bm']]);
    expect(legalMoves(r, back, 'w')).toEqual([{ path: [sq(10, 4, 4), sq(10, 2, 6)], taken: [sq(10, 3, 5)] }]);
  });
  it('english: men only capture forward, and crowning ends the move', () => {
    const r = rulesFor('english');
    const back = place(8, [[5, 5, 'bm'], [6, 4, 'wm']]);
    expect(legalMoves(r, back, 'b').every((m) => m.taken.length === 0)).toBe(true);
    const crown = place(8, [[5, 1, 'wm'], [6, 2, 'bm'], [6, 4, 'bm']]);
    expect(legalMoves(r, crown, 'w')).toEqual([{ path: [sq(8, 5, 1), sq(8, 7, 3)], taken: [sq(8, 6, 2)] }]);
  });
  it('international: a flying king captures from afar and may land on any square beyond', () => {
    const r = rulesFor('international');
    const ms = legalMoves(r, place(10, [[0, 0, 'wk'], [4, 4, 'bm']]), 'w');
    expect(ms.map((m) => m.path[1])).toEqual([55, 66, 77, 88, 99]);
    expect(ms.every((m) => m.taken[0] === sq(10, 4, 4))).toBe(true);
  });
  it('a captured piece cannot be jumped twice', () => {
    const r = rulesFor('international');
    const b = place(10, [[3, 3, 'wk'], [4, 4, 'bm'], [6, 4, 'bm'], [6, 6, 'bm'], [4, 2, 'bm']]);
    for (const m of legalMoves(r, b, 'w')) expect(new Set(m.taken).size).toBe(m.taken.length);
  });
});

describe('checkers game', () => {
  it('a side with no moves loses; crowning works', () => {
    let s = makeState('L', 'D', 'english', 1, board(8, ['........', '..b.....', '...w....', '........', '........', '........', '........', '........']), 'w');
    s = doMove(s, [sq(8, 5, 3), sq(8, 7, 1)])!;
    expect(s.board[sq(8, 7, 1)]).toBe('wk');
    expect(s.end).toEqual({ reason: 'noMoves', winner: 'w' });
    expect(checkers.result(s)).toEqual({ winners: ['L'] });
  });
  it('robot vs robot finishes in every rule set', () => {
    for (const variant of ['english', 'international', 'canadian'] as const) {
      const rng = seeded(variant.length);
      let s = checkers.setup([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { variant, color: 'random', level: 1 }, rng);
      for (let i = 0; i < 800 && !checkers.result(s); i++) {
        const who = checkers.activePlayers(s)[0]!;
        const r = checkers.apply(s, who, checkers.bot!(s, who, rng)!, rng);
        expect(r.ok).toBe(true);
        if (r.ok) s = r.state;
      }
      expect(checkers.result(s)).not.toBeNull();
    }
  }, 60000);
  it('hides nothing but only the side to move gets legal moves', () => {
    const s = checkers.setup([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { variant: 'international', color: 'host', level: 2 }, seeded(1));
    expect(checkers.view(s, 'a').legal.length).toBe(9);
    expect(checkers.view(s, 'b').legal.length).toBe(0);
    expect(checkers.apply(s, 'b', { t: 'move', path: [sq(10, 6, 0), sq(10, 5, 1)] }, seeded(1)).ok).toBe(false);
  });
});
