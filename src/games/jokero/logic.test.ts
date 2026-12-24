import { describe, expect, it } from 'vitest';
import { seeded, shuffle } from '../../shared/rng';
import {
  MISSIONS, apply, cardOf as C, decksFor, endsFor, extend, isWild, jokero, jokerOf, levelFor, makeState, missionById, readSet, solve,
  type MState, type Meld, type Part,
} from './logic';

const J = jokerOf(0);
const J2 = jokerOf(1);
const [S, H, K, D] = [0, 1, 2, 3]; // spades, hearts, clubs, diamonds
const parts = (...p: [Part['k'], number][]) => p.map(([k, n]) => ({ k, n }));
const ids = (n: number) => Array.from({ length: n }, (_, i) => 'p' + i);

describe('missions', () => {
  it('finds sets, runs, suits and what is missing', () => {
    expect(solve([C(S, 7), C(H, 7), C(D, 7)], parts(['set', 3])).need).toBe(0);
    expect(solve([C(S, 7), C(H, 7), C(D, 8)], parts(['set', 3])).need).toBe(1);
    expect(solve([C(S, 4), C(H, 5), C(D, 6), C(K, 7)], parts(['run', 4])).need).toBe(0);
    expect(solve([C(S, 4), C(H, 5), C(D, 6), C(K, 7)], parts(['line', 4])).need).toBe(3);
    expect(solve([C(H, 4), C(D, 5), C(D, 6), C(H, 7)], parts(['tint', 4])).need).toBe(0);
    expect(solve([C(S, 4), C(S, 9), C(S, 9, 1), C(S, 13)], parts(['suit', 4])).need).toBe(0);
  });
  it('plays the ace low or high but never around the corner', () => {
    expect(solve([C(S, 12), C(H, 13), C(D, 1)], parts(['run', 3])).need).toBe(0);
    expect(solve([C(S, 1), J, C(D, 3)], parts(['run', 3])).need).toBe(0);
    expect(solve([C(S, 13), C(H, 1), C(D, 3)], parts(['run', 4])).need).toBe(2);
  });
  it('uses Jokers and 2s as wild cards, with two real cards at least', () => {
    expect(solve([C(S, 7), C(H, 7), C(D, 2)], parts(['set', 3])).need).toBe(0);
    expect(solve([C(S, 7), J, J2], parts(['set', 3])).need).toBe(1);
  });
  it('shares cards between two combinations without using one twice', () => {
    const hand = [C(S, 5), C(H, 5), C(D, 5), C(S, 6), C(S, 7)];
    expect(solve(hand, parts(['set', 3], ['line', 3])).need).toBe(1);
    expect(solve([...hand, C(S, 5, 1)], parts(['set', 3], ['line', 3])).need).toBe(0);
  });
  it('agrees with a full search on small hands', () => {
    // every way of choosing cards for a set of 3 and a run of 3, against the solver
    const rng = seeded(8);
    const isSet = (x: number[]) => readSet(x) !== null;
    const isRun3 = (x: number[]) => {
      const real = x.filter((c) => !isWild(c));
      if (real.length < 2) return false;
      for (let s = 1; s <= 12; s++) {
        const want = [s, s + 1, s + 2].map((p) => (p === 14 ? 1 : p));
        const r = real.map((c) => (c % 54) % 13 + 1);
        if (new Set(r).size === r.length && r.every((v) => want.includes(v))) return true;
      }
      return false;
    };
    let yes = 0;
    for (let k = 0; k < 250; k++) {
      const h = shuffle(Array.from({ length: 108 }, (_, i) => i), rng).slice(0, 8);
      let ok = false;
      for (let a = 0; a < 256 && !ok; a++) {
        const A = h.filter((_, i) => a & (1 << i));
        if (A.length !== 3 || !isSet(A)) continue;
        const rest = h.filter((c) => !A.includes(c));
        for (let b = 0; b < 32 && !ok; b++) {
          const B = rest.filter((_, i) => b & (1 << i));
          ok = B.length === 3 && isRun3(B);
        }
      }
      yes += Number(ok);
      expect(solve(h, parts(['set', 3], ['run', 3])).need === 0, h.join()).toBe(ok);
    }
    expect(yes).toBeGreaterThan(10);
  });
  it('has enough missions of each level for ten players, all of 13 cards or fewer', () => {
    for (const l of [1, 2, 3]) expect(MISSIONS.filter((m) => m.level === l).length).toBeGreaterThanOrEqual(10);
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    expect(MISSIONS.every((m) => m.parts.reduce((a, p) => a + p.n, 0) <= 13)).toBe(true);
    expect([0, 1, 2, 4, 5, 6].map((d) => levelFor(d, 7))).toEqual([1, 1, 2, 2, 3, 3]);
  });
});

describe('the table', () => {
  const run: Meld = { id: 1, owner: 'a', k: 'line', start: 5, tone: H, cards: [C(H, 5), C(H, 6), J] };
  it('extends runs at both ends and refuses the rest', () => {
    expect(endsFor(run, C(H, 8))).toEqual(['hi']);
    expect(endsFor(run, C(H, 4))).toEqual(['lo']);
    expect(endsFor(run, C(S, 8))).toEqual([]);
    expect(endsFor(run, J2)).toEqual(['hi', 'lo']);
    expect(extend(run, [C(H, 9), C(H, 8)])!.cards).toEqual([C(H, 5), C(H, 6), J, C(H, 8), C(H, 9)]);
    expect(extend(run, [J2], 'lo')).toMatchObject({ start: 4 });
    expect(extend(run, [C(H, 10)])).toBeNull();
    const top: Meld = { ...run, k: 'run', start: 12, tone: -1, cards: [C(S, 12), C(S, 13), C(H, 1)] };
    expect(endsFor(top, C(H, 3))).toEqual([]);
    expect(endsFor(top, J2)).toEqual(['lo']);
  });
});

/** A two-player table with the hands we want; `a` plays. */
function table(hand: number[], mission = 'spark', extra: Partial<MState> = {}): MState {
  const s = makeState(['a', 'b'], { goal: 3 }, seeded(2));
  s.turn = 0;
  s.players[0]!.hand = hand;
  s.players[0]!.mission = mission; // spark: 3 in a row of one suit + 3 of a kind
  return { ...s, ...extra };
}
const rng = seeded(1);
const go = (s: MState, who: string, a: Parameters<typeof apply>[2]) => {
  const r = apply(s, who, a, rng);
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('a turn', () => {
  const ready = [C(H, 5), C(H, 6), C(H, 7), C(S, 9), C(D, 9), C(K, 9), C(S, 13)];
  it('is draw, lay, add, discard, in that order', () => {
    let s = table(ready);
    expect(apply(s, 'b', { t: 'draw', from: 'stock' }, rng)).toEqual({ error: 'err.notYourTurn' });
    expect(apply(s, 'a', { t: 'lay' }, rng)).toEqual({ error: 'jokero.err.drawFirst' });
    s.stock.push(C(H, 8));
    s = go(s, 'a', { t: 'draw', from: 'stock' });
    expect(apply(s, 'a', { t: 'draw', from: 'stock' }, rng)).toEqual({ error: 'jokero.err.drawn' });
    expect(apply(s, 'a', { t: 'add', meld: 1, cards: [C(H, 8)] }, rng)).toEqual({ error: 'jokero.err.missionFirst' });
    s = go(s, 'a', { t: 'lay' });
    expect(s.players[0]).toMatchObject({ laid: true, done: ['spark'], hand: [C(S, 13), C(H, 8)] });
    s = go(s, 'a', { t: 'add', meld: s.melds[0]!.id, cards: [C(H, 8)] });
    s = go(s, 'a', { t: 'discard', card: C(S, 13) }); // hand empty: next round
    expect(s.round).toBe(2);
    expect(s.lastRound).toMatchObject({ out: 'a', why: 'out' });
    expect(s.players[0]!.mission).not.toBe('spark');
    expect(s.players[1]!.missed).toBe(true);
    expect(s.lastRound!.lines.find((l) => l.id === 'b')!.mission).toBeNull(); // still secret
  });
  it('does not let a discard go straight back, nor cards that are not yours', () => {
    let s = table(ready);
    const top = s.pile[0]!;
    s = go(s, 'a', { t: 'draw', from: 'pile' });
    expect(apply(s, 'a', { t: 'discard', card: top }, rng)).toEqual({ error: 'jokero.err.sameCard' });
    expect(apply(s, 'a', { t: 'discard', card: s.players[1]!.hand[0]! }, rng)).toEqual({ error: 'jokero.err.notYours' });
    expect(apply(s, 'a', { t: 'lay', cards: [ready[0]!, ready[0]!] }, rng)).toEqual({ error: 'jokero.err.notYours' });
  });
  it('trades a missed mission once, before drawing', () => {
    let s = table(ready);
    expect(apply(s, 'a', { t: 'trade' }, rng)).toEqual({ error: 'jokero.err.noTrade' });
    s.players[0]!.missed = true;
    s = go(s, 'a', { t: 'trade' });
    expect(s.players[0]!.mission).not.toBe('spark');
    expect(missionById(s.players[0]!.mission).level).toBe(1);
    expect(apply(s, 'a', { t: 'trade' }, rng)).toEqual({ error: 'jokero.err.noTrade' });
  });
  it('wins at once on the last mission', () => {
    let s = table(ready);
    s.players[0]!.done = ['twins', 'trio'];
    s = go(go(s, 'a', { t: 'draw', from: 'stock' }), 'a', { t: 'lay' });
    expect(jokero.result(s)).toEqual({ winners: ['a'] });
  });
});

const allCards = (s: MState) => [...s.players.flatMap((p) => p.hand), ...s.stock, ...s.pile, ...s.melds.flatMap((m) => m.cards)];

describe('robot games', () => {
  it.each([1, 2, 3])('finish for 2 to 10 players and keep every card (robots %i)', (level) => {
    for (let n = 2; n <= 10; n++) {
      const r = seeded(n * 13 + level);
      let s = jokero.setup(ids(n).map((id) => ({ id, name: id })), { goal: 5, level }, r);
      let steps = 0;
      while (!jokero.result(s)) {
        const who = jokero.activePlayers(s)[0]!;
        const res = jokero.apply(s, who, jokero.bot!(s, who, r)!, r);
        if (!res.ok) throw new Error(res.error);
        s = res.state;
        const all = allCards(s);
        expect(all.length).toBe(decksFor(n) * 54);
        expect(new Set(all).size).toBe(all.length);
        if (++steps > 10000) throw new Error('stuck');
      }
      expect(Math.max(...s.players.map((p) => p.done.length))).toBe(5);
    }
  });
  it('shows nobody the hands, the stock or the missions of others', () => {
    const r = seeded(4);
    let s = makeState(['a', 'b', 'c'], {}, r);
    s.turn = 0;
    s = go(s, 'a', { t: 'draw', from: 'stock' });
    for (const who of ['b', null]) {
      const v = jokero.view(s, who);
      expect(v.drawn).toBeNull();
      expect(v.stock).toBe(s.stock.length);
      expect(JSON.stringify(v)).not.toContain(s.players[0]!.mission);
      expect(JSON.stringify(v)).not.toContain(s.players[0]!.hand.slice(0, 3).join(','));
      expect(v.last).toEqual({ by: 'a', kind: 'draw', from: 'stock' });
    }
  });
  it('goes on when players leave', () => {
    const r = seeded(9);
    let s = makeState(ids(4), { goal: 3 }, r);
    const step = () => {
      const who = jokero.activePlayers(s)[0]!;
      const res = jokero.apply(s, who, jokero.bot!(s, who, r)!, r);
      if (!res.ok) throw new Error(res.error);
      s = res.state;
    };
    step();
    s = jokero.onPlayerLeave!(s, jokero.activePlayers(s)[0]!, r); // mid-turn
    expect(allCards(s).length).toBe(108);
    for (let k = 0; k < 5000 && !s.winners; k++) step();
    expect(s.winners).toHaveLength(1);
    let t = makeState(['a', 'b'], {}, r);
    t = jokero.onPlayerLeave!(t, 'a', r);
    expect(t.winners).toEqual(['b']);
  });
});
