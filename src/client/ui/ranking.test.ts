import { describe, expect, it } from 'vitest';
import type { PublicPlayer } from '../../shared/types';
import { ranking } from './ranking';

const players = (...ids: string[]): PublicPlayer[] => ids.map((id, i) => ({ id, name: id, connected: true, isHost: i === 0, color: i }));
const places = (r: ReturnType<typeof ranking>) => r.map((x) => `${x.id}${x.place}`).join(' ');

describe('final ranking', () => {
  it('uses the points of the standings', () => {
    const standings = [{ id: 'b', score: 9 }, { id: 'c', score: 7 }, { id: 'a', score: 2 }];
    expect(places(ranking({ winners: ['b'], players: players('a', 'b', 'c'), view: { standings } }))).toBe('b1 c2 a3');
  });
  it('uses the scores of the players when there are no standings', () => {
    const view = { players: [{ id: 'a', score: 100 }, { id: 'b', score: 300 }, { id: 'c', score: 200 }] };
    expect(places(ranking({ winners: ['b'], players: players('a', 'b', 'c'), view }))).toBe('b1 c2 a3');
  });
  it('ranks Cascade by the cards left', () => {
    const view = { players: [{ id: 'a', stockCount: 6 }, { id: 'b', stockCount: 0 }, { id: 'c', stockCount: 2 }] };
    const r = ranking({ winners: ['b'], players: players('a', 'b', 'c'), view });
    expect(places(r)).toBe('b1 c2 a3');
    expect(r[1]!.score).toBeUndefined();
  });
  it('shares places between equal players', () => {
    const standings = [{ id: 'a', score: 9 }, { id: 'b', score: 9 }, { id: 'c', score: 4 }, { id: 'd', score: 4 }];
    expect(places(ranking({ winners: ['a', 'b'], players: players('a', 'b', 'c', 'd'), view: { standings } }))).toBe('a1 b1 c3 d3');
    expect(places(ranking({ winners: ['a'], players: players('a', 'b', 'c', 'd'), view: { standings } }))).toBe('a1 b2 c3 d3');
  });
  it('puts the loser of a two-player board game second, and nobody after a draw', () => {
    expect(places(ranking({ winners: ['b'], players: players('a', 'b'), view: {} }))).toBe('b1 a2');
    expect(ranking({ winners: [], players: players('a', 'b'), view: {} })).toEqual([]);
  });
  it('leaves out players who left when the game keeps standings', () => {
    expect(places(ranking({ winners: ['a'], players: players('a', 'b', 'c'), view: { standings: [{ id: 'a', score: 1 }, { id: 'c', score: 0 }] } }))).toBe('a1 c2');
  });
});
