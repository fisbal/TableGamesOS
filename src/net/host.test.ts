import { describe, it, expect } from 'vitest';
import { cleanName, RoomHost } from './host';
import type { HostMsg } from '../shared/types';
import { seeded } from '../shared/rng';
import { GAMES } from '../games/registry';

function setup() {
  const inbox: Record<string, HostMsg[]> = {};
  const h = new RoomHost({ code: 'ABCDE', gameId: 'cascade', hostName: 'Martin' }, (id, m) => (inbox[id] ??= []).push(m), seeded(3));
  return { h, inbox };
}

describe('RoomHost', () => {
  it('joins up to 10 players, then refuses', () => {
    const { h } = setup();
    for (let i = 1; i < 10; i++) expect(h.hello('P' + i).ok).toBe(true);
    expect(h.hello('Eleven')).toEqual({ ok: false, error: 'err.full' });
  });

  it('reconnects by token, refuses strangers mid-game', () => {
    const { h } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    h.handle(h.hostId, { t: 'start' });
    expect(h.room.status).toBe('playing');
    expect(h.hello('Bob').ok).toBe(false);
    h.disconnected(a.playerId);
    const back = h.hello('', a.token);
    expect(back.ok && back.playerId).toBe(a.playerId);
  });

  it('a player who leaves mid-game keeps the seat and comes back by name', () => {
    const { h } = setup();
    const a = h.hello('Ana');
    const b = h.hello('Bob');
    if (!a.ok || !b.ok) throw 0;
    h.handle(h.hostId, { t: 'start' });
    h.handle(a.playerId, { t: 'leave' });
    expect(h.room.players.length).toBe(3);
    expect(h.room.status).toBe('playing');
    const back = h.hello(' ana ');
    expect(back.ok && back.playerId).toBe(a.playerId);
    expect(h.hello('Bob').ok).toBe(false); // Bob is still connected: nobody can take his seat
  });

  it('only host starts; each player gets a private view', () => {
    const { h, inbox } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    h.handle(a.playerId, { t: 'start' });
    expect(inbox[a.playerId].at(-1)).toEqual({ t: 'error', key: 'err.hostOnly' });
    h.handle(h.hostId, { t: 'start' });
    const snap = inbox[a.playerId].at(-1) as Extract<HostMsg, { t: 'snapshot' }>;
    expect(snap.snap.status).toBe('playing');
    expect(JSON.stringify(snap.snap)).not.toContain('token');
  });

  it('names are cleaned', () => {
    const { h } = setup();
    expect(h.hello('<b>Zoé</b>').ok).toBe(true);
    expect(h.room.players[1].name).toBe('bZoé/b');
    expect(h.hello('   ')).toEqual({ ok: false, error: 'err.name' });
  });
});

describe('chat', () => {
  it('relays text and phrases, logs joins, rate-limits', () => {
    const { h, inbox } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    h.handle(a.playerId, { t: 'chat', text: '  Bonjour 👋 ' });
    h.handle(h.hostId, { t: 'chat', phrase: 'gg' });
    h.handle(h.hostId, { t: 'chat', phrase: 'not-a-phrase' });
    const chat = h.snapshotFor(a.playerId).chat;
    expect(chat.map((c) => c.sys ?? c.text ?? c.phrase)).toEqual(['chat.joined', 'Bonjour 👋', 'gg']);
    for (let i = 0; i < 10; i++) h.handle(a.playerId, { t: 'chat', text: 'spam' + i });
    expect(inbox[a.playerId].some((m) => m.t === 'error' && m.key === 'err.slowDown')).toBe(true);
  });
  it('broadcasts only known reactions', () => {
    const { h, inbox } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    h.handle(a.playerId, { t: 'react', emoji: '🎉' });
    h.handle(a.playerId, { t: 'react', emoji: '<script>' });
    expect(inbox[h.hostId].filter((m) => m.t === 'react').length).toBe(1);
  });
});

describe('names', () => {
  it('are cut to what is readable on the cup', () => {
    expect(cleanName('  Grand-maman  Lucie ')).toBe('Grand-maman  L');
    expect(cleanName('Jean-Sébastien')).toBe('Jean-Sébastien');
    expect(cleanName('Grand-maman M Lucie')).toBe('Grand-maman M');
  });
});

describe('a TV that watches the table', () => {
  const last = (m: HostMsg[] | undefined) => (m!.filter((x) => x.t === 'snapshot').at(-1) as Extract<HostMsg, { t: 'snapshot' }>).snap;

  it('takes no seat, even mid-game at a full table', () => {
    const { h, inbox } = setup();
    for (let i = 1; i < 10; i++) h.hello('P' + i);
    h.handle(h.hostId, { t: 'start' });
    const tv = h.watch();
    h.fromScreen(tv, { t: 'watch' });
    const snap = last(inbox[tv]);
    expect(snap.you).toBe('');
    expect(snap.status).toBe('playing');
    expect(snap.players.length).toBe(10);
    expect(h.room.players.length).toBe(10);
  });

  it('sees what somebody without cards sees, for every family game', () => {
    for (const [gameId, g] of Object.entries(GAMES)) {
      if (g.solo) continue;
      const inbox: Record<string, HostMsg[]> = {};
      const h = new RoomHost({ code: 'ABCDE', gameId, hostName: 'Martin' }, (id, m) => (inbox[id] ??= []).push(m), seeded(3));
      for (let i = h.room.players.length; i < g.minPlayers; i++) h.hello('P' + i);
      if (g.prepare) continue; // starts later, once its words are there
      h.handle(h.hostId, { t: 'start' });
      const tv = h.watch();
      h.fromScreen(tv, { t: 'watch' });
      const snap = last(inbox[tv]);
      expect(snap.status, gameId).toBe('playing');
      expect(snap.view, gameId).toEqual(g.view(h.room.state as never, null));
      expect(snap.chat, gameId).toEqual([]);
    }
  });

  it('gets the news, but can only watch', () => {
    const { h, inbox } = setup();
    h.hello('Ana');
    const tv = h.watch();
    h.fromScreen(tv, { t: 'watch' });
    h.fromScreen(tv, { t: 'start' });
    expect(h.room.status).toBe('lobby');
    h.handle(tv, { t: 'chat', text: 'hello' } as never);
    expect(last(inbox[h.hostId] ?? inbox[tv]).chat.some((c) => JSON.stringify(c).includes('hello'))).toBe(false);
    h.handle(h.hostId, { t: 'start' });
    expect(last(inbox[tv]).status).toBe('playing');
    h.unwatch(tv);
    const n = inbox[tv].length;
    h.hello('Bob');
    h.handle(h.hostId, { t: 'chat', text: 'x' } as never);
    expect(inbox[tv].length).toBe(n);
  });
});
