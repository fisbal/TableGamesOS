import { describe, expect, it } from 'vitest';
import { RoomHost } from './host';
import { readScan } from './tvbox';

describe('what the camera reads', () => {
  it('finds the TV, the table, or nothing', () => {
    expect(readScan('https://fisbal.github.io/TableGamesOS/remote/?box=123456')).toMatchObject({ box: '123456' });
    expect(readScan('https://fisbal.github.io/TableGamesOS/play/?t=D5CPQ&box=123456')).toMatchObject({ box: '123456', code: 'D5CPQ' });
    const other = readScan('https://example.com/hello');
    expect(other.box ?? other.code).toBeUndefined();
  });
});

describe('a controller finds the seat of its owner', () => {
  it('by the token or the name, and nobody else', () => {
    const h = new RoomHost({ gameId: 'greedy', hostName: 'Martin', code: 'ABCDE' }, () => {});
    expect(h.seatOf('martin', undefined)?.id).toBe(h.hostId);
    expect(h.seatOf('Lucie', undefined)).toBeUndefined();
    expect(h.seatOf('Lucie', h.room.players[0]!.token)?.id).toBe(h.hostId);
  });
});
