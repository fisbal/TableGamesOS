import { describe, it, expect } from 'vitest';
import { cascade, buildDeck, STAR, type CState, type CAction } from './logic';
import { seeded } from '../../shared/rng';

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
const total = (s: CState) =>
  s.draw.length + s.recycle.length + s.ladders.flat().length +
  s.players.reduce((a, p) => a + p.stock.length + p.hand.length + p.discards.flat().length, 0);

describe('cascade setup', () => {
  it('deck has 144 numbers + 18 stars', () => {
    const d = buildDeck(1);
    expect(d.length).toBe(162);
    expect(d.filter((c) => c === STAR).length).toBe(18);
  });
  it.each([2, 4, 5, 6, 7, 10])('deals %i players', (n) => {
    const s = cascade.setup(players(n), { stock: 'auto' }, seeded(n));
    const expected = n <= 4 ? 30 : 20;
    s.players.forEach((p) => expect(p.stock.length).toBe(expected));
    expect(s.players[s.turn].hand.length).toBe(5);
    expect(s.draw.length).toBeGreaterThan(30);
    expect(total(s) % 162).toBe(0);
  });
});

function fixture(): CState {
  return {
    players: [
      { id: 'a', stock: [5, 1], hand: [2, 3, STAR, 9, 9], discards: [[4], [], [], []] },
      { id: 'b', stock: [7, 7], hand: [], discards: [[], [], [], []] },
    ],
    ladders: [[], [], [], []],
    draw: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    recycle: [],
    turn: 0,
    winner: null,
    turnCount: 1,
    lastMove: null,
  };
}
const rng = seeded(1);
const act = (s: CState, who: string, a: CAction) => {
  const r = cascade.apply(s, who, a, rng);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe('cascade rules', () => {
  it('rejects moves out of turn and wrong numbers', () => {
    const s = fixture();
    expect(cascade.apply(s, 'b', { type: 'pass' }, rng)).toEqual({ ok: false, error: 'err.notYourTurn' });
    expect(cascade.apply(s, 'a', { type: 'play', from: { kind: 'hand', index: 0 }, ladder: 0 }, rng)).toEqual({ ok: false, error: 'err.cantPlace' });
  });

  it('plays a sequence from stock, hand, star and discard without mutating', () => {
    const s0 = fixture();
    let s = act(s0, 'a', { type: 'play', from: { kind: 'stock' }, ladder: 0 }); // 1
    expect(s0.players[0].stock).toEqual([5, 1]);
    s = act(s, 'a', { type: 'play', from: { kind: 'hand', index: 0 }, ladder: 0 }); // 2
    s = act(s, 'a', { type: 'play', from: { kind: 'hand', index: 0 }, ladder: 0 }); // 3
    s = act(s, 'a', { type: 'play', from: { kind: 'discard', pile: 0 }, ladder: 0 }); // 4
    s = act(s, 'a', { type: 'play', from: { kind: 'stock' }, ladder: 0 }); // 5 -> stock empty -> win
    expect(s.winner).toBe('a');
    expect(cascade.result(s)).toEqual({ winners: ['a'] });
  });

  it('star is wild and a full ladder is cleared to recycle', () => {
    const s0 = fixture();
    s0.ladders[1] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const s = act(s0, 'a', { type: 'play', from: { kind: 'hand', index: 2 }, ladder: 1 });
    expect(s.ladders[1]).toEqual([]);
    expect(s.recycle.length).toBe(12);
    expect(s.lastMove?.cleared).toBe(true);
  });

  it('discarding ends the turn and refills the next hand', () => {
    const s = act(fixture(), 'a', { type: 'discard', index: 3, pile: 2 });
    expect(s.players[0].discards[2]).toEqual([9]);
    expect(s.turn).toBe(1);
    expect(s.players[1].hand.length).toBe(5);
  });

  it('empty hand mid-turn draws 5 more', () => {
    const s0 = fixture();
    s0.players[0].hand = [STAR];
    const s = act(s0, 'a', { type: 'play', from: { kind: 'hand', index: 0 }, ladder: 3 });
    expect(s.players[0].hand.length).toBe(5);
  });

  it('view hides other hands and stocks', () => {
    const v = cascade.view(fixture(), 'b');
    expect(v.me?.hand).toEqual([]);
    expect(JSON.stringify(v.players[0])).not.toContain('"hand"');
    expect(v.players[0].stockTop).toBe(1);
    expect(v.ladders[0].next).toBe(1);
  });

  it('a player leaving hands the turn on and ends a 2-player game', () => {
    const s = cascade.onPlayerLeave!(fixture(), 'a', rng);
    expect(s.winner).toBe('b');
  });

  it('random bots finish full games for 2..10 players and conserve cards', () => {
    for (let n = 2; n <= 10; n++) {
      const r = seeded(100 + n);
      let s = cascade.setup(players(n), { stock: 10 }, r);
      const cards = total(s);
      let guard = 0;
      while (!s.winner && guard++ < 20000) {
        const p = s.players[s.turn];
        let moved = false;
        const sources = [
          { kind: 'stock' as const },
          ...p.discards.map((_, pile) => ({ kind: 'discard' as const, pile })),
          ...p.hand.map((_, index) => ({ kind: 'hand' as const, index })),
        ];
        outer: for (const from of sources)
          for (let l = 0; l < 4; l++) {
            const res = cascade.apply(s, p.id, { type: 'play', from, ladder: l }, r);
            if (res.ok) { s = res.state; moved = true; break outer; }
          }
        if (!moved) {
          const res = p.hand.length
            ? cascade.apply(s, p.id, { type: 'discard', index: 0, pile: Math.floor(r() * 4) }, r)
            : cascade.apply(s, p.id, { type: 'pass' }, r);
          if (!res.ok) throw new Error(res.error);
          s = res.state;
        }
        expect(total(s)).toBe(cards);
      }
      expect(s.winner).not.toBeNull();
    }
  });
});
