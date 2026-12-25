import { describe, expect, it } from 'vitest';
import { seeded } from '../../shared/rng';
import { DECK, FOUR, PAUSE, PRISM, TURN, TWO, cardOf as C, colourOf, finalo, kindOf, playable, type OAction, type OState } from './logic';

const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
const [CORAL, AMBER, LAGOON, VIOLET] = [0, 1, 2, 3];
const rng = seeded(5);

/** A table with known hands; p0 to play on a coral 5. */
function table(hands: number[][], extra: Partial<OState> = {}): OState {
  const s = finalo.setup(ids(hands.length), {}, seeded(1));
  const used = new Set([...hands.flat(), C(CORAL, 5)]);
  return {
    ...s,
    players: hands.map((hand, i) => ({ id: 'p' + i, hand, score: 0, called: false })),
    pile: [C(CORAL, 5)], colour: CORAL, turn: 0,
    draw: Array.from({ length: DECK }, (_, i) => i).filter((c) => !used.has(c)),
    ...extra,
  };
}
const does = (s: OState, id: string, a: OAction) => {
  const r = finalo.apply(s, id, a, rng);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const fails = (s: OState, id: string, a: OAction) => {
  const r = finalo.apply(s, id, a, rng);
  return r.ok ? null : r.error;
};
const cards = (s: OState) => [...s.draw, ...s.pile, ...s.players.flatMap((p) => p.hand)];
const n = (s: OState, i: number) => s.players[i]!.hand.length;
const Z = [C(LAGOON, 1), C(LAGOON, 2), C(LAGOON, 3)]; // filler that does not match coral 5
const Y = [C(VIOLET, 1), C(VIOLET, 2), C(VIOLET, 3)];
const X = [C(AMBER, 1), C(AMBER, 2), C(AMBER, 3)];

describe('Finalo: rules', () => {
  it('has 108 cards: 19 numbers and 6 actions per colour, 8 Prisms', () => {
    const all = Array.from({ length: DECK }, (_, i) => i);
    for (let c = 0; c < 4; c++) {
      const of = all.filter((x) => colourOf(x) === c).map(kindOf);
      expect(of.filter((k) => k <= 9)).toHaveLength(19);
      for (const k of [PAUSE, TURN, TWO]) expect(of.filter((x) => x === k)).toHaveLength(2);
    }
    expect(all.filter((c) => kindOf(c) === PRISM)).toHaveLength(4);
    expect(all.filter((c) => kindOf(c) === FOUR)).toHaveLength(4);
    for (let c = 0; c < 4; c++) for (let k = 0; k <= TWO; k++) expect([colourOf(C(c, k)), kindOf(C(c, k))]).toEqual([c, k]);
  });
  it('matches colour or symbol; nobody plays out of turn', () => {
    const s = table([[C(CORAL, 9), C(AMBER, 5), C(LAGOON, 8), C(0, PRISM)], Z, Y]);
    expect(playable(s)).toEqual([C(CORAL, 9), C(AMBER, 5), C(0, PRISM)]);
    expect(fails(s, 'p0', { t: 'play', card: C(LAGOON, 8) })).toBe('finalo.err.match');
    expect(fails(s, 'p1', { t: 'draw' })).toBe('err.notYourTurn');
    expect(fails(s, 'p0', { t: 'play', card: C(0, PRISM) })).toBe('finalo.err.colour');
    const t = does(s, 'p0', { t: 'play', card: C(0, PRISM), colour: VIOLET });
    expect([t.colour, t.turn]).toEqual([VIOLET, 1]);
    expect(s.pile).toHaveLength(1); // the old state is untouched
  });
  it('Pause skips, U-turn reverses, +2 draws and skips', () => {
    const h = [C(CORAL, PAUSE), C(CORAL, TURN), C(CORAL, TWO), C(CORAL, 1)];
    const s = table([h, Z, Y, X]);
    expect(does(s, 'p0', { t: 'play', card: h[0]! }).turn).toBe(2);
    const t = does(s, 'p0', { t: 'play', card: h[1]! });
    expect([t.turn, t.dir]).toEqual([3, -1]);
    const u = does(s, 'p0', { t: 'play', card: h[2]! });
    expect([u.turn, n(u, 1)]).toEqual([2, 5]);
  });
  it('with two players a U-turn and a Pause both give another turn', () => {
    const h = [C(CORAL, PAUSE), C(CORAL, TURN), C(CORAL, 1)];
    expect(does(table([h, Z]), 'p0', { t: 'play', card: h[0]! }).turn).toBe(0);
    expect(does(table([h, Z]), 'p0', { t: 'play', card: h[1]! }).turn).toBe(0);
  });
  it('a drawn card can be played or kept, no other', () => {
    const s = table([[C(CORAL, 9), ...Z], Y], { draw: [C(AMBER, 9), C(CORAL, 2)] });
    const t = does(s, 'p0', { t: 'draw' });
    expect([t.step, t.drawn, t.turn]).toEqual(['drawn', C(CORAL, 2), 0]);
    expect(fails(t, 'p0', { t: 'play', card: C(CORAL, 9) })).toBe('finalo.err.drawn');
    expect(does(t, 'p0', { t: 'keep' }).turn).toBe(1);
    expect(finalo.view(t, 'p1').drawn).toBeNull();
    // a card that does not fit ends the turn
    expect(does(table([Z, Y], { draw: [C(AMBER, 9)] }), 'p0', { t: 'draw' }).turn).toBe(1);
  });
  it('draws until a card fits when the table wants it', () => {
    const s = table([Z, Y], { until: true, draw: [C(CORAL, 2), C(AMBER, 9), C(AMBER, 8)] });
    const t = does(s, 'p0', { t: 'draw' });
    expect([n(t, 0), t.step]).toEqual([6, 'drawn']);
  });
  it('Prism +4: take it, or doubt it', () => {
    const honest = table([[C(0, FOUR), ...Z], Y, X]);
    const h = does(honest, 'p0', { t: 'play', card: C(0, FOUR), colour: AMBER });
    expect([h.step, h.turn]).toEqual(['answer', 1]);
    const took = does(h, 'p1', { t: 'take' });
    expect([n(took, 1), took.turn]).toEqual([7, 2]);
    const wrong = does(h, 'p1', { t: 'doubt' });
    expect([n(wrong, 1), wrong.turn]).toEqual([9, 2]);
    const b = does(table([[C(0, FOUR), C(CORAL, 1), ...Z], Y, X]), 'p0', { t: 'play', card: C(0, FOUR), colour: AMBER });
    expect(JSON.stringify(finalo.view(b, 'p1'))).not.toContain('bluff'); // the bluff stays secret
    const right = does(b, 'p1', { t: 'doubt' });
    expect([n(right, 0), n(right, 1), right.turn, right.step]).toEqual([8, 3, 1, 'play']);
  });
  it('stacks draw cards of the same kind when the table wants it', () => {
    const s = table([[C(CORAL, TWO), ...Z], [C(AMBER, TWO), C(0, FOUR), ...Y], X], { stack: true });
    const t = does(s, 'p0', { t: 'play', card: C(CORAL, TWO) });
    expect(fails(t, 'p1', { t: 'play', card: C(0, FOUR), colour: 1 })).toBe('finalo.err.answer');
    const u = does(t, 'p1', { t: 'play', card: C(AMBER, TWO) });
    const v = does(u, 'p2', { t: 'take' });
    expect([n(v, 2), v.turn, v.pending]).toEqual([7, 0, null]);
  });
  it('sevens swap, zeros pass every hand on', () => {
    const s = table([[C(CORAL, 7), C(CORAL, 0), C(CORAL, 8)], Z, Y.slice(0, 1)], { seven: true });
    expect(fails(s, 'p0', { t: 'play', card: C(CORAL, 7) })).toBe('finalo.err.target');
    const t = does(s, 'p0', { t: 'play', card: C(CORAL, 7), target: 'p2' });
    expect([n(t, 0), n(t, 1), n(t, 2)]).toEqual([1, 3, 2]);
    expect([t.open, t.players[0]!.called]).toEqual([null, true]);
    const u = does(s, 'p0', { t: 'play', card: C(CORAL, 0) });
    expect([n(u, 0), n(u, 1), n(u, 2)]).toEqual([1, 2, 3]);
  });
  it('one card left: say it, or be caught before the next player plays', () => {
    const s = table([[C(CORAL, 1), C(AMBER, 8)], [C(CORAL, 2), ...Z], Y]);
    expect(does(s, 'p0', { t: 'play', card: C(CORAL, 1), call: true }).players[0]!.called).toBe(true);
    const t = does(s, 'p0', { t: 'play', card: C(CORAL, 1) });
    expect(t.open).toBe('p0');
    expect(fails(t, 'p1', { t: 'call' })).toBe('finalo.err.late');
    expect(fails(t, 'p0', { t: 'catch' })).toBe('finalo.err.late');
    expect(does(t, 'p0', { t: 'call' }).open).toBeNull();
    expect(n(does(t, 'p2', { t: 'catch' }), 0)).toBe(3); // anyone can catch, not just the next player
    const late = does(t, 'p1', { t: 'play', card: C(CORAL, 2) });
    expect(fails(late, 'p2', { t: 'catch' })).toBe('finalo.err.late');
  });
  it('the last card ends the round; a last +2 still counts', () => {
    const s = table([[C(CORAL, TWO)], [C(LAGOON, 9)], [C(0, PRISM)]], { goal: 0, draw: [C(AMBER, 4), C(AMBER, 3)] });
    const t = does(s, 'p0', { t: 'play', card: C(CORAL, TWO) });
    expect(t.winner).toBe('p0');
    expect(t.players[0]!.score).toBe(9 + 4 + 3 + 50);
    expect(finalo.view(t, 'p1').standings![0]).toEqual({ id: 'p0', score: 66 });
    // playing on to 200: a new round is dealt
    const u = does({ ...s, goal: 200 }, 'p0', { t: 'play', card: C(CORAL, TWO) });
    expect([u.winner, u.round, u.turn, n(u, 0)]).toEqual([null, 2, 1, 7]);
  });
  it('goes on when a player leaves', () => {
    const s = table([Z, Y, X, [C(CORAL, 9)]], { turn: 1, dir: -1 });
    const t = finalo.onPlayerLeave!(s, 'p1', rng);
    expect(finalo.activePlayers(t)).toEqual(['p0']);
    expect(finalo.activePlayers(finalo.onPlayerLeave!(s, 'p0', rng))).toEqual(['p1']);
    expect(cards(t)).toHaveLength(cards(s).length);
    const last = finalo.onPlayerLeave!(table([Z, Y]), 'p0', rng);
    expect(finalo.result(last)).toEqual({ winners: ['p1'] });
  });
  it('never shows another hand', () => {
    const s = finalo.setup(ids(4), {}, seeded(3));
    const v = JSON.stringify({ ...finalo.view(s, 'p0'), hand: [] });
    expect(v).not.toContain('"draw":');
    expect(finalo.view(s, 'p0').hand).toEqual(s.players.find((p) => p.id === 'p0')!.hand);
    expect(finalo.view(s, null).hand).toEqual([]);
  });
});

describe('Finalo: robots play whole games', () => {
  const rules: Record<string, string>[] = [{}, { stack: 'on' }, { seven: 'on' }, { until: 'on' }, { stack: 'on', seven: 'on', until: 'on' }];
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])('%i players', (k) => {
    for (const [ri, r] of rules.entries())
      for (let g = 0; g < 6; g++) {
        const rnd = seeded(k * 1000 + ri * 50 + g);
        let s = finalo.setup(ids(k), { goal: g % 2 ? 0 : 200, ...r }, rnd);
        const all = cards(s).length;
        let steps = 0;
        while (!s.winner) {
          expect(steps++).toBeLessThan(6000);
          const id = finalo.activePlayers(s)[0]!;
          const a = finalo.bot!(s, id, rnd)!;
          const res = finalo.apply(s, id, a, rnd);
          if (!res.ok) throw new Error(`${res.error} ${JSON.stringify(a)}`);
          s = res.state;
          // no card is ever lost or doubled
          if (new Set(cards(s)).size !== all) throw new Error('cards lost');
          if (k > 3 && g === 5 && steps === 40) {
            s = finalo.onPlayerLeave!(s, s.players[1]!.id, rnd);
          }
        }
        expect(finalo.result(s)!.winners).toHaveLength(1);
      }
  });
});
