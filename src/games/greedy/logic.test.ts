import { describe, it, expect } from 'vitest';
import { greedy, scoreDice, hasScore, bestInRoll, rulesFrom, type GState } from './logic';
import { seeded } from '../../shared/rng';

describe('greedy scoring', () => {
  it('classic', () => {
    expect(scoreDice([1], 'classic')).toBe(100);
    expect(scoreDice([5], 'classic')).toBe(50);
    expect(scoreDice([1, 5], 'classic')).toBe(150);
    expect(scoreDice([2, 2, 2], 'classic')).toBe(200);
    expect(scoreDice([1, 1, 1], 'classic')).toBe(1000);
    expect(scoreDice([4, 4, 4, 4], 'classic')).toBe(800);
    expect(scoreDice([3, 3, 3, 3, 3, 3], 'classic')).toBe(2400);
    expect(scoreDice([1, 2, 3, 4, 5, 6], 'classic')).toBe(1500);
    expect(scoreDice([2, 2, 3, 3, 4, 4], 'classic')).toBe(750);
    expect(scoreDice([1, 1, 1, 1, 5], 'classic')).toBe(2050);
    expect(scoreDice([2], 'classic')).toBe(0);
    expect(scoreDice([1, 2], 'classic')).toBe(0); // every die must score
  });
  it('modern', () => {
    expect(scoreDice([4, 4, 4, 4], 'modern')).toBe(1000);
    expect(scoreDice([6, 6, 6, 6, 6], 'modern')).toBe(2000);
    expect(scoreDice([2, 2, 2, 2, 2, 2], 'modern')).toBe(3000);
    expect(scoreDice([2, 2, 3, 3, 4, 4], 'modern')).toBe(1500);
    expect(scoreDice([3, 3, 3, 6, 6, 6], 'modern')).toBe(2500);
    expect(scoreDice([3, 3, 3, 3, 6, 6], 'modern')).toBe(1500);
    expect(scoreDice([1, 1, 1, 1, 1, 1], 'modern')).toBe(3000);
  });
  it('five dice', () => {
    expect(scoreDice([1, 2, 3, 4, 5], 'five')).toBe(500);
    expect(scoreDice([2, 3, 4, 5, 6], 'five')).toBe(750);
    expect(scoreDice([6, 6, 6, 1, 5], 'five')).toBe(750);
  });
  it('bust detection and best pick', () => {
    expect(hasScore([2, 3, 4, 6, 6, 2], 'classic')).toBe(false);
    expect(hasScore([2, 3, 4, 6, 6, 4], 'classic')).toBe(false);
    expect(hasScore([2, 2, 3, 3, 4, 4], 'classic')).toBe(true);
    expect(hasScore([2, 3, 4, 6, 6], 'five')).toBe(false);
    expect(bestInRoll([1, 2, 2, 2, 3, 4], 'classic').score).toBe(300);
  });
  it('rule presets', () => {
    expect(rulesFrom({ variant: 'classic', target: 'auto', entry: 'auto', hot: 'on' })).toEqual({ variant: 'classic', dice: 6, target: 10000, entry: 500, hotDice: true });
    expect(rulesFrom({ variant: 'five', target: 'auto', entry: 'auto', hot: 'off' })).toEqual({ variant: 'five', dice: 5, target: 5000, entry: 0, hotDice: false });
  });
});

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));

describe('greedy turns', () => {
  const base = (): GState => ({
    rules: { variant: 'classic', dice: 6, target: 1000, entry: 500, hotDice: true },
    players: [{ id: 'a', score: 0, onBoard: false }, { id: 'b', score: 0, onBoard: true }],
    turn: 0, roll: [1, 1, 1, 5, 2, 3], kept: [], turnScore: 0, diceLeft: 6, phase: 'choose',
    finalFrom: null, winner: null, rollId: 1, lastEvent: null,
  });
  const rng = seeded(4);

  it('keep + bank, opening minimum, final round', () => {
    let r = greedy.apply(base(), 'a', { type: 'bank', keep: [3] }, rng);
    expect(r).toEqual({ ok: false, error: 'greedy.err.entry' });
    r = greedy.apply(base(), 'a', { type: 'bank', keep: [4] }, rng);
    expect(r).toEqual({ ok: false, error: 'greedy.err.noScore' });
    r = greedy.apply(base(), 'a', { type: 'bank', keep: [0, 1, 2, 3] }, rng);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.players[0].score).toBe(1050);
    expect(r.state.finalFrom).toBe(0);
    expect(r.state.turn).toBe(1);
    // b gets a last turn, then the game ends
    const s2 = { ...r.state, phase: 'choose' as const, roll: [5, 2, 3, 4, 6, 6] };
    const r2 = greedy.apply(s2, 'b', { type: 'bank', keep: [0] }, rng);
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.winner).toEqual(['a']);
  });

  it('hot dice gives all six back', () => {
    const s = { ...base(), roll: [1, 1, 1, 5, 5, 1] };
    s.players[0].onBoard = true;
    const r = greedy.apply(s, 'a', { type: 'roll', keep: [0, 1, 2, 3, 4, 5] }, rng);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.turnScore).toBe(2100);
    expect(r.state.kept.length).toBe(1);
  });

  it('out of turn is refused', () => {
    expect(greedy.apply(base(), 'b', { type: 'roll' }, rng).ok).toBe(false);
  });

  it.each(['classic', 'modern', 'five'])('bots finish %s games for 1..10 players', (variant) => {
    for (let n = 1; n <= 10; n++) {
      const r = seeded(n * 7);
      let s = greedy.setup(players(n), { variant, target: 3000, entry: 'auto', hot: 'on' }, r);
      let guard = 0;
      while (!s.winner && guard++ < 50000) {
        const id = s.players[s.turn].id;
        let res;
        if (s.phase === 'start') res = greedy.apply(s, id, { type: 'roll' }, r);
        else if (s.phase === 'choose') {
          const best = bestInRoll(s.roll, s.rules.variant);
          const pl = s.players[s.turn];
          const enough = s.turnScore + best.score >= (pl.onBoard ? 300 : s.rules.entry);
          res = greedy.apply(s, id, { type: enough ? 'bank' : 'roll', keep: best.pick }, r);
        } else res = greedy.apply(s, id, { type: 'roll' }, r);
        if (!res.ok) throw new Error(res.error + ' ' + JSON.stringify(s));
        s = res.state;
      }
      expect(s.winner?.length).toBeGreaterThan(0);
    }
  });
});

describe('Greedy: dice that change', () => {
  it('good turns earn stars, and golden dice sometimes bring one more', () => {
    const base = greedy.setup([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { entry: 0 }, () => 0);
    const bank = (luck: number) => {
      const s = { ...structuredClone(base), phase: 'kept' as const, turnScore: 750, diceLeft: 3 };
      s.players[1]!.stars = 99;
      const r = greedy.apply(s, 'a', { type: 'bank' }, () => luck);
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    expect(bank(0).players[0]!.stars).toBe(2);
    expect(bank(0).diceLeft).toBe(7);
    expect(bank(0.9).diceLeft).toBe(6);
  });
});
