import { describe, expect, it } from 'vitest';
import { cellOf, chevaux, homeAt, isShelter, lapOf, maxHorses, movesFor, perArm, STABLE, type CState } from './logic';
import { layout } from '../../client/three/race/layout';
import { seeded } from '../../shared/rng';
import { ranking } from '../../client/ui/ranking';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
const die = (d: number) => () => (d - 0.5) / 6;
/** A table with p0 to play and these horses. */
const table = (horses: number[][], o: Record<string, string | number> = {}): CState => {
  const s = chevaux.setup(people(horses.length), { horses: horses[0]!.length, ...o }, () => 0);
  return { ...s, players: s.players.map((p, i) => ({ ...p, horses: horses[i]!.slice() })) };
};
const roll = (s: CState, d: number) => {
  const r = chevaux.apply(s, s.players[s.turn]!.id, { t: 'roll' }, die(d));
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const move = (s: CState, horse: number) => {
  const r = chevaux.apply(s, s.players[s.turn]!.id, { t: 'move', horse }, die(1));
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const at = (s: CState) => s.players.map((p) => p.horses);

describe('Petits Chevaux: the track', () => {
  it('has the 56 squares of the classic board for four', () => expect([lapOf(4), perArm(4)]).toEqual([56, 14]));
  it('only a 6 opens the stable, and it plays again', () => {
    const s = table([[STABLE, STABLE], [STABLE, STABLE]]);
    const no = roll(s, 5);
    expect([at(no)[0], no.turn]).toEqual([[STABLE, STABLE], 1]);
    const yes = roll(s, 6);
    expect([at(yes)[0], yes.turn, yes.phase]).toEqual([[0, STABLE], 0, 'roll']);
  });
  it('a 6 lets you choose between leaving the stable and moving on', () => {
    const s = roll(table([[4, STABLE], [STABLE, STABLE]]), 6);
    expect(s.phase).toBe('move');
    expect(chevaux.view(s, 'p0').moves.map((m) => m.to)).toEqual([10, 0]);
    expect(chevaux.apply(s, 'p1', { t: 'move', horse: 0 }, die(1))).toEqual({ ok: false, error: 'err.notYourTurn' });
    expect(chevaux.apply(s, 'p0', { t: 'roll' }, die(1)).ok).toBe(false);
    expect(at(move(s, 1))[0]).toEqual([4, 0]);
  });
  it('a horse on the start square keeps the others in', () => expect(movesFor(table([[0, STABLE], [STABLE, STABLE]]), 0, 6).map((m) => m.to)).toEqual([6]));
  it('landing exactly on a rival sends that horse back', () => {
    // two players sit face to face: 28 squares apart
    const s = roll(table([[25], [0]]), 3);
    expect(at(s)).toEqual([[28], [STABLE]]);
    expect(s.ev.find((e) => e.k === 'hit')).toEqual({ k: 'hit', by: 'p0', who: 'p1', horse: 0, from: 0 });
  });
  it('nobody jumps over a horse, or lands on their own', () => {
    expect(at(roll(table([[25], [0]]), 4))).toEqual([[25], [0]]);
    expect(movesFor(table([[3, 5], [STABLE, STABLE]]), 0, 2).map((m) => m.horse)).toEqual([1]);
    expect(movesFor(table([[3, 5], [STABLE, STABLE]]), 0, 3).map((m) => m.horse)).toEqual([1]);
  });
});

describe('Petits Chevaux: the staircase', () => {
  it('asks for the exact foot, then 1, 2, 3, 4, 5, 6', () => {
    expect(at(roll(table([[53], [STABLE]]), 3))[0]).toEqual([53]);
    let s = roll(table([[53, STABLE], [STABLE, STABLE]]), 2);
    expect(at(s)[0]![0]).toBe(55);
    for (let k = 1; k <= 6; k++) {
      s = { ...s, turn: 0 };
      if (k > 1) expect(movesFor(s, 0, k - 1).filter((m) => m.horse === 0)).toEqual([]);
      s = roll(s, k);
      if (s.phase === 'move') s = move(s, 0);
      expect(at(s)[0]![0]).toBe(55 + k);
    }
    expect(homeAt(s)).toBe(61);
    expect(s.ev.some((e) => e.k === 'home' && e.n === 1)).toBe(true);
    expect(s.winner).toBe(null);
  });
  it('the last horse home wins the game', () => {
    const s = roll(table([[61, 60], [3, STABLE], [STABLE, STABLE]]), 6);
    expect(s.winner).toBe('p0');
    expect(chevaux.apply(s, 'p0', { t: 'roll' }, die(1)).ok).toBe(false);
    const view = chevaux.view(s, null);
    expect(view.endWait).toBeGreaterThan(1500);
    expect(ranking({ view, winners: ['p0'], players: people(3) as any }).map((r) => [r.id, r.place])).toEqual([['p0', 1], ['p1', 2], ['p2', 3]]);
  });
  it('quick rules: one horse out, a 5 opens, and the stairs are counted', () => {
    const s = chevaux.setup(people(2), { pace: 'quick', horses: 2 }, () => 0);
    expect(at(s)).toEqual([[0, STABLE], [0, STABLE]]);
    expect(movesFor(table([[3, STABLE], [0, 9]], { pace: 'quick' }), 0, 5).map((m) => m.to)).toEqual([8, 0]);
    expect(at(roll(table([[54], [0]], { pace: 'quick' }), 4))[0]).toEqual([58]);
    expect(at(roll(table([[58], [0]], { pace: 'quick' }), 4))[0]).toEqual([58]);
    expect(roll(table([[58], [0]], { pace: 'quick' }), 3).winner).toBe('p0');
  });
});

describe('Petits Chevaux: big tables', () => {
  const six = (a: number, b: number) => table([[a], [b], [STABLE], [STABLE], [STABLE], [STABLE]]);
  it('shelters cannot be taken but can be passed', () => {
    expect(isShelter(6, 10)).toBe(true);
    expect(isShelter(4, 14)).toBe(false);
    expect(at(roll(six(8, 0), 2)).slice(0, 2)).toEqual([[8], [0]]); // p1 waits on its start square, number 10
    expect(at(roll(six(8, 0), 3))[0]).toEqual([11]);
    expect(at(roll(six(8, 1), 3)).slice(0, 2)).toEqual([[11], [STABLE]]);
  });
  it('a horse leaving its stable takes its start square back', () => {
    const s = table([[STABLE], [50], [STABLE], [STABLE], [STABLE], [STABLE]]);
    expect(cellOf(s, 1, 50)).toBe(0);
    expect(at(roll(s, 6)).slice(0, 2)).toEqual([[0], [STABLE]]);
  });
  it('limits the horses when there are many players', () => {
    for (const n of [4, 6, 10]) expect(chevaux.setup(people(n), { horses: 4 }, () => 0).players[0]!.horses.length).toBe(maxHorses(n));
  });
  it('every square, step and stable has its own place on the board', () => {
    for (let arms = 4; arms <= 10; arms++) {
      const L = layout(arms, 2);
      const spots = Array.from({ length: lapOf(arms) }, (_, c) => L.cell(c));
      for (let i = 0; i < spots.length; i++) {
        const next = spots[(i + 1) % spots.length]!;
        expect(Math.hypot(next.x - spots[i]!.x, next.z - spots[i]!.z)).toBeLessThan(1.6);
        for (let j = 0; j < i; j++) expect(Math.hypot(spots[j]!.x - spots[i]!.x, spots[j]!.z - spots[i]!.z), `${arms} arms: ${i} and ${j}`).toBeGreaterThan(0.85);
        for (let a = 0; a < arms; a++) expect(Math.hypot(L.stable(a).x - spots[i]!.x, L.stable(a).z - spots[i]!.z)).toBeGreaterThan(L.paddock.size + 0.4);
      }
    }
  });
});

describe('Petits Chevaux: whole games', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])('%i robots play to the end', (n) => {
    for (const pace of ['classic', 'quick'])
      for (const horses of [1, 2]) {
        const rng = seeded(n * 17 + horses);
        let s = chevaux.setup(people(n), { horses, pace }, rng);
        for (let i = 0; i < 30000 && !s.winner; i++) {
          const id = chevaux.activePlayers(s)[0]!;
          const r = chevaux.apply(s, id, chevaux.bot!(s, id, rng)!, rng);
          if (!r.ok) throw new Error(r.error);
          s = r.state;
          // never two horses on one square
          const cells = s.players.flatMap((p) => p.horses.map((h) => cellOf(s, p.arm, h))).filter((c) => c >= 0);
          if (new Set(cells).size !== cells.length) throw new Error('two horses on one square');
        }
        expect(s.winner).toBeTruthy();
      }
  });
  it('goes on when somebody leaves, and ends with the last one', () => {
    let s = table([[5], [7], [9]]);
    s = chevaux.onPlayerLeave!(s, 'p0', seeded(1));
    expect([s.turn, s.winner, at(s)[0]]).toEqual([1, null, [STABLE]]);
    s = roll(s, 2);
    expect(s.turn).toBe(2);
    s = roll(s, 1);
    expect(s.turn).toBe(1);
    expect(chevaux.onPlayerLeave!(s, 'p2', seeded(1)).winner).toBe('p1');
  });
  it('never changes the state it was given', () => {
    const s = table([[5, STABLE], [7, STABLE]]);
    const before = JSON.stringify(s);
    roll(s, 6);
    chevaux.onPlayerLeave!(s, 'p1', seeded(1));
    expect(JSON.stringify(s)).toBe(before);
  });
});
