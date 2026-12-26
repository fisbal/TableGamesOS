import { describe, it, expect } from 'vitest';
import { RoomHost } from './host';
import { GAMES } from '../games/registry';
import { seeded } from '../shared/rng';

function playWithBots(gameId: string, bots: number, options: Record<string, string | number> = {}) {
  const queue: (() => void)[] = [];
  const rng = seeded(gameId.length * 31 + bots);
  const h = new RoomHost({ code: 'BOTSS', gameId, hostName: 'Martin' }, () => {}, rng);
  h.schedule = (fn) => queue.push(fn);
  for (let i = 0; i < bots; i++) h.handle(h.hostId, { t: 'addBot' });
  h.handle(h.hostId, { t: 'options', options });
  h.handle(h.hostId, { t: 'start' });
  const game = GAMES[gameId];
  let steps = 0;
  while (h.room.status === 'playing' && steps++ < 20000) {
    const fn = queue.shift();
    if (fn) { fn(); continue; }
    // the human host's turn: let the same robot brain play for them
    const a = game.bot!(h.room.state, h.hostId, rng);
    expect(a).not.toBeNull();
    h.handle(h.hostId, { t: 'action', action: a });
  }
  return h;
}

describe('robots', () => {
  it('host adds robots with robot names, up to the table limit', () => {
    const h = new RoomHost({ code: 'BOTSS', gameId: 'cascade', hostName: 'Martin' }, () => {});
    for (let i = 0; i < 12; i++) h.handle(h.hostId, { t: 'addBot' });
    expect(h.room.players.length).toBe(10);
    expect(h.room.players.filter((p) => p.bot).every((p) => p.name.startsWith('🤖 '))).toBe(true);
    expect(new Set(h.room.players.map((p) => p.name)).size).toBe(10);
  });
  it.each([1, 3, 9])('Cascade with %i robots finishes', (n) => {
    const h = playWithBots('cascade', n, { stock: 10 });
    expect(h.room.status).toBe('ended');
  });
  it.each([1, 4, 9])('Greedy with %i robots finishes (all rule sets)', (n) => {
    for (const variant of ['classic', 'modern', 'five']) {
      const h = playWithBots('greedy', n, { variant, target: 3000, hot: n === 4 ? 'off' : 'on' });
      expect(h.room.status).toBe('ended');
    }
  });
  it.each([1, 4, 9])('Jokero with %i robots finishes', (n) => {
    expect(playWithBots('jokero', n, { goal: 3 }).room.status).toBe('ended');
  });
  it.each([1, 4, 9])('Trento with %i robots finishes', (n) => {
    expect(playWithBots('trento', n).room.status).toBe('ended');
  });
  it.each([1, 4, 9])('Petits Chevaux with %i robots finishes', (n) => {
    expect(playWithBots('chevaux', n).room.status).toBe('ended');
  });
  it.each([1, 4, 9])('Loto with %i robots finishes (all ways to draw)', (n) => {
    for (const pace of ['normal', 'turn']) expect(playWithBots('loto', n, { pace, rounds: 3, cards: 3 }).room.status).toBe('ended');
  });
  it.each([1, 4, 9])('Finalo with %i robots finishes', (n) => {
    expect(playWithBots('finalo', n, { stack: 'on', seven: 'on' }).room.status).toBe('ended');
  });
});
