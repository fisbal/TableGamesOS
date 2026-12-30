import { describe, it, expect } from 'vitest';
import { cleanName, RoomHost } from './host';
import type { HostMsg, RoomSnapshot } from '../shared/types';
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

describe('the sounds of the table', () => {
  const last = (l: HostMsg[] | undefined) => (l!.filter((m) => m.t === 'snapshot').at(-1) as { snap: RoomSnapshot }).snap;
  it('a TV that can be heard tells the phones, and gives them back when it leaves', () => {
    const { h, inbox } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    const tv = h.watch();
    h.fromScreen(tv, { t: 'watch' });
    expect(last(inbox[a.playerId]).loud).toBe(false);
    h.fromScreen(tv, { t: 'watch', sound: true });
    expect(last(inbox[a.playerId]).loud).toBe(true);
    const n = inbox[a.playerId]!.length;
    h.fromScreen(tv, { t: 'watch', sound: true }); // asked every few seconds: no news for the phones
    expect(inbox[a.playerId]!.length).toBe(n);
    h.fromScreen(tv, { t: 'watch', sound: false });
    expect(last(inbox[a.playerId]).loud).toBe(false);
    h.fromScreen(tv, { t: 'watch', sound: true });
    h.unwatch(tv);
    expect(last(inbox[a.playerId]).loud).toBe(false);
  });
});

describe('a phone as a gamepad', () => {
  it('what a player points at goes to the TVs and to nobody else', () => {
    const { h, inbox } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    const pad = { items: [{ k: 'roll', text: 'Roll' }], at: 0 };
    h.handle(a.playerId, { t: 'pad', pad });
    const tv = h.watch();
    expect(h.snapshotFor(a.playerId).screens).toBe(1);
    h.handle(a.playerId, { t: 'pad', pad });
    h.handle(a.playerId, { t: 'pad', pad: { items: [{ k: 'x', text: 'x'.repeat(9000) }], at: 0 } });
    h.fromScreen(tv, { t: 'pad', pad: null });
    expect(inbox[tv]!.filter((m) => m.t === 'pad')).toEqual([{ t: 'pad', from: a.playerId, pad }]);
    expect(Object.entries(inbox).filter(([id, l]) => id !== tv && l.some((m) => m.t === 'pad'))).toEqual([]);
    h.unwatch(tv);
    expect(h.snapshotFor(a.playerId).screens).toBe(0);
  });

  it('a TV that comes later sees what is pointed at', () => {
    const { h, inbox } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    const pad = { items: [{ k: 'roll', text: 'Roll' }], at: 0 };
    const seen = () => {
      const tv = h.watch();
      h.fromScreen(tv, { t: 'watch' });
      return inbox[tv]!.filter((m) => m.t === 'pad');
    };
    h.handle(a.playerId, { t: 'pad', pad });
    expect(seen()).toEqual([{ t: 'pad', from: a.playerId, pad }]);
    h.handle(a.playerId, { t: 'pad', pad: null });
    expect(seen()).toEqual([]);
  });
});

describe('choosing the next game together', () => {
  const four = () => {
    const { h, inbox } = setup();
    const ids = ['Ana', 'Bob', 'Cleo'].map((n) => {
      const r = h.hello(n);
      if (!r.ok) throw 0;
      return r.playerId;
    });
    return { h, inbox, ids };
  };

  it('keeps the players and the code, and takes the host\'s own options', () => {
    const { h, ids } = four();
    h.handle(h.hostId, { t: 'start' });
    h.handle(h.hostId, { t: 'setGame', gameId: 'trento' });
    expect(h.room.gameId).toBe('cascade'); // not under a game being played
    h.handle(h.hostId, { t: 'rematch' });
    h.handle(ids[0]!, { t: 'setGame', gameId: 'trento' });
    expect(h.room.gameId).toBe('cascade'); // the host decides
    h.handle(h.hostId, { t: 'setGame', gameId: 'trento', options: { level: 3, start: 'nonsense' } });
    expect(h.room).toMatchObject({ gameId: 'trento', code: 'ABCDE', status: 'lobby', winners: null });
    expect(h.room.options.level).toBe(3);
    expect(h.room.options.start).not.toBe('nonsense');
    expect(h.room.players).toHaveLength(4);
    h.handle(h.hostId, { t: 'start' });
    expect(h.room.status).toBe('playing');
  });

  it('robots make room for a smaller table, people do not', () => {
    const { h, inbox, ids } = four();
    for (let i = 0; i < 3; i++) h.handle(h.hostId, { t: 'addBot' });
    h.handle(h.hostId, { t: 'setGame', gameId: 'lettra' });
    expect(h.room.players.map((p) => p.id)).toEqual([h.hostId, ...ids]);
    h.handle(h.hostId, { t: 'setGame', gameId: 'chess' });
    expect(h.room.gameId).toBe('lettra');
    expect(inbox[h.hostId]!.at(-1)).toEqual({ t: 'error', key: 'err.tooMany' });
  });

  it('a one-player game at the table: the host plays, the others and the TV look on, and nobody loses their place', () => {
    const { h, ids } = four();
    const tv = h.watch();
    h.handle(h.hostId, { t: 'addBot' });
    h.handle(h.hostId, { t: 'setGame', gameId: 'klondike' });
    expect(h.room.players.map((p) => p.id)).toEqual([h.hostId, ...ids]); // robots have nothing to do here
    expect(h.hello('Zoe').ok).toBe(true);
    h.handle(h.hostId, { t: 'start' });
    const see = (who: string) => h.snapshotFor(who).view as { moves: number };
    expect(h.snapshotFor(tv).activePlayers).toEqual([h.hostId]);
    h.handle(ids[0]!, { t: 'action', action: { t: 'draw' } });
    expect(see(tv).moves).toBe(0);
    h.handle(h.hostId, { t: 'action', action: { t: 'draw' } });
    expect(see(tv).moves).toBe(1);
    expect(see(ids[1]!)).toEqual(see(h.hostId));
    h.handle(h.hostId, { t: 'newDeal', options: { level: 'hard' } });
    expect(see(tv).moves).toBe(0);
    h.remove(ids[0]!);
    expect(h.room.status).toBe('playing');
    h.handle(h.hostId, { t: 'rematch' });
    h.handle(h.hostId, { t: 'setGame', gameId: 'surpass' });
    expect(h.room.gameId).toBe('surpass');
    expect(h.room.players.length).toBe(ids.length + 1);
  });

  it('everybody sees what the others would like, until the game starts', () => {
    const { h, ids } = four();
    const [ana, bob] = ids as [string, string];
    const tv = h.watch();
    h.handle(ana, { t: 'wish', gameId: 'loto' });
    h.handle(bob, { t: 'wish', gameId: 'loto' });
    h.handle(bob, { t: 'wish', gameId: 'nothing' });
    expect(h.snapshotFor(tv).wishes).toEqual({ [ana]: 'loto', [bob]: 'loto' });
    h.handle(ana, { t: 'wish', gameId: null });
    expect(h.snapshotFor(bob).wishes).toEqual({ [bob]: 'loto' });
    h.remove(bob);
    expect(h.snapshotFor(ana).wishes).toEqual({});
    h.handle(ana, { t: 'wish', gameId: 'trento' });
    h.handle(h.hostId, { t: 'start' });
    expect(h.snapshotFor(tv).wishes).toEqual({});
    h.handle(ana, { t: 'wish', gameId: 'loto' });
    expect(h.snapshotFor(tv).wishes).toEqual({});
  });
});

describe('players whose phone shows something else', () => {
  it('are expected back, without losing the seat or a card', () => {
    const { h } = setup();
    const a = h.hello('Ana');
    if (!a.ok) throw 0;
    h.handle(h.hostId, { t: 'start' });
    const cards = JSON.stringify(h.room.state);
    const ana = () => h.snapshotFor(h.hostId).players.find((p) => p.id === a.playerId)!;
    h.absent(a.playerId, 'hidden', true);
    h.absent(a.playerId, 'link', true);
    h.absent(a.playerId, 'hidden', false);
    expect(ana()).toMatchObject({ connected: true, away: true });
    h.absent(a.playerId, 'link', false);
    expect(ana().away).toBeUndefined();
    for (let i = 0; i < 20; i++) {
      h.absent(a.playerId, 'hidden', true);
      h.disconnected(a.playerId);
      expect(ana()).toMatchObject({ connected: false });
      expect(ana().away).toBeUndefined();
      const back = h.hello('Ana', a.token);
      expect(back.ok && back.playerId).toBe(a.playerId);
      expect(ana()).toMatchObject({ connected: true });
      expect(ana().away).toBeUndefined();
    }
    expect(h.room.players.length).toBe(2);
    expect(JSON.stringify(h.room.state)).toBe(cards);
  });
});
