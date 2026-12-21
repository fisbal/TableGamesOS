import { describe, expect, it } from 'vitest';
import { seeded } from '../../shared/rng';
import {
  COMET_BASE, SETUP, beats, targetFor, cardOf, deckFor, legalPlays, makeState, readShapes, shapeFor, surpass,
  type Mode, type SState,
} from './logic';

const C = COMET_BASE;
const sun = (v: number) => cardOf(0, v);
const moon = (v: number) => cardOf(1, v);
const sea = (v: number) => cardOf(2, v);

describe('shapes', () => {
  it('reads singles, groups, climbs and eclipses', () => {
    expect(readShapes([sun(7)])).toEqual([{ kind: 'single', size: 1, top: 7, pure: false }]);
    expect(readShapes([C])[0]).toMatchObject({ kind: 'eclipse', top: 13 });
    expect(readShapes([sun(7), moon(7)])[0]).toMatchObject({ kind: 'group', size: 2, top: 7 });
    expect(readShapes([sun(7), moon(7), C])[0]).toMatchObject({ kind: 'group', size: 3, top: 7 });
    expect(readShapes([sun(7), moon(7), sea(7), C])[0]).toMatchObject({ kind: 'eclipse', size: 4, top: 7 });
    expect(readShapes([sun(3), moon(4), sea(5)])[0]).toMatchObject({ kind: 'climb', size: 3, top: 5, pure: false });
    expect(readShapes([sun(3), sun(4), sun(5)])[0]).toMatchObject({ kind: 'climb', pure: true });
    // a Comet fills a gap, spare Comets climb upward, then downward at 12
    expect(readShapes([sun(3), C, sun(5)])[0]).toMatchObject({ kind: 'climb', top: 5, pure: true });
    expect(readShapes([sun(5), moon(6), C])[0]).toMatchObject({ kind: 'climb', top: 7 });
    expect(readShapes([sun(11), moon(12), C])[0]).toMatchObject({ kind: 'climb', top: 12 });
    expect(readShapes([sun(3), moon(5)])).toEqual([]);
    expect(readShapes([sun(3), moon(4), sea(6)])).toEqual([]);
  });

  it('compares shapes', () => {
    const s = (cards: number[]) => readShapes(cards)[0]!;
    expect(beats(s([sun(8)]), s([moon(7)]))).toBe(true);
    expect(beats(s([sun(7)]), s([moon(7)]))).toBe(false);
    expect(beats(s([sun(9), moon(9)]), s([sun(8)]))).toBe(false); // shape must match
    expect(beats(s([sun(4), moon(5), sea(6)]), s([sun(3), moon(4), sea(5)]))).toBe(true);
    expect(beats(s([sun(1), sun(2), sun(3)]), s([sun(10), moon(11), sea(12)]))).toBe(true); // one colour beats mixed
    expect(beats(s([sun(2), moon(2), sea(2), C]), s([sun(12), moon(12)]))).toBe(true); // eclipse beats anything
    expect(beats(s([C]), s([sun(12), moon(12), sea(12), cardOf(3, 12)]))).toBe(true);
    expect(beats(s([sun(12), moon(12), sea(12), cardOf(3, 12)]), s([C]))).toBe(false);
    // three cards that could be a group or a climb: the reading that beats is chosen
    expect(shapeFor([sun(5), C, C], readShapes([sun(3), moon(3), sea(3)])[0]!)).toMatchObject({ kind: 'group', top: 5 });
  });

  it('lists the legal plays for a hand', () => {
    const hand = [sun(3), moon(3), sun(4), sea(5), C];
    const lead = legalPlays(hand, null);
    expect(lead.some((p) => p.shape.kind === 'climb' && p.cards.length === 4)).toBe(true);
    expect(lead.some((p) => p.shape.kind === 'group' && p.shape.size === 3)).toBe(true);
    const onPair = legalPlays(hand, readShapes([sun(2), moon(2)])[0]!);
    expect(onPair.every((p) => (p.shape.kind === 'group' && p.shape.size === 2) || p.shape.kind === 'eclipse')).toBe(true);
  });
});

describe('deal', () => {
  it('deals the right hands and keeps the rest in the Sky', () => {
    for (let n = 2; n <= 10; n++) {
      const s = makeState(Array.from({ length: n }, (_, i) => 'p' + i), { mode: 'family' }, seeded(n));
      const total = s.players.reduce((a, p) => a + p.hand.length, 0) + s.sky.length;
      expect(total).toBe(deckFor(n).length);
      expect(s.players.every((p) => p.hand.length === SETUP[n]!.hand)).toBe(true);
      expect(s.sky.length).toBeGreaterThan(0);
    }
  });
});

function playOut(n: number, mode: Mode, seed: number, level = 2) {
  const rng = seeded(seed);
  const ids = Array.from({ length: n }, (_, i) => 'p' + i);
  let s: SState = surpass.setup(ids.map((id) => ({ id, name: id })), { mode, length: 'p30', level }, rng);
  let steps = 0;
  while (!surpass.result(s)) {
    const who = surpass.activePlayers(s)[0]!;
    const a = surpass.bot!(s, who, rng)!;
    const r = surpass.apply(s, who, a, rng);
    if (!r.ok) throw new Error(`${r.error} on ${JSON.stringify(a)} in ${s.phase}`);
    s = r.state;
    // every card is somewhere, once
    if (s.phase === 'play') {
      const held = s.players.flatMap((p) => p.hand);
      expect(new Set(held).size).toBe(held.length);
    }
    if (++steps > 20000) throw new Error('stuck');
  }
  return s;
}

describe('robot games', () => {
  for (const mode of ['family', 'classic', 'court'] as Mode[])
    it(`finish for 2 to 10 players (${mode})`, () => {
      for (let n = 2; n <= 10; n++) {
        const s = playOut(n, mode, n * 7 + mode.length);
        expect(s.winners!.length).toBeGreaterThan(0);
        expect(Math.max(...s.players.map((p) => p.score))).toBeGreaterThanOrEqual(targetFor(n));
      }
    });

  it('hides other hands and unrevealed promises', () => {
    const rng = seeded(3);
    let s = makeState(['a', 'b', 'c'], { mode: 'classic' }, rng);
    s = (surpass.apply(s, 'a', { t: 'promise', p: 'crown' }, rng) as { ok: true; state: SState }).state;
    const v = surpass.view(s, 'b');
    expect(v.players.find((p) => p.id === 'a')!.promise).toBeNull();
    expect(v.players.find((p) => p.id === 'a')!.chose).toBe(true);
    expect(v.hand.length).toBe(12);
    expect(JSON.stringify(v)).not.toContain('"hand":[' + s.players[0]!.hand[0]);
  });

  it('survives a player leaving mid-round', () => {
    const rng = seeded(11);
    let s = makeState(['a', 'b', 'c', 'd', 'e'], { mode: 'court' }, rng);
    for (let k = 0; k < 30; k++) {
      const who = surpass.activePlayers(s)[0]!;
      const r = surpass.apply(s, who, surpass.bot!(s, who, rng)!, rng);
      if (r.ok) s = r.state;
    }
    s = surpass.onPlayerLeave!(s, surpass.activePlayers(s)[0]!, rng);
    let steps = 0;
    while (!surpass.result(s) && steps++ < 20000) {
      const who = surpass.activePlayers(s)[0]!;
      const r = surpass.apply(s, who, surpass.bot!(s, who, rng)!, rng);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    expect(surpass.result(s)).not.toBeNull();
  });
});
