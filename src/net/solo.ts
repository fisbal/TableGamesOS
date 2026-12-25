/**
 * One-player games. Same RoomHost and same rules engine as a family table, but
 * nothing leaves the device: no table code, no connection, works offline.
 * Each game keeps its own unfinished game, ready to continue.
 */
import type { HostMsg } from '../shared/types';
import { RoomHost, type SavedRoom } from './host';
import type { LinkEvents, RoomLink } from './peer';

const KEY = 'tgos.solo.room.';
const OPTS = 'tgos.solo.opts.';
const read = <T,>(k: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode or full: the game still plays, it is just not kept */
  }
};

export const savedSolo = (gameId: string) => {
  const r = read<SavedRoom>(KEY + gameId);
  return r?.status === 'playing' && r.gameId === gameId ? r : null;
};

type Options = Record<string, string | number>;
/** Choices made before the common difficulty levels, put into today's words. */
export function carry(gameId: string, o: Options): Options {
  if (o.level) return o;
  const level =
    gameId === 'klondike' ? (o.draw === 3 ? 'hard' : o.draw === 1 ? 'medium' : '')
    : gameId === 'spider' ? (['', 'easy', 'medium', '', 'expert'][Number(o.suits)] ?? '')
    : (gameId === 'mahjong' || gameId === 'blocks') && o.size ? 'medium'
    : '';
  return level ? { ...o, level } : o;
}

export function soloRoom(opts: { gameId: string; name: string }, ev: LinkEvents): RoomLink {
  const deliver = (_: string, msg: HostMsg) =>
    queueMicrotask(() => {
      if (msg.t === 'snapshot') ev.onSnapshot(msg.snap);
      else if (msg.t === 'error') ev.onError(msg.key);
    });
  const saved = savedSolo(opts.gameId);
  if (saved) saved.options = carry(opts.gameId, saved.options);
  const host = new RoomHost(saved ?? { code: 'SOLO', gameId: opts.gameId, hostName: opts.name }, deliver);
  host.onChange = (room) => {
    write(KEY + room.gameId, room);
    write(OPTS + room.gameId, room.options);
  };
  ev.onStatus('open');
  if (saved) host.broadcast();
  else host.handle(host.hostId, { t: 'newDeal', options: carry(opts.gameId, read<Options>(OPTS + opts.gameId) ?? {}) });
  return {
    code: 'SOLO',
    isHost: true,
    send: (msg) => host.handle(host.hostId, msg),
    close() {
      /* the game stays saved on this device */
    },
  };
}
