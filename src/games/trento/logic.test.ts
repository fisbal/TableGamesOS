import { describe, expect, it } from 'vitest';
import { trento, trentoBot, alike, bestKeep, bite, power, boosts, prizes, EXIT_MS, FURY, FURY_SOON, GAIN, HITS, type TState } from './logic';
import { seeded } from '../../shared/rng';
import { ranking } from '../../client/ui/ranking';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
/** An rng that gives these dice, in order; after them, no golden luck, and gifts are ice (the last in the list). */
const dice = (...d: number[]) => {
  let i = 0;
  return () => {
    if (i >= d.length) return 0.99;
    return (d[i++]! - 0.5) / 6;
  };
};
const start = (n: number, o = {}): TState => ({ ...trento.setup(people(n), o, () => 0) });
const act = (s: TState, a: any, rng = dice()) => {
  const r = trento.apply(s, s.players[s.turn]!.id, a, rng);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
/** The player to move rolls these six and keeps them all. */
const all = (s: TState, ...d: number[]) => act(act(s, { t: 'roll' }, dice(...d)), { t: 'roll', keep: [0, 1, 2, 3, 4, 5] });

describe('Trento: building a total', () => {
  it('keeps at least one die and rolls the rest', () => {
    let s = act(start(2), { t: 'roll' }, dice(6, 1, 2, 5, 3, 3));
    expect(trento.apply(s, 'p0', { t: 'roll', keep: [] }, dice())).toEqual({ ok: false, error: 'trento.err.pick' });
    expect(trento.apply(s, 'p0', { t: 'roll', keep: [6] }, dice()).ok).toBe(false);
    expect(trento.apply(s, 'p1', { t: 'roll' }, dice())).toEqual({ ok: false, error: 'err.notYourTurn' });
    s = act(s, { t: 'roll', keep: [0, 3] }, dice(4, 4, 6, 1));
    expect(s.kept).toEqual([6, 5]);
    expect(s.roll).toEqual([4, 4, 6, 1]);
  });
  it('under 30 costs the difference', () => {
    const s = all(start(3), 6, 6, 6, 4, 3, 1); // 26
    expect(s.players.map((p) => p.points)).toEqual([26, 30, 30]);
    expect(s.players[s.turn]!.id).toBe('p1');
  });
  it('exactly 30 gives points back', () => {
    const s = all(start(2), 6, 5, 5, 5, 5, 4);
    expect(s.players.map((p) => p.points)).toEqual([30 + GAIN.even, 30]);
    expect(s.ev).toContainEqual({ k: 'gain', who: 'p0', why: 'even', n: GAIN.even });
    expect(s.turn).toBe(1);
  });
  it('the last die is kept by itself', () => {
    const s = act(act(start(2), { t: 'roll' }, dice(6, 6, 6, 5, 5, 1)), { t: 'roll', keep: [0, 1, 2, 3, 4] }, dice(2));
    expect(s.turn).toBe(1);
    expect(s.shown).toEqual({ by: 'p0', dice: [6, 6, 6, 5, 5, 2], kind: 'sum', face: 0 });
  });
});

describe('Trento: points won and gifts', () => {
  it('six of a kind and a straight pay, whatever their total', () => {
    expect(all(start(2), 1, 1, 1, 1, 1, 1).players[0]!.points).toBe(30 + GAIN.six);
    expect(all(start(2), 4, 2, 6, 1, 5, 3).players[0]!.points).toBe(30 + GAIN.straight);
    // six 5s make 30 as well, and count once
    expect(all(start(2), 5, 5, 5, 5, 5, 5).players[0]!.points).toBe(30 + GAIN.six);
    const six = all(start(2), 6, 6, 6, 6, 6, 6);
    expect(six.players[0]!.points).toBe(30 + GAIN.six);
    expect(six.attack).toMatchObject({ face: 6 });
  });
  it('knocking somebody out gives points', () => {
    const s = start(3);
    s.players[1]!.points = 4;
    const t = act(all(s, 6, 6, 6, 6, 5, 5), { t: 'strike', who: 'p1' }, dice(4, 1, 1, 1, 1, 1));
    expect(t.players.map((p) => p.points)).toEqual([30 + GAIN.out, 0, 30]);
  });
  /** p0 with 1 star reaches 30: the first new dice, and their gift */
  const gift = (luck: number, hand = {}) => {
    const s = start(2);
    Object.assign(s.players[0]!, { stars: 1, ...hand });
    return act(act(s, { t: 'roll' }, dice(6, 5, 5, 5, 5, 4)), { t: 'roll', keep: [0, 1, 2, 3, 4, 5] }, () => luck);
  };
  it('new dice come with a gift, and the same ones pile up', () => {
    expect(gift(0).players[0]).toMatchObject({ points: 30 + GAIN.even + GAIN.gift });
    expect(gift(0.5).players[0]).toMatchObject({ points: 30 + GAIN.even, reroll: 1 });
    expect(gift(0.9).players[0]).toMatchObject({ points: 30 + GAIN.even, ice: 1 });
    expect(gift(0.9, { ice: 2 }).players[0]).toMatchObject({ ice: 3 });
    // tables saved by older versions
    expect(gift(0.9, { ice: true }).players[0]).toMatchObject({ ice: 2 });
    expect(gift(0).players[0]!.points).toBe(30 + GAIN.even + GAIN.gift);
  });
  it('several levels at once bring several gifts, and gold none', () => {
    const s = start(2);
    s.players[0]!.stars = 1;
    const t = act(all(s, 6, 6, 6, 6, 5, 5), { t: 'strike' }, dice(4, 4, 4, 4, 4, 1));
    expect(t.players[0]!.stars).toBe(7);
    expect(t.ev.filter((e) => e.k === 'gift')).toHaveLength(2);
    expect(t.players[0]).toMatchObject({ ice: 3 });
    t.players[0]!.stars = 13;
    expect(act(t, { t: 'strike' }, dice(4)).ev.filter((e) => e.k === 'gift')).toHaveLength(0);
  });
  it('ice: its holder chooses which loss it cancels', () => {
    const s = start(2);
    s.players[0]!.ice = 2;
    const t = all(s, 6, 6, 6, 4, 3, 1);
    expect(t).toMatchObject({ phase: 'block', turn: 0, kept: [6, 6, 6, 4, 3, 1], ask: { who: 'p0', what: 'loss', hits: 4 } });
    expect(trento.activePlayers(t)).toEqual(['p0']);
    for (const a of [{ t: 'roll' }, { t: 'block', use: 'mirror' }] as const) expect(trento.apply(t, 'p0', a, dice()).ok).toBe(false);
    const used = act(t, { t: 'block', use: true });
    expect(used).toMatchObject({ turn: 1, phase: 'start', ask: null, players: [{ points: 30, ice: 1 }, {}] });
    expect(used.ev).toContainEqual({ k: 'under', by: 'p0', total: 26, lost: 0, saved: true });
    expect(act(t, { t: 'block', use: false })).toMatchObject({ turn: 1, players: [{ points: 26, ice: 2 }, {}] });
    // the player leaves instead of answering
    expect(trento.onPlayerLeave!(t, 'p0', dice()).winner).toEqual(['p1']);
  });
  it('a second throw: every die on the table flies again, once', () => {
    const s = start(2);
    s.players[0]!.reroll = true;
    expect(trento.apply(s, 'p0', { t: 'reroll' }, dice()).ok).toBe(false);
    const t = act(act(s, { t: 'roll' }, dice(6, 1, 1, 1, 1, 2)), { t: 'roll', keep: [0] }, dice(1, 1, 1, 1, 2));
    expect(trento.apply(t, 'p1', { t: 'reroll' }, dice()).ok).toBe(false);
    const u = act(t, { t: 'reroll' }, dice(6, 5, 5, 4, 5));
    expect(u).toMatchObject({ kept: [6], roll: [6, 5, 5, 4, 5], phase: 'pick' });
    expect(trento.apply(u, 'p0', { t: 'reroll' }, dice()).ok).toBe(false);
  });
  it('a long game heats up: hits count double, then triple', () => {
    const hit = (round: number, o = {}) => {
      const s = start(2, { start: 50, ...o });
      s.round = round;
      return 50 - act(all(s, 6, 6, 6, 6, 5, 5), { t: 'strike' }, dice(4, 1, 1, 1, 1, 1)).players[1]!.points;
    };
    expect([1, FURY[0] - 1, FURY[0], FURY[1]].map((n) => hit(n))).toEqual([4, 4, 8, 12]);
    expect(hit(FURY[0], { rounds: 5 })).toBe(8);
    // sooner from the second heat on, and always rising
    expect(power({ round: FURY_SOON[0] - 1, heat: 2 })).toBe(1);
    expect(FURY_SOON.map((round) => power({ round, heat: 2 }))).toEqual([2, 3]);
    expect([power({ round: 14 }), power({ round: 18 })]).toEqual([4, 5]);
  });
});

describe('Trento: attacks', () => {
  it('34 attacks with 4s for as long as they come', () => {
    let s = all(start(3), 6, 6, 6, 6, 5, 5);
    expect(s.attack).toMatchObject({ face: 4, who: null, dice: 6 });
    expect(trento.apply(s, 'p0', { t: 'strike' }, dice())).toEqual({ ok: false, error: 'trento.err.aim' });
    expect(trento.apply(s, 'p0', { t: 'strike', who: 'p0' }, dice()).ok).toBe(false);
    expect(trento.apply(s, 'p0', { t: 'roll' }, dice()).ok).toBe(false);
    s = act(s, { t: 'strike', who: 'p2' }, dice(4, 1, 4, 2, 3, 6));
    expect(s.players[2]!.points).toBe(22);
    expect(trento.view(s, null).targets).toEqual(['p2']);
    s = act(s, { t: 'strike' }, dice(1, 4, 1, 1));
    expect(s.players[2]!.points).toBe(18);
    s = act(s, { t: 'strike' }, dice(1, 1, 1));
    expect(s.players.map((p) => p.points)).toEqual([30, 30, 18]);
    expect(s.turn).toBe(1);
  });
  it('six hits: all the dice come back', () => {
    let s = all(start(2), 6, 6, 6, 5, 5, 3); // 31
    s = act(s, { t: 'strike' }, dice(1, 1, 1, 1, 1, 1));
    expect(s.attack!.dice).toBe(6);
    expect(s.players[1]!.points).toBe(24);
  });
  it('can be set to hit the next player only', () => {
    const s = all(start(4, { aim: 'next' }), 6, 6, 6, 6, 6, 6);
    expect(s.attack!.who).toBe('p1');
    expect(trento.apply(s, 'p0', { t: 'strike', who: 'p2' }, dice(6, 6, 6, 6, 6, 6))).toMatchObject({ ok: true, state: { players: [{}, { out: 1 }, { points: 30 }, {}] } });
  });
});

describe('Trento: dice that change', () => {
  const golden = (n: number, ids: number[], o = {}) => {
    const s = start(n, o);
    ids.forEach((i) => (s.players[i]!.stars = 99));
    return s;
  };
  /** 34 (32 with golden dice: four of a kind would ask first) for the player to move, then the draws for golden luck (0 = lucky, 0.9 = not) */
  const charge = (s: TState, ...luck: number[]) => act(act(s, { t: 'roll' }, dice(6, 6, 6, ...((s.players[s.turn]!.stars ?? 0) > 50 ? [5, 5, 4] : [6, 5, 5]))), { t: 'roll', keep: [0, 1, 2, 3, 4, 5] }, () => luck.shift() ?? 0.99);
  it('good moves earn stars, and stars bring new dice', () => {
    let s = charge(start(2));
    expect(s.players[0]!.stars).toBe(1);
    expect(s.attack!.dice).toBe(6);
    s = act(s, { t: 'strike' }, dice(4, 4, 1, 1, 1, 1));
    expect(s.players[0]!.stars).toBe(3);
    expect(s.ev).toContainEqual({ k: 'dice', who: 'p0', tier: 1 });
  });
  it('gold alone: sometimes one more die, never a block', () => {
    expect(charge(golden(3, [0]), 0).attack!.dice).toBe(7);
    expect(charge(golden(3, [0]), 0.9).attack!.dice).toBe(6);
  });
  it('two golden players: a block can come instead of the die', () => {
    const s = charge(golden(3, [0, 1]), 0, 0);
    expect(s.players[0]!.block).toBe(1);
    expect(s.attack!.dice).toBe(6);
    expect(charge(golden(3, [0, 1]), 0, 0.9).attack!.dice).toBe(7);
  });
  const reply = (s: TState, id: string, use: boolean) => {
    const r = trento.apply(s, id, { t: 'block', use }, dice());
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };
  it('a block against an attack: the target sees the hits and decides', () => {
    const s = charge(start(2));
    s.players[1]!.block = true;
    // nothing to block after a miss
    expect(act(s, { t: 'strike' }, dice(1, 1, 1, 1, 1, 1)).players[1]!.block).toBe(true);
    const hit = act(s, { t: 'strike' }, dice(4, 4, 1, 1, 1, 1));
    expect(hit).toMatchObject({ phase: 'block', ask: { who: 'p1', what: 'hit', hits: 2 } });
    expect(hit.players[1]!.points).toBe(30);
    expect(trento.activePlayers(hit)).toEqual(['p1']);
    expect(trento.apply(hit, 'p0', { t: 'strike' }, dice()).ok).toBe(false);
    expect(trento.apply(hit, 'p1', { t: 'roll' }, dice()).ok).toBe(false);
    const stopped = reply(hit, 'p1', true);
    expect(stopped.players[1]).toMatchObject({ points: 30, block: 0 });
    expect(stopped).toMatchObject({ turn: 1, phase: 'start', ask: null });
    const kept = reply(hit, 'p1', false);
    expect(kept.players[1]).toMatchObject({ points: 22, block: true });
    expect(kept).toMatchObject({ turn: 0, phase: 'attack', ask: null, attack: { dice: 4 } });
  });
  it('a block against an extra die: every holder is asked in turn', () => {
    const s = golden(4, [0, 1]);
    s.players[1]!.block = s.players[3]!.block = true;
    const one = charge(s, 0, 0.9);
    expect(one).toMatchObject({ phase: 'block', ask: { who: 'p1', what: 'die' }, attack: { dice: 6 } });
    const two = reply(one, 'p1', false);
    expect(two.ask!.who).toBe('p3');
    expect(reply(two, 'p3', false)).toMatchObject({ phase: 'attack', attack: { dice: 7 } });
    const no = reply(two, 'p3', true);
    expect(no).toMatchObject({ phase: 'attack', attack: { dice: 6 } });
    expect(no.players[3]!.block).toBe(0);
    expect(no.players[1]!.block).toBe(true);
    // on a big table, only three are asked
    let big = golden(8, [0]);
    big.players.forEach((p, i) => (p.block = i > 0));
    big = charge(big, 0);
    for (const id of ['p1', 'p2', 'p3']) big = reply(big, id, false);
    expect(big).toMatchObject({ phase: 'attack', attack: { dice: 7 } });
    // somebody leaves while being asked
    expect(trento.onPlayerLeave!(one, 'p1', () => 0.9).ask!.who).toBe('p3');
    expect(trento.onPlayerLeave!(two, 'p3', () => 0.9)).toMatchObject({ phase: 'attack', attack: { dice: 7 } });
    expect(trento.onPlayerLeave!(one, 'p0', () => 0.9)).toMatchObject({ phase: 'start', turn: 1, ask: null });
  });
  it('the target leaves while deciding: the attack looks for somebody else', () => {
    const s = charge(start(3));
    s.players[1]!.block = true;
    const hit = act(s, { t: 'strike', who: 'p1' }, dice(4, 4, 1, 1, 1, 1));
    expect(trento.onPlayerLeave!(hit, 'p1', () => 0.9)).toMatchObject({ phase: 'attack', ask: null, attack: { who: 'p2' } });
  });
});

describe('Trento: the same numbers with golden dice', () => {
  const gold = (n: number, prep = (_s: TState) => {}, o = {}) => {
    const s = start(n, o);
    s.players[0]!.stars = 99;
    prep(s);
    return s;
  };
  /** six dice kept at once; then these draws */
  const keep = (s: TState, d: number[], ...draws: number[]) => act(act(s, { t: 'roll' }, dice(...d)), { t: 'roll', keep: [0, 1, 2, 3, 4, 5] }, () => draws.shift() ?? 0.99);
  const take = (s: TState, pick: any, ...draws: number[]) => act(s, { t: 'prize', pick }, () => draws.shift() ?? 0.99);
  it('counts what is alike', () => {
    expect(alike([2, 2, 2, 5, 5, 5])).toEqual({ n: 3, face: 5, sets: 2 });
    expect(alike([1, 1, 1, 1, 5, 6])).toMatchObject({ n: 4, face: 1, sets: 1 });
  });
  it('without gold, nothing changes', () => {
    const s = keep(start(2), [1, 1, 1, 1, 1, 2]);
    expect(s).toMatchObject({ phase: 'start', turn: 1, players: [{ points: 7 }, {}] });
    expect(s.players[0]!.ice).toBeUndefined();
  });
  it('three: a defence or an attack gift, after the total has been played', () => {
    const d = keep(gold(2), [3, 3, 3, 5, 5, 6], 0, 0); // 25
    expect(d).toMatchObject({ turn: 1, players: [{ points: 25, ice: 1 }, {}] });
    expect(keep(gold(2), [3, 3, 3, 5, 5, 6], 0.9, 0).players[0]).toMatchObject({ points: 25, double: 1 });
    // two sets of three: one of each
    expect(keep(gold(2), [3, 3, 3, 5, 5, 5], 0, 0, 0).players[0]).toMatchObject({ points: 24, ice: 1, double: 1 });
    // no limit, and the same ones pile up
    const full = keep(gold(2, (s) => Object.assign(s.players[0]!, { mirror: 2, block: 3, reroll: 1, double: 4 })), [3, 3, 3, 5, 5, 6], 0.9, 0);
    expect(full.players[0]).toMatchObject({ mirror: 2, block: 3, reroll: 1, double: 5 });
    // out: nothing more to win
    expect(keep(gold(3, (s) => (s.players[0]!.points = 3)), [3, 3, 3, 5, 5, 6]).ev.some((e) => e.k === 'gift')).toBe(false);
  });
  it('four: the points instead of the total, or the total and a gift', () => {
    const s = keep(gold(2), [2, 2, 2, 2, 5, 6]); // 19
    expect(s).toMatchObject({ phase: 'prize', turn: 0, prize: { n: 4, face: 2 } });
    expect(trento.activePlayers(s)).toEqual(['p0']);
    expect(trento.apply(s, 'p0', { t: 'roll' }, dice()).ok).toBe(false);
    expect(trento.apply(s, 'p0', { t: 'prize', pick: 'ice' }, dice()).ok).toBe(false);
    expect(take(s, 'points')).toMatchObject({ turn: 1, phase: 'start', prize: null, players: [{ points: 30 + GAIN.four }, {}] });
    expect(take(s, 'go', 0, 0)).toMatchObject({ turn: 1, players: [{ points: 19, ice: 1 }, {}] });
    expect(take(keep(gold(2), [6, 6, 6, 6, 5, 5]), 'go')).toMatchObject({ phase: 'attack', attack: { face: 4 } });
    // the player leaves instead of choosing
    expect(trento.onPlayerLeave!(keep(gold(3), [2, 2, 2, 2, 5, 6]), 'p0', dice())).toMatchObject({ turn: 1, phase: 'start', prize: null });
  });
  it('five: any gift, and never a loss', () => {
    const s = keep(gold(3, (x) => (x.players[0]!.mirror = 1)), [1, 1, 1, 1, 1, 4]);
    expect(prizes(s)).toEqual(['points', 'ice', 'block', 'mirror', 'double', 'steal', 'storm', 'skip', 'reroll']);
    expect(trento.apply(s, 'p0', { t: 'prize', pick: 'go' }, dice()).ok).toBe(false);
    expect(take(s, 'mirror')).toMatchObject({ turn: 1, players: [{ points: 30, mirror: 2 }, {}, {}] });
    expect(take(s, 'points').players[0]!.points).toBe(30 + GAIN.five);
    expect(prizes(keep(gold(2), [1, 1, 1, 1, 1, 4]))).not.toContain('storm');
    // over 30 the attack follows, and what was chosen can be played at once
    expect(take(keep(gold(3), [6, 6, 6, 6, 6, 3]), 'double')).toMatchObject({ phase: 'attack', attack: { face: 3 }, players: [{ double: 1 }, {}, {}] });
  });
  it('six: the jackpot, and nobody can touch the player until their next turn', () => {
    let s = keep(gold(3), [2, 2, 2, 2, 2, 2]);
    expect(s).toMatchObject({ turn: 1, players: [{ points: 30 + GAIN.jackpot, safe: true }, {}, {}] });
    s = keep(s, [6, 6, 6, 6, 5, 5]);
    expect(trento.view(s, null).targets).toEqual(['p2']);
    expect(s.attack!.who).toBe('p2');
    s = act(s, { t: 'strike' }, dice(1, 1, 1, 1, 1, 1));
    s = keep(s, [1, 2, 3, 4, 5, 6]);
    expect(s).toMatchObject({ turn: 0, players: [{ safe: false }, {}, {}] });
    // the only rival cannot be touched: the attack is lost
    const two = keep(keep(gold(2), [2, 2, 2, 2, 2, 2]), [6, 6, 6, 6, 5, 5]);
    expect(two).toMatchObject({ turn: 0, phase: 'start', attack: null });
    expect(two.ev).toContainEqual({ k: 'bounce', by: 'p1', who: 'p0' });
  });
  it('double hits and the magnet, for the attack the player chooses', () => {
    let s = start(2);
    Object.assign(s.players[0]!, { double: 2, steal: 1 });
    expect(trento.apply(s, 'p0', { t: 'use', what: 'double' }, dice()).ok).toBe(false);
    s = keep(s, [6, 6, 6, 6, 5, 5]);
    // nothing goes by itself
    expect(bite(s)).toBe(4);
    expect(boosts(s)).toEqual(['double', 'steal']);
    expect(trento.apply(s, 'p1', { t: 'use', what: 'double' }, dice()).ok).toBe(false);
    expect(trento.apply(s, 'p0', { t: 'use', what: 'storm' }, dice()).ok).toBe(false);
    // too late once the attack has hit
    expect(boosts(act(s, { t: 'strike' }, dice(4, 1, 1, 1, 1, 1)))).toEqual([]);
    s = act(act(s, { t: 'use', what: 'double' }), { t: 'use', what: 'steal' });
    // one of each per attack
    expect(boosts(s)).toEqual([]);
    expect(bite(s)).toBe(8);
    s = act(s, { t: 'strike' }, dice(4, 1, 1, 1, 1, 1));
    expect(s.players).toMatchObject([{ points: 38, double: 1, steal: 0 }, { points: 22 }]);
  });
  it('rain of fire: everybody but the untouchable, no block', () => {
    let s = start(4);
    s.players[0]!.storm = s.players[0]!.steal = 1;
    s.players[1]!.block = 1;
    s.players[2]!.points = 3;
    s.players[3]!.safe = true;
    s = keep(s, [6, 6, 6, 6, 5, 5]);
    expect(boosts(s)).toEqual(['steal', 'storm']);
    expect(boosts(act(s, { t: 'use', what: 'steal' }))).toEqual([]);
    s = act(s, { t: 'use', what: 'storm' });
    expect(s.attack).toMatchObject({ all: true, who: null });
    expect(boosts(s)).toEqual([]);
    s = act(s, { t: 'strike' }, dice(4, 1, 1, 1, 1, 1));
    expect(s.players).toMatchObject([{ points: 30 + GAIN.out, storm: 0, steal: 1 }, { points: 26, block: 1 }, { points: 0, out: 1 }, { points: 30 }]);
    expect(s).toMatchObject({ phase: 'attack', turn: 0, attack: { dice: 5 } });
    expect(trento.onPlayerLeave!(s, 'p1', dice())).toMatchObject({ turn: 3, phase: 'start' });
    expect(act(s, { t: 'strike' }, dice(1, 1, 1, 1, 1))).toMatchObject({ turn: 1, phase: 'start' });
  });
  it('skip: a rival misses one turn, never two in a row', () => {
    let s = start(3);
    expect(trento.apply(s, 'p0', { t: 'skip', who: 'p1' }, dice()).ok).toBe(false);
    s.players[0]!.skip = true;
    for (const who of ['p0', 'p9']) expect(trento.apply(s, 'p0', { t: 'skip', who }, dice()).ok).toBe(false);
    s = act(s, { t: 'skip', who: 'p1' });
    expect(s).toMatchObject({ turn: 0, phase: 'start', players: [{ skip: 0 }, { miss: true }, {}] });
    s = keep(s, [6, 6, 6, 5, 5, 1]);
    expect(s).toMatchObject({ turn: 2, players: [{}, { miss: false, missed: true }, {}] });
    expect(s.ev).toContainEqual({ k: 'missed', who: 'p1' });
    s.players[2]!.skip = true;
    expect(trento.apply(s, 'p2', { t: 'skip', who: 'p1' }, dice()).ok).toBe(false);
    s = keep(keep(s, [6, 6, 6, 5, 5, 1]), [6, 6, 6, 5, 5, 1]);
    expect(s).toMatchObject({ turn: 1, round: 2, players: [{}, { missed: false }, {}] });
    // two players: one more turn, in the next round
    const two = start(2);
    two.players[0]!.skip = true;
    expect(keep(act(two, { t: 'skip', who: 'p1' }), [6, 6, 6, 5, 5, 1])).toMatchObject({ turn: 0, round: 2, phase: 'start' });
    // the untouchable cannot be chosen
    two.players[1]!.safe = true;
    expect(trento.apply(two, 'p0', { t: 'skip', who: 'p1' }, dice()).ok).toBe(false);
  });
  it('send back: the attacker takes the hits, and can fall', () => {
    let s = start(3);
    Object.assign(s.players[1]!, { mirror: 1, block: 1 });
    s = keep(s, [6, 6, 6, 6, 5, 5]);
    const answer = (use: boolean | 'mirror', t = s) => {
      const r = trento.apply(act(t, { t: 'strike', who: 'p1' }, dice(4, 4, 1, 1, 1, 1)), 'p1', { t: 'block', use }, dice());
      return r.ok ? r.state : null;
    };
    expect(answer('mirror')).toMatchObject({ turn: 1, phase: 'start', ask: null, players: [{ points: 22 }, { points: 30, mirror: 0, block: 1 }, {}] });
    expect(answer(true)).toMatchObject({ players: [{ points: 30 }, { points: 30, mirror: 1, block: 0 }, {}] });
    expect(answer(false)).toMatchObject({ players: [{ points: 30 }, { points: 22, mirror: 1, block: 1 }, {}] });
    // only what is in the hand
    s.players[1]!.block = 0;
    expect(answer(true)).toBeNull();
    s.players[0]!.points = 5;
    expect(answer('mirror')!.players).toMatchObject([{ points: 0, out: 1 }, { points: 30 + GAIN.out }, {}]);
  });
  it('send back a send back: until somebody has none left, or takes the hits', () => {
    let s = start(3);
    s.players[0]!.mirror = 1;
    s.players[1]!.mirror = 2;
    s = act(keep(s, [6, 6, 6, 6, 5, 5]), { t: 'strike', who: 'p1' }, dice(4, 4, 1, 1, 1, 1));
    const say = (t: TState, id: string, use: boolean | 'mirror') => {
      const r = trento.apply(t, id, { t: 'block', use }, dice());
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    const one = say(s, 'p1', 'mirror');
    expect(one).toMatchObject({ phase: 'block', ask: { who: 'p0', what: 'back', hits: 2 }, players: [{ points: 30 }, { points: 30, mirror: 1 }, {}] });
    expect(trento.activePlayers(one)).toEqual(['p0']);
    // a block does not stop them
    expect(trento.apply(one, 'p0', { t: 'block', use: true }, dice()).ok).toBe(false);
    expect(say(one, 'p0', false)).toMatchObject({ turn: 1, phase: 'start', players: [{ points: 22, mirror: 1 }, { points: 30 }, {}] });
    const two = say(one, 'p0', 'mirror');
    expect(two).toMatchObject({ ask: { who: 'p1', what: 'back', nth: 2 }, players: [{ points: 30, mirror: 0 }, { points: 30 }, {}] });
    expect(say(two, 'p1', false)).toMatchObject({ turn: 1, players: [{ points: 30 }, { points: 22, mirror: 1 }, {}] });
    const three = say(two, 'p1', 'mirror');
    expect(three).toMatchObject({ turn: 1, phase: 'start', ask: null, attack: null, players: [{ points: 22 }, { points: 30, mirror: 0 }, {}] });
    expect(three.ev).toContainEqual({ k: 'mirror', who: 'p1', by: 'p0', dealt: 8, nth: 3 });
    // the target can fall by their own attack coming back twice
    two.players[1]!.points = 5;
    expect(say(two, 'p1', false)).toMatchObject({ turn: 2, players: [{ points: 30 + GAIN.out }, { points: 0, out: 1 }, {}] });
    // either of them leaves
    expect(trento.onPlayerLeave!(one, 'p0', dice())).toMatchObject({ turn: 1, phase: 'start', ask: null });
    expect(trento.onPlayerLeave!(one, 'p1', dice())).toMatchObject({ turn: 2, phase: 'start', ask: null });
  });
});

describe('Trento: the end', () => {
  it('ranks players who are out by how long they lasted', () => {
    let s = start(3);
    s.players[1]!.points = 6;
    s.players[2]!.points = 6;
    s = act(all(s, 6, 6, 6, 6, 6, 6), { t: 'strike', who: 'p2' }, dice(6, 1, 1, 1, 1, 1));
    expect(s.players[2]).toMatchObject({ points: 0, out: 1 });
    expect(s.players[s.turn]!.id).toBe('p1');
    s = act(s, { t: 'roll' }, dice(1, 1, 1, 1, 1, 2));
    s = act(s, { t: 'roll', keep: [0, 1, 2, 3, 4, 5] });
    expect(s.winner).toEqual(['p0']);
    const r = ranking({ view: trento.view(s, null), winners: s.winner, players: people(3) as any });
    expect(r.map((x) => [x.id, x.place, x.score])).toEqual([['p0', 1, 30 + GAIN.six + GAIN.out], ['p1', 2, 0], ['p2', 3, 0]]);
  });
  describe('in heats', () => {
    /** p0 hits p1 (4 points left) down to 0, in this heat */
    const fall = (heat: number, wins: number[], prep = (_s: TState) => {}) => {
      const s = start(wins.length, { rounds: 3 });
      s.heat = heat;
      s.round = 5;
      wins.forEach((w, i) => (s.players[i]!.wins = w));
      s.players[1]!.points = 4;
      prep(s);
      return act(all(s, 6, 6, 6, 6, 5, 5), { t: 'strike', who: 'p1' }, dice(4, 1, 1, 1, 1, 1));
    };
    it('one player left wins the heat, and everybody starts again', () => {
      const s = fall(1, [0, 0], (x) => (x.players[1]!.stars = 9));
      expect(s).toMatchObject({ winner: null, heat: 2, round: 1, turn: 1, first: 1, phase: 'start' });
      expect(s.players).toMatchObject([{ points: 30, out: 0, wins: 1 }, { points: 30, out: 0, wins: 0, stars: 9 }]);
      expect(s.ev).toContainEqual({ k: 'heat', n: 2, who: 'p0', decider: false });
      expect(trento.view(s, null).standings).toBeNull();
    });
    it('with three, a fall does not end the heat', () => {
      const s = fall(1, [0, 0, 0]);
      expect(s).toMatchObject({ winner: null, turn: 2, players: [{ wins: 0 }, { out: 1, points: 0 }, { points: 30 }] });
      expect(s.heat).toBe(1);
    });
    it('all the heats are played, even when nobody can catch up; then the most heats win', () => {
      expect(fall(2, [1, 0])).toMatchObject({ winner: null, heat: 3 });
      const s = fall(3, [0, 2]);
      expect(s.winner).toEqual(['p1']);
      const v = trento.view(s, null);
      expect(v.standings!.map((x) => [x.id, x.score])).toEqual([['p1', 2], ['p0', 1]]);
      expect(v.end).toEqual({ reason: 'heats' });
      expect(v.endWait).toBeGreaterThan(EXIT_MS);
    });
    it('a tie at the top: only those players play a deciding heat', () => {
      const s = fall(3, [0, 1, 1, 0], (x) => {
        for (const i of [2, 3]) Object.assign(x.players[i]!, { out: i, points: 0 });
      });
      expect(s).toMatchObject({ winner: null, heat: 4 });
      expect(s.players).toMatchObject([{ points: 30, sit: false }, { points: 30 }, { points: 30 }, { points: 0, out: 1, sit: true }]);
      expect(s.ev).toContainEqual({ k: 'heat', n: 4, who: 'p0', decider: true });
      // the one who watches may leave; those who play may too, until one is left
      let t = trento.onPlayerLeave!(s, 'p3', dice());
      expect(t.winner).toBeNull();
      t = trento.onPlayerLeave!(t, 'p1', dice());
      expect(t.winner).toBeNull();
      expect(trento.onPlayerLeave!(t, 'p2', dice()).winner).toEqual(['p0']);
    });
    it('leaving: the heat goes to the last one standing, and alone at the table the game is over', () => {
      const s = trento.onPlayerLeave!(fall(1, [0, 0, 0]), 'p2', dice());
      expect(s).toMatchObject({ winner: null, heat: 2, players: [{ wins: 1, points: 30 }, { points: 30, out: 0 }, { left: true, points: 0 }] });
      expect(trento.onPlayerLeave!(s, 'p0', dice()).winner).toEqual(['p1']);
    });
  });
  it('goes on when somebody leaves, whatever they were doing', () => {
    let s = all(start(4), 6, 6, 6, 6, 5, 5);
    s = act(s, { t: 'strike', who: 'p2' }, dice(4, 1, 1, 1, 1, 1));
    const target = trento.onPlayerLeave!(s, 'p2', dice());
    expect(trento.view(target, null).targets).toEqual(['p1', 'p3']);
    const attacker = trento.onPlayerLeave!(s, 'p0', dice());
    expect([attacker.phase, attacker.turn]).toEqual(['start', 1]);
    let t = attacker;
    for (const id of ['p1', 'p2']) t = trento.onPlayerLeave!(t, id, dice());
    expect(t.winner).toEqual(['p3']);
    expect(trento.view(t, null).standings!.map((x) => x.id)).toEqual(['p3']);
  });
});

describe('Trento: robots', () => {
  it('knows the odds', () => {
    expect(HITS).toBeGreaterThan(1);
    expect(HITS).toBeLessThan(2.2);
    expect(bestKeep([6, 6, 6, 6, 6, 6], [], 30)).toBe(6);
    expect(bestKeep([6, 1, 1, 1, 1, 1], [], 30)).toBe(1);
  });
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])('%i players finish, in every rule set', (n) => {
    for (const o of [{}, { rounds: 3 }, { rounds: 5, start: 20 }, { aim: 'next' }, { start: 50 }] as Record<string, string | number>[])
      for (let g = 0; g < 6; g++) {
        const rng = seeded(n * 100 + g);
        let s = trento.setup(people(n), { ...o, level: (g % 3) + 1 }, rng);
        let moves = 0;
        while (!s.winner) {
          const id = trento.activePlayers(s)[0]!;
          expect(s.players[s.turn]!.out).toBe(0);
          const before = JSON.stringify(s);
          const r = trento.apply(s, id, trentoBot(s, id, rng)!, rng);
          expect(JSON.stringify(s)).toBe(before);
          if (!r.ok) throw new Error(r.error);
          s = r.state;
          expect(++moves).toBeLessThan(9000);
        }
      }
  }, 60_000); // 30 whole games each: a slow machine needs more than the usual 5 s
});
