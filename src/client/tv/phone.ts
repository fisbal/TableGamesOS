/**
 * The phone's side of "Show on TV". The Android app draws a second page on the TV that the phone is connected to (`MBTv`,
 * TvBridge.java in the hub's Android shell): the phone keeps its own page, with the player's cards.
 * A host's phone feeds the TV directly; a guest's phone opens the TV page as one more device that watches the table.
 */
import { useSyncExternalStore } from 'react';
import type { ClientMsg } from '../../shared/types';
import type { RoomLink } from '../../net/peer';

interface Native {
  /** `off` = no TV connected to the phone, `found` = connected, `on` = our table is on it */
  status(): string;
  /** Android's own list of TVs. false = it could not be opened */
  choose(): boolean;
  /** opens the TV page; `code` = the table to watch, '' = this phone feeds it */
  start(code: string): void;
  stop(): void;
  send(json: string): void;
}
export type TvStatus = 'none' | 'off' | 'found' | 'on';

const native = (): Native | undefined => (window as { MBTv?: Native }).MBTv;
const read = (): TvStatus => {
  try {
    const s = native()?.status();
    return s === 'off' || s === 'found' || s === 'on' ? s : 'none';
  } catch {
    return 'none';
  }
};

let status = read();
let link: RoomLink | null = null;
/** the player asked for the TV and is choosing it: start as soon as it answers */
let wanted = false;
let feed: ReturnType<NonNullable<RoomLink['screen']>> | null = null;
const subs = new Set<() => void>();
const news = () => subs.forEach((f) => f());

function unplug() {
  feed?.close();
  feed = null;
}
function plug() {
  unplug();
  const n = native();
  if (n && link?.screen) feed = link.screen((msg) => n.send(JSON.stringify(msg)));
}
function start() {
  wanted = false;
  if (link) native()?.start(link.screen ? '' : link.code);
}

// Android calls this: the TV came or went, or the TV page has something to say.
(window as { __mbTv?: (kind: string, data?: string) => void }).__mbTv = (kind, data) => {
  if (kind === 'say') {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(data ?? '');
    } catch {
      return;
    }
    // a page that starts (again) says `watch` first
    if (msg.t === 'watch') plug();
    feed?.ask(msg);
    return;
  }
  status = read();
  if (status !== 'on') unplug();
  if (status === 'found' && wanted) start();
  news();
};

export const tv = {
  /** The app tells which table is open; without one the TV goes back to showing the phone. */
  at(l: RoomLink | null) {
    if (l === link) return;
    link = l;
    wanted = false;
    if (status !== 'none') native()?.stop();
    unplug();
  },
  /** Opens Android's list of TVs, or starts at once when the phone is already connected to one. */
  show(): boolean {
    status = read();
    if (status === 'found') {
      start();
      return true;
    }
    wanted = true;
    return native()?.choose() ?? false;
  },
  stop() {
    wanted = false;
    native()?.stop();
  },
};

export const useTv = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => status);
