import { describe, it, expect } from 'vitest';
import { LAST, columnOf, loto, makeCards, missing, numbersOf, type LAction, type LState } from './logic';
import { seeded } from '../../shared/rng';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
const start = (n: number, o: Record<string, string | number> = {}, seed = 1) => {
  const rng = seeded(seed);
  return { rng, s: loto.setup(people(n), o, rng) };
};
const act = (s: LState, id: string, a: LAction, rng = seeded(9)) => {
  const r = loto.apply(s, id, a, rng);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const err = (s: LState, id: string, a: LAction) => {
  const r = loto.apply(s, id, a, seeded(9));
  return r.ok ? null : r.error;
};
const go = (s: LState) => s.players.reduce((x, p) => act(x, p.id, { t: 'ready' }), s);
/** A game where these numbers were called and everybody covered theirs. */
const called = (s: LState, nums: number[]): LState => ({ ...s, drawn: nums, players: s.players.map((p) => ({ ...p, marks: p.cards.flatMap(numbersOf).filter((n) => nums.includes(n)) })) });
const row = (s: LState, p: number, card: number, r: number) => s.players[p]!.cards[card]![r]!.filter(Boolean);

describe('cards', () => {
  it('are real loto cards, and a player never has a number twice', () => {
    const rng = seeded(4);
    const seen = new Set<number>();
    for (let k = 0; k < 400; k++) {
      const cards = makeCards(1 + (k % 3), rng);
      const all = cards.flatMap(numbersOf);
      expect(new Set(all).size).toBe(all.length);
      for (const c of cards) {
        expect(c.map((r) => r.filter(Boolean).length)).toEqual([5, 5, 5]);
        for (let col = 0; col < 9; col++) {
          const nums = c.map((r) => r[col]!).filter(Boolean);
          expect(nums.length).toBeGreaterThan(0);
          expect(nums).toEqual(nums.slice().sort((a, b) => a - b));
          for (const n of nums) expect(columnOf(n)).toBe(col), seen.add(n);
        }
      }
    }
    expect(seen.size).toBe(LAST);
  });
  it('can be changed until you are ready', () => {
    let { s } = start(2);
    const before = s.players[0]!.cards;
    s = act(s, 'p0', { t: 'swap', card: 0 });
    expect(s.players[0]!.cards[0]).not.toEqual(before[0]);
    expect(s.players[0]!.cards[1]).toEqual(before[1]);
    expect(new Set(s.players[0]!.cards.flatMap(numbersOf)).size).toBe(30);
    s = act(s, 'p0', { t: 'ready' });
    expect(err(s, 'p0', { t: 'swap', card: 0 })).toBe('err.badMove');
    expect(err(s, 'p0', { t: 'draw', n: 0 })).toBe('err.badMove');
  });
});

describe('play', () => {
  it('only the caller draws, once per number, and never the same number twice', () => {
    let s = go(start(3).s);
    expect(err(s, 'p1', { t: 'draw', n: 0 })).toBe('err.notYourTurn');
    s = act(s, 'p0', { t: 'draw', n: 0 });
    expect(err(s, 'p0', { t: 'draw', n: 0 })).toBe('err.badMove');
    const rng = seeded(2);
    while (s.drawn.length < LAST) s = act(s, 'p0', { t: 'draw', n: s.drawn.length }, rng);
    expect(new Set(s.drawn).size).toBe(LAST);
  });
  it('the bag goes round when everyone draws in turn', () => {
    let s = go(start(3, { pace: 'turn' }).s);
    s = act(s, 'p0', { t: 'draw', n: 0 });
    expect(err(s, 'p0', { t: 'draw', n: 1 })).toBe('err.notYourTurn');
    s = act(act(s, 'p1', { t: 'draw', n: 1 }), 'p2', { t: 'draw', n: 2 });
    expect(s.caller).toBe('p0');
  });
  it('a token needs a called number that is on your card', () => {
    let s = go(start(2).s);
    const [a, b] = row(s, 0, 0, 0) as [number, number];
    s = { ...s, drawn: [a] };
    expect(err(s, 'p0', { t: 'mark', n: b })).toBe('loto.err.notCalled');
    s = act(s, 'p0', { t: 'mark', n: a });
    expect(err(s, 'p0', { t: 'mark', n: a })).toBe('err.badMove');
    const other = Array.from({ length: 90 }, (_, i) => i + 1).find((n) => !s.players[0]!.cards.flatMap(numbersOf).includes(n))!;
    expect(err({ ...s, drawn: [a, other] }, 'p0', { t: 'mark', n: other })).toBe('err.badMove');
  });
  it('line, then two lines on the same card, then the card', () => {
    let s = go(start(2, {}, 5).s);
    expect(err(s, 'p0', { t: 'shout' })).toBe('loto.err.notYet');
    s = called(s, row(s, 0, 0, 0));
    s = act(s, 'p0', { t: 'shout' });
    expect(s.players[0]!.score).toBe(10);
    expect(err(s, 'p0', { t: 'shout' })).toBe('loto.err.notYet');
    s = act(s, 'p0', { t: 'draw', n: s.drawn.length });
    expect(s.at).toBe(1);
    // a line on each card is not two lines
    s = called(s, [...row(s, 0, 0, 0), ...row(s, 0, 1, 0)]);
    expect(err(s, 'p0', { t: 'shout' })).toBe('loto.err.notYet');
    s = called(s, [...row(s, 0, 0, 0), ...row(s, 0, 0, 2)]);
    s = act(s, 'p0', { t: 'shout' });
    expect(s.wins.at(-1)).toMatchObject({ stage: 2, points: 20, rows: [0, 2] });
    s = act(s, 'p0', { t: 'draw', n: s.drawn.length });
    s = called(s, numbersOf(s.players[1]!.cards[1]!));
    s = act(s, 'p1', { t: 'shout' });
    expect(loto.result(s)).toBeNull(); // others may have it on the same number
    s = act(s, 'p0', { t: 'draw', n: s.drawn.length });
    expect(loto.result(s)).toEqual({ winners: ['p1'] });
    expect((loto.view(s, 'p0') as any).standings.map((x: any) => x.score)).toEqual([40, 30]);
  });
  it('everyone who completes it on the same number wins it; one number later is too late', () => {
    let s = go(start(3, { prizes: 'line', rounds: 3 }).s);
    s = called(s, [0, 1, 2].flatMap((i) => row(s, i, 0, 0)));
    s = act(act(s, 'p2', { t: 'shout' }), 'p0', { t: 'shout' });
    expect(s.players.map((p) => p.score)).toEqual([10, 0, 10]);
    s = act(s, 'p0', { t: 'draw', n: s.drawn.length });
    expect([s.round, s.phase, s.players[1]!.score, s.drawn.length]).toEqual([2, 'ready', 0, 0]);
  });
  it('a missed number can still be covered later', () => {
    let s = go(start(2).s);
    const nums = row(s, 1, 0, 1);
    s = called(s, nums);
    s.players[1]!.marks = nums.slice(1);
    expect(loto.view(s, 'p1').can).toBe(false);
    s = act({ ...s, drawn: [...nums, 90].filter((n, i, a) => a.indexOf(n) === i) }, 'p1', { t: 'mark', n: nums[0]! });
    expect(loto.view(s, 'p1').can).toBe(true);
  });
  it('when the bag is empty, the cards are checked', () => {
    let s = go(start(3).s);
    const rng = seeded(8);
    let steps = 0;
    while (!loto.result(s) && steps++ < 200) s = act(s, 'p0', { t: 'draw', n: s.drawn.length }, rng);
    expect(s.over).toBe(true);
    expect(s.wins.length).toBeGreaterThanOrEqual(3);
  });
  it('tokens place themselves when the table wants it', () => {
    let s = go(start(4, { tokens: 'auto' }).s);
    const rng = seeded(3);
    for (let i = 0; i < 40; i++) s = act(s, 'p0', { t: 'draw', n: i }, rng);
    for (const p of s.players) expect(p.marks.length).toBe(p.cards.flatMap(numbersOf).filter((n) => s.drawn.includes(n)).length);
  });
  it('pause holds the bag', () => {
    let s = act(go(start(2).s), 'p1', { t: 'pause', on: true });
    expect(err(s, 'p0', { t: 'draw', n: 0 })).toBe('loto.err.paused');
    s = act(s, 'p0', { t: 'pause', on: false });
    expect(err(s, 'p0', { t: 'draw', n: 0 })).toBeNull();
  });
  it('never changes the state it was given', () => {
    const { s, rng } = start(3);
    const freeze = (o: any): any => (Object.values(o).forEach((v) => v && typeof v === 'object' && freeze(v)), Object.freeze(o));
    let x = freeze(s);
    for (let i = 0; i < 400 && !loto.result(x); i++) {
      const who = loto.activePlayers(x)[0]!;
      const r = loto.apply(x, who, loto.bot!(x, who, rng)!, rng);
      if (!r.ok) throw new Error(r.error);
      x = freeze(r.state);
    }
    expect(loto.result(x)).toBeTruthy();
  });
});

describe('whole games', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])('%i robots', (n) => {
    for (const o of [{}, { pace: 'turn', cards: 1 }, { cards: 3, rounds: 3, tokens: 'auto' }, { prizes: 'full' }] as Record<string, string | number>[]) {
      const rng = seeded(n);
      let s = loto.setup(people(n), o, rng);
      for (let i = 0; i < 6000 && !loto.result(s); i++) {
        const who = loto.activePlayers(s)[0]!;
        s = act(s, who, loto.bot!(s, who, rng)!, rng);
        for (const p of s.players) expect(p.marks.every((m) => s.drawn.includes(m))).toBe(true);
      }
      const w = loto.result(s)!.winners;
      const best = Math.max(...s.players.map((p) => p.score));
      expect(w).toEqual(s.players.filter((p) => p.score === best).map((p) => p.id));
      expect(best).toBeGreaterThan(0);
    }
  });
  it('tells how many tokens are missing', () => {
    const c = [[1, 0, 20, 30, 40, 50, 0, 0, 0], [0, 10, 21, 0, 41, 0, 60, 70, 0], [2, 11, 0, 31, 0, 0, 0, 71, 80]];
    const has = (n: number) => [1, 20, 30, 40, 10].includes(n);
    expect([1, 2, 3].map((k) => missing(c, has, k as 1))).toEqual([1, 5, 10]);
  });
});
