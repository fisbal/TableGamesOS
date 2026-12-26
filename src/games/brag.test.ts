import { describe, it, expect } from 'vitest';
import { GAMES } from './registry';
import { BRAGS, type Memo } from './brag';
import { AVATARS } from '../shared/avatars';
import { seeded } from '../shared/rng';
import { makeState, sqOf, boardFromFen, doMove } from './chess/logic';
import { BRAG_GAP_MS, RoomHost } from '../net/host';
import type { HostMsg } from '../shared/types';

/** Robots play whole games; how many moves were worth a show in each? */
function play(id: string, players: number, seed: number) {
  const g = GAMES[id]!, rng = seeded(seed), memo: Memo = {};
  let s = g.setup(Array.from({ length: players }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), Object.fromEntries(g.options.map((o) => [o.key, o.default])), rng);
  let shows = 0, moves = 0;
  while (!g.result(s) && moves < 4000) {
    const by = g.activePlayers(s).find((p) => g.bot!(s, p, seeded(1)) != null)!;
    const a = g.bot!(s, by, rng);
    if (a == null) continue;
    const r = g.apply(s, by, a, rng);
    if (!r.ok) throw new Error(r.error);
    if (BRAGS[id]!(r.state, s, by, memo)) shows++;
    s = r.state;
    moves++;
  }
  return { shows, moves };
}

describe('very good moves', () => {
  it('every game has its rule', () => expect(Object.keys(BRAGS).sort()).toEqual(Object.keys(GAMES).sort()));

  it.each([['surpass', 4], ['jokero', 3], ['finalo', 4], ['cascade', 4], ['greedy', 4], ['checkers', 2], ['trento', 5], ['chevaux', 4], ['loto', 5]])('%s: they happen, and stay rare', (id, n) => {
    let shows = 0, moves = 0;
    for (let k = 1; k <= 4; k++) {
      const r = play(id, n, k);
      shows += r.shows;
      moves += r.moves;
    }
    expect(shows).toBeGreaterThan(0);
    expect(shows / moves).toBeLessThan(0.06);
  });

  it('chess: winning a queen counts, an even trade does not', () => {
    const before = makeState('w', 'b', 2, boardFromFen('4k3/8/8/3q4/4P3/8/8/4K3'));
    const won = doMove(before, { from: sqOf('e4'), to: sqOf('d5') })!;
    expect(BRAGS.chess!(won, before, 'w', {})).toBe(true);
    const even = makeState('w', 'b', 2, boardFromFen('3rk3/8/8/3q4/8/8/8/3QK3'));
    const trade = doMove(even, { from: sqOf('d1'), to: sqOf('d5') })!;
    expect(BRAGS.chess!(trade, even, 'w', {})).toBe(false);
  });
});

describe('androids at the table', () => {
  const table = () => {
    const inbox: Record<string, HostMsg[]> = {};
    const h = new RoomHost({ code: 'ABCDE', gameId: 'chess', hostName: 'Martin', avatar: 'rex' }, (id, m) => (inbox[id] ??= []).push(m), seeded(3));
    h.schedule = () => {};
    return { h, inbox };
  };
  const face = (h: RoomHost, id: string) => h.room.players.find((p) => p.id === id)?.avatar;

  it('everyone keeps the one they chose; the others get one nobody has', () => {
    const { h } = table();
    const a = h.hello('Ana', undefined, 'luna');
    if (!a.ok) throw 0;
    expect([face(h, h.hostId), face(h, a.playerId)]).toEqual(['rex', 'luna']);
    h.handle(a.playerId, { t: 'avatar', avatar: 'nova' });
    expect(face(h, a.playerId)).toBe('nova');
    h.handle(a.playerId, { t: 'avatar', avatar: '<b>' });
    expect(face(h, a.playerId)).toBe('nova');
    h.remove(a.playerId);
    h.handle(h.hostId, { t: 'setGame', gameId: 'cascade' });
    for (let i = 0; i < 9; i++) h.handle(h.hostId, { t: 'addBot' });
    const all = h.room.players.map((p) => p.avatar);
    expect(new Set(all).size).toBe(10);
    expect(all.every((x) => AVATARS.some((a) => a.id === x))).toBe(true);
  });

  it('tells the whole table about a great move, but not twice in a row', () => {
    const { h, inbox } = table();
    let now = 1e6;
    (h as any).now = () => now;
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    h.handle(h.hostId, { t: 'start' });
    const shows = (id: string) => inbox[id]!.filter((m) => m.t === 'brag').length;
    const capture = () => {
      h.room.state = makeState(h.hostId, a.playerId, 2, boardFromFen('4k3/8/8/3q4/4P3/8/8/4K3'));
      h.handle(h.hostId, { t: 'action', action: { t: 'move', from: sqOf('e4'), to: sqOf('d5') } });
    };
    capture();
    expect([shows(h.hostId), shows(a.playerId)]).toEqual([1, 1]);
    now += BRAG_GAP_MS - 1;
    capture();
    expect(shows(h.hostId)).toBe(1);
    now += 200_000;
    capture();
    expect(shows(h.hostId)).toBe(2);
  });
});
