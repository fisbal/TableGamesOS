import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomHost, VOTE_COOLDOWN_MS, VOTE_MS } from './host';
import type { HostMsg } from '../shared/types';
import { GAMES } from '../games/registry';
import { seeded } from '../shared/rng';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function table(names: string[], gameId = 'cascade', seed = 3) {
  const inbox: Record<string, HostMsg[]> = {};
  const h = new RoomHost({ code: 'ABCDE', gameId, hostName: 'Martin' }, (id, m) => (inbox[id] ??= []).push(m), seeded(seed));
  const seats = names.map((n) => {
    const r = h.hello(n);
    if (!r.ok) throw new Error(r.error);
    return r;
  });
  // a short game of Finalo can be over before anyone is voted out: play the long one
  if (gameId === 'finalo') h.handle(h.hostId, { t: 'options', options: { goal: 500 } });
  h.handle(h.hostId, { t: 'start' });
  expect(h.room.status).toBe('playing');
  const vote = (from: string, yes: boolean) => h.handle(from, { t: 'vote', id: h.snapshotFor(from).vote!.id, yes });
  const here = (id: string) => h.room.players.some((p) => p.id === id);
  const lastErr = (id: string) => inbox[id]?.filter((m) => m.t === 'error').at(-1);
  return { h, inbox, ids: seats.map((s) => s.playerId), tokens: seats.map((s) => s.token), vote, here, lastErr };
}

describe('vote to remove a player', () => {
  it('passes with more than half of the others, and the game goes on', () => {
    const { h, inbox, ids: [a, b, c], vote, here } = table(['Ana', 'Bob', 'Cleo']);
    h.handle(a, { t: 'voteStart', playerId: c });
    expect(h.snapshotFor(b).vote).toMatchObject({ target: c, yes: 1, no: 0, need: 2, mine: null, canVote: true });
    expect(h.snapshotFor(a).vote!.mine).toBe(true);
    expect(h.snapshotFor(c).vote!.canVote).toBe(false);
    vote(c, false); // the player in question has no vote
    expect(h.snapshotFor(b).vote).toMatchObject({ no: 0 });
    vote(b, true);
    expect(here(c)).toBe(false);
    expect(h.room.status).toBe('playing');
    expect(inbox[c].at(-1)).toEqual({ t: 'closed', reason: 'closed.voted' });
    const s = h.snapshotFor(a);
    expect(s.vote).toBeNull();
    expect(s.former!.map((p) => p.name)).toEqual(['Cleo']);
    expect(JSON.stringify(s)).not.toContain('token');
  });

  it('fails as soon as it cannot pass, then waits before a new vote on the same player', () => {
    const { h, ids: [a, b, c], vote, here, lastErr } = table(['Ana', 'Bob', 'Cleo']);
    h.handle(a, { t: 'voteStart', playerId: c });
    vote(b, false);
    vote(h.hostId, false);
    expect(here(c)).toBe(true);
    expect(h.snapshotFor(a).vote).toBeNull();
    h.handle(a, { t: 'voteStart', playerId: c });
    expect(lastErr(a)).toEqual({ t: 'error', key: 'err.voteAgain' });
    vi.advanceTimersByTime(VOTE_COOLDOWN_MS + 1);
    h.handle(a, { t: 'voteStart', playerId: c });
    expect(h.snapshotFor(a).vote).not.toBeNull();
  });

  it('closes by itself when time runs out', () => {
    const { h, ids: [a, , c], here } = table(['Ana', 'Bob', 'Cleo']);
    h.handle(a, { t: 'voteStart', playerId: c });
    vi.advanceTimersByTime(VOTE_MS + 100);
    expect(h.snapshotFor(a).vote).toBeNull();
    expect(here(c)).toBe(true);
    expect(h.room.chat!.at(-1)!.sys).toBe('chat.voteFailed');
  });

  it('never targets the host, a robot or yourself, and one vote at a time', () => {
    const { h, ids: [a, b], lastErr } = table(['Ana', 'Bob', 'Cleo']);
    for (const id of [h.hostId, a, 'nobody']) {
      h.handle(a, { t: 'voteStart', playerId: id });
      expect(lastErr(a)).toEqual({ t: 'error', key: 'err.voteWho' });
    }
    h.handle(a, { t: 'voteStart', playerId: b });
    h.handle(b, { t: 'voteStart', playerId: a });
    expect(lastErr(b)).toEqual({ t: 'error', key: 'err.voteBusy' });
  });

  it('alone against one opponent: only if they are away or stopped playing', () => {
    const { h, ids: [a], here, lastErr } = table(['Ana']);
    h.handle(h.hostId, { t: 'voteStart', playerId: a });
    expect(here(a)).toBe(true);
    expect(lastErr(h.hostId)).toEqual({ t: 'error', key: 'err.voteAlone' });
    h.disconnected(a);
    h.handle(h.hostId, { t: 'voteStart', playerId: a });
    expect(here(a)).toBe(false);
    expect(h.room.status).toBe('ended');
    expect(h.room.winners).toEqual([h.hostId]);
  });

  it('alone: a connected player who holds up the game can be removed after a while', () => {
    const { h, ids: [a], here } = table(['Ana'], 'chess');
    // whoever is to move, try the vote from the other side
    const due = h.snapshotFor(h.hostId).activePlayers[0];
    if (due !== a) {
      h.handle(h.hostId, { t: 'action', action: GAMES.chess.bot!(h.room.state, h.hostId, seeded(1)) });
    }
    expect(h.snapshotFor(h.hostId).activePlayers).toEqual([a]);
    vi.advanceTimersByTime(GAMES.chess.stallMs! - 1000);
    h.handle(h.hostId, { t: 'voteStart', playerId: a });
    expect(here(a)).toBe(true);
    vi.advanceTimersByTime(1000);
    h.handle(h.hostId, { t: 'voteStart', playerId: a });
    expect(here(a)).toBe(false);
  });

  it('tells the table how long a player has kept it waiting, and starts over when they play', () => {
    const { h } = table(['Ana', 'Bob']);
    const [due] = h.snapshotFor(h.hostId).activePlayers;
    vi.advanceTimersByTime(100_000);
    expect(h.snapshotFor(h.hostId).waited).toEqual({ [due]: 100_000 });
    h.handle(due, { t: 'action', action: GAMES.cascade.bot!(h.room.state, due, seeded(1)) });
    expect(Object.values(h.snapshotFor(h.hostId).waited!)).toEqual([0]);
  });

  it('voters dropping out cannot turn one vote into a majority', () => {
    const { h, ids: [a, b], here } = table(['Ana', 'Bob']);
    h.handle(a, { t: 'voteStart', playerId: b });
    h.handle(a, { t: 'chat', text: 'hm' });
    h.disconnected(a);
    expect(here(b)).toBe(true);
    expect(h.snapshotFor(b).vote).toBeNull();
  });

  it('someone voted out cannot take the seat back, but can join the next game', () => {
    const { h, ids: [a, b, c], tokens, vote } = table(['Ana', 'Bob', 'Cleo']);
    h.disconnected(c);
    h.handle(a, { t: 'voteStart', playerId: c });
    vote(b, true);
    expect(h.hello('Cleo', tokens[2])).toEqual({ ok: false, error: 'closed.voted' });
    expect(h.hello('Cleo')).toEqual({ ok: false, error: 'err.inProgress' });
    h.handle(h.hostId, { t: 'rematch' });
    expect(h.hello('Cleo', tokens[2]).ok).toBe(true);
  });

  // Every family game must carry on, to a proper end, without the removed player.
  // (Games against the clock have the same test in their own folder.)
  const games = Object.values(GAMES).filter((g) => !g.solo && g.bot && !g.live && g.id !== 'lettra' && g.maxPlayers >= 4);
  for (const g of games) {
    for (const n of [3, 4, Math.min(10, g.maxPlayers)]) {
      it(`${g.id}, ${n} players: goes on after removing whoever is to play`, () => {
        for (let seed = 1; seed <= 4; seed++) {
          const { h, vote, here } = table(Array.from({ length: n - 1 }, (_, i) => 'P' + i), g.id, seed);
          const rng = seeded(seed * 7);
          let removed = 0;
          for (let step = 0; step < 20000 && h.room.status === 'playing'; step++) {
            const due = h.game.activePlayers(h.room.state);
            expect(due.length).toBeGreaterThan(0);
            for (const id of due) expect(here(id)).toBe(true);
            const target = due.find((id) => id !== h.hostId);
            if (target && step >= seed * 9 && removed < n - 2) {
              const others = h.room.players.filter((p) => p.id !== target).map((p) => p.id);
              const from = others[0];
              if (others.length >= 2) {
                h.handle(from, { t: 'voteStart', playerId: target });
                for (const o of others.slice(1)) if (h.snapshotFor(o).vote) vote(o, true);
                expect(here(target)).toBe(false);
                removed++;
                continue;
              }
            }
            let moved = false;
            for (const id of due) {
              const act = g.bot!(h.room.state, id, rng);
              if (act == null) continue;
              h.handle(id, { t: 'action', action: act });
              moved = true;
              break;
            }
            expect(moved).toBe(true);
          }
          expect(removed).toBeGreaterThan(0);
          expect(h.room.status).toBe('ended');
          for (const w of h.room.winners!) expect(here(w)).toBe(true);
        }
      }, 60000);
    }
  }
});
