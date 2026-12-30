/**
 * Peer-to-peer transport (WebRTC data channels via PeerJS).
 * The host's browser runs RoomHost; every guest opens one reliable data
 * channel to it. The only server involved is the free PeerJS signalling
 * server (to introduce browsers to each other) and its STUN/TURN relays,
 * so the whole platform is a static site that GitHub Pages can serve.
 */
import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { ClientMsg, HostMsg, PadView, RoomSnapshot } from '../shared/types';
import { REMOTE } from '../shared/site';
import { fit } from './fit';
import { RoomHost, newRoomCode, type SavedRoom } from './host';

export type LinkStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface LinkEvents {
  onSnapshot(s: RoomSnapshot): void;
  onError(key: string): void;
  onStatus(s: LinkStatus): void;
  onClosed(reason: string): void;
  onWelcome?(playerId: string, token: string, code: string): void;
  onReact?(from: string, emoji: string, id: number): void;
  /** a player shows off */
  onBrag?(from: string, id: number): void;
  /** live games: a line being drawn */
  onLive?(data: unknown): void;
  /** on a TV: what a player points at with the phone as a gamepad */
  onPad?(from: string, pad: PadView | null): void;
  /** Voice: call set-up from another player, or the sound of a voice message. */
  onVoice?(msg: VoiceMsg): void;
  /** a controller wants to play for this person's seat: answered with `twin` */
  onTwin?(id: string): void;
  /** this controller waits for that answer */
  onHold?(): void;
  /** guests: the phone that runs the table shows another app, or is locked */
  onHostAway?(on: boolean): void;
}

export type VoiceMsg = Extract<HostMsg, { t: 'rtc' | 'clipData' | 'clipGone' }>;

export interface RoomLink {
  send(msg: ClientMsg): void;
  /** Leave the room (guest) or close it (host). */
  close(): void;
  /** Host only: shows the table on this phone's TV, without the network. `ask` passes on what the TV asks for. */
  screen?(show: (msg: HostMsg) => void): { ask(msg: ClientMsg): void; close(): void };
  code: string;
  isHost: boolean;
}

/** Nobody looks at this page now: the phone is locked, or shows another app. In an app that goes on in the background only the focus tells. */
const unseen = () => document.hidden || !document.hasFocus();
/**
 * A phone that is switched off, or an app that Android stops, says no goodbye, and the browser does not tell the others: the TV went on showing
 * the last picture of a table that was gone (Martin, 2026-12-29: "we are locked"). So every guest and TV asks now and then; after a silence it asks once more (`probe`), and no answer means gone.
 */
const ASK_MS = 5000, DEAF_MS = 12_000;
/** how long somebody has to answer "is this controller yours?" */
const TWIN_MS = 45_000;
/**
 * A phone stops a page that nobody looks at, and its links die without a word: they still say "open" when the player comes back, and the game stood still
 * until the table was closed and its code typed again (Martin, 2026-12-29). So the link is tried at once when somebody comes back, when the network
 * changes, and when a move gets no answer. No answer = a completely new line, on which nothing of the old one can weigh.
 */
const ANSWER_MS = 1800, BUSY_MS = 5000, MOVE_MS = 1500;
/** what is said or played while the link is tried waits this long for the table: longer than two tries that fail */
const HOLD_MS = 30_000;


export const PREFIX = 'tgos-';
const env = (import.meta as any).env ?? {};

/**
 * ICE servers. STUN finds each device's public address, which is enough on
 * most home Wi-Fi. Phones on mobile data and many routers sit behind NATs
 * that block direct links: then a TURN relay carries the game traffic.
 * VITE_TURN_API (a Metered "turn/credentials" URL) or VITE_TURN_USER/PASS can
 * replace the relay login at build time.
 */
// Browsers slow down with more than a handful of servers, so keep the list short.
export const STUN: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.relay.metered.ca:80' }];
/**
 * The table's own relay (Metered, global.relay.metered.ca). It is only used when a
 * direct link fails, so its small free allowance goes a long way. Browsers need the
 * login in clear to use it; it is only scrambled here to keep it out of plain-text
 * searches of the repository. It can only relay WebRTC traffic.
 */
const unscramble = (hex: string) => {
  const k = 'tgos-relay';
  let out = '';
  for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ k.charCodeAt((i / 2) % k.length));
  return out;
};
const RELAY_USER = env.VITE_TURN_USER || unscramble('16015e101d11005f5240475f5a171d16015a504c455f5a17');
const RELAY_PASS = env.VITE_TURN_PASS || unscramble('3f520a046233220153564c252d3c4300');
const METERED: RTCIceServer = {
  urls: [
    'turn:global.relay.metered.ca:80',
    'turn:global.relay.metered.ca:80?transport=tcp',
    'turn:global.relay.metered.ca:443',
    'turns:global.relay.metered.ca:443?transport=tcp',
  ],
  username: RELAY_USER,
  credential: RELAY_PASS,
};
let iceServers: RTCIceServer[] = [...STUN, METERED];
export const iceReady: Promise<void> = (async () => {
  if (!env.VITE_TURN_API || typeof fetch === 'undefined') return;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(env.VITE_TURN_API, { signal: ctl.signal });
    clearTimeout(t);
    const list = (await r.json()) as RTCIceServer[];
    if (Array.isArray(list) && list.length) iceServers = [STUN[0], ...list];
  } catch {
    /* keep the defaults */
  }
})();

export function peerOptions(): PeerOptions {
  const config = { iceServers, sdpSemantics: 'unified-plan' } as RTCConfiguration;
  // Test switch: localStorage tgos.relay = "only" forces every link through the relay.
  try {
    if (localStorage.getItem('tgos.relay') === 'only') config.iceTransportPolicy = 'relay';
  } catch {
    /* ignore */
  }
  const o: PeerOptions = { debug: 0, config };
  if (env.VITE_PEER_HOST) {
    o.host = env.VITE_PEER_HOST;
    o.port = Number(env.VITE_PEER_PORT || 443);
    o.path = env.VITE_PEER_PATH || '/';
    o.secure = env.VITE_PEER_SECURE !== 'false';
  }
  return o;
}

export const store = {
  get<T>(k: string): T | null {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null');
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
  del(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export const savedHostRoom = (code: string) => store.get<SavedRoom>('tgos.host.' + code);
/** Forgets every table this device was at, or ran (the controller's Reset). Name, character, TVs and choices stay. */
export function forgetTables() {
  try {
    for (const k of Object.keys(localStorage)) if (/^tgos\.(last$|host\.|guest\.|line\.(?!box))/.test(k)) localStorage.removeItem(k);
  } catch {
    /* private mode */
  }
}
export const guestToken = (code: string) => store.get<string>('tgos.guest.' + code) ?? undefined;
export const lastSession = () => store.get<{ code: string; role: 'host' | 'guest'; at?: number }>('tgos.last');
/** This device was at its table a moment ago: an app that the phone closed goes straight back there. */
const stillHere = (code: string) => {
  const last = lastSession();
  if (last?.code === code) store.set('tgos.last', { ...last, at: Date.now() });
};

/**
 * When a device comes back while the signalling server still holds its old line (phones often vanish
 * without a goodbye), the server hands the line over but says nothing, and PeerJS would wait for its
 * "OPEN" for ever. A line that stays connected and is not refused within three seconds is ours.
 */
export function adoptQuietLine(p: Peer) {
  const inner = p as unknown as { socket?: { _socket?: WebSocket }; _handleMessage?(m: { type: string }): void };
  let quiet = 0;
  const id = setInterval(() => {
    if (p.destroyed) return clearInterval(id);
    if (p.open || p.disconnected || inner.socket?._socket?.readyState !== 1) return void (quiet = 0);
    if (++quiet < 3) return;
    quiet = 0;
    inner._handleMessage?.({ type: 'OPEN' });
  }, 1000);
}

/**
 * On Wi-Fi a packet is lost now and then. The browser notices at once when others follow, but after a single one it waits up to half a second:
 * that was the lag that came "sometimes" with the joystick (Martin, 2026-12-29), and then several steps arrived together. So a few tiny
 * packets follow each message; a device with an older version of the page takes no notice of them. With 3% loss: 420 ms became 80 ms.
 */
const following = new WeakMap<DataConnection, ReturnType<typeof setTimeout>[]>();
export function sendQuick(c: DataConnection, msg: unknown) {
  c.send(msg);
  following.get(c)?.forEach(clearTimeout);
  following.set(c, [15, 30, 45, 60].map((ms) => setTimeout(() => c.open && c.send({ t: 'tick' }), ms)));
}

/**
 * About one time in a hundred the browser of the device that is called cannot answer ("Fingerprint provided but no identity available", in Chrome) and
 * says nothing, and the caller waited 18 seconds. An answer normally takes a moment, so without one the call is made again.
 */
export function unanswered(c: DataConnection, tries: number, redo: () => void) {
  setTimeout(() => !c.open && c.peerConnection?.signalingState === 'have-local-offer' && redo(), Math.min(12_000, 4000 + 2000 * tries));
}

/* ------------------------------------------------------------------ host */

/** Proves to the signalling server that a reconnecting or reloaded host is the same device. */
export function lineToken(code: string): string {
  const key = 'tgos.line.' + code;
  let token = store.get<string>(key);
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    store.set(key, token);
  }
  return token;
}

export function hostRoom(
  opts: { gameId: string; name: string; avatar?: string; options?: Record<string, string | number>; restore?: SavedRoom },
  ev: LinkEvents,
): RoomLink {
  let code = opts.restore?.code ?? newRoomCode();
  const conns = new Map<string, DataConnection>();
  /** controllers of people who also sit here with another device: they see and play the same seat (Martin, 2026-12-29: "I want the table be playable with remote") */
  const twins = new Map<string, Set<DataConnection>>();
  /** guests whose device is out of sight */
  const away = new Set<string>();
  const asked = new Map<string, (yes: boolean) => void>();
  /** TVs plugged into this device */
  const tvs = new Map<string, (msg: HostMsg) => void>();
  let peer: Peer | null = null;
  let closed = false;
  let attempts = 0;
  let opened = false; // once players know the code, it must never change

  /** what a controller gets: all but the live voice, which stays on the other device */
  const forTwin = (msg: HostMsg): HostMsg | null =>
    msg.t === 'rtc' || msg.t === 'twinAsk' ? null : msg.t === 'snapshot' ? { t: 'snapshot', snap: { ...msg.snap, voice: false, twin: true } } : msg;
  const deliver = (playerId: string, msg: HostMsg) => {
    const also = twins.get(playerId)?.size ? forTwin(msg) : null;
    if (also) for (const c of twins.get(playerId)!) if (c.open) sendQuick(c, fit(also));
    if (playerId === host.hostId) {
      queueMicrotask(() => {
        if (msg.t === 'snapshot') ev.onSnapshot(msg.snap);
        else if (msg.t === 'error') ev.onError(msg.key);
        else if (msg.t === 'react') ev.onReact?.(msg.from, msg.emoji, msg.id);
        else if (msg.t === 'brag') ev.onBrag?.(msg.from, msg.id);
        else if (msg.t === 'live') ev.onLive?.(msg.data);
        else if (msg.t === 'rtc' || msg.t === 'clipData' || msg.t === 'clipGone') ev.onVoice?.(msg);
      });
      return;
    }
    const show = tvs.get(playerId);
    if (show) return show(msg);
    const c = conns.get(playerId);
    if (c?.open) sendQuick(c, fit(msg));
  };

  const host = new RoomHost(opts.restore ?? { code, gameId: opts.gameId, hostName: opts.name, avatar: opts.avatar }, deliver);
  if (opts.restore && opts.avatar) host.handle(host.hostId, { t: 'avatar', avatar: opts.avatar });
  if (!opts.restore && opts.options) host.handle(host.hostId, { t: 'options', options: opts.options });
  // Test switch: localStorage tgos.botms = how long robots think, so that a long round at a full table can be played to its end.
  const pace = Number(store.get('tgos.botms'));
  if (pace > 0) {
    host.botDelay = pace;
    host.schedule = (fn, ms) => setTimeout(fn, Math.min(ms, pace));
  }
  host.prepareGame().catch(() => {});
  host.onChange = (room) => (store.set('tgos.host.' + room.code, room), stillHere(room.code));
  // at once: a table opened again before anybody did anything must be found too
  host.onChange(host.room);
  store.set('tgos.last', { code, role: 'host' });

  const start = async () => {
    ev.onStatus(attempts ? 'reconnecting' : 'connecting');
    await iceReady;
    if (closed) return;
    // The same token lets this device take its own code back at once: with a new one the
    // signalling server keeps the old line reserved for up to a minute and a half.
    const p = new Peer(PREFIX + code, { ...peerOptions(), token: lineToken(code) });
    let met = false; // this line reached the signalling server at least once
    peer = p;
    adoptQuietLine(p);
    p.on('open', () => {
      met = true;
      attempts = 0;
      opened = true;
      ev.onStatus('open');
      ev.onWelcome?.(host.hostId, host.room.players[0].token, code);
      host.broadcast();
      host.driveBots();
    });
    peer.on('connection', (conn) => {
      let playerId: string | null = null;
      let tv: string | null = null;
      let twin = false, held = false;
      // the browser feels a link getting weak long before it gives it up
      (conn as unknown as { on(e: string, f: (s: string) => void): void }).on('iceStateChanged', (s) => {
        if (playerId && !twin && conns.get(playerId) === conn) host.absent(playerId, 'link', s === 'disconnected');
      });
      /** this controller plays for that seat from now on */
      const pair = (id: string) => {
        const seat = host.room.players.find((x) => x.id === id);
        if (!seat || !conn.open) return;
        playerId = id;
        twin = true;
        (twins.get(id) ?? twins.set(id, new Set()).get(id)!).add(conn);
        conn.send({ t: 'welcome', playerId: id, token: seat.token } satisfies HostMsg);
        conn.send(fit(forTwin({ t: 'snapshot', snap: host.snapshotFor(id) })!));
      };
      /** `false`: no twin, the usual hello follows */
      const twinOf = (msg: Extract<ClientMsg, { t: 'hello' }>, hello: () => void): boolean => {
        const seat = msg.remote ? host.seatOf(msg.name, msg.token) : undefined;
        if (!seat || (seat.id !== host.hostId && !conns.get(seat.id)?.open)) return false;
        if (seat.token === msg.token || (seat.id === host.hostId ? unseen() : away.has(seat.id))) return pair(seat.id), true;
        // the same name is no proof, and cards are secret: the person is asked on the device they play with
        const id = Math.random().toString(36).slice(2);
        const end = (yes: boolean | null) => {
          if (!asked.delete(id)) return;
          clearTimeout(timer);
          if (yes) pair(seat.id);
          else if (yes === false) (held = false), hello();
          else if (conn.open) conn.send({ t: 'error', key: 'err.twin' } satisfies HostMsg), setTimeout(() => conn.close(), 300);
        };
        const timer = setTimeout(() => end(null), TWIN_MS);
        asked.set(id, end);
        held = true;
        conn.send({ t: 'hold' } satisfies HostMsg);
        if (seat.id === host.hostId) ev.onTwin?.(id);
        else deliver(seat.id, { t: 'twinAsk', id });
        return true;
      };
      conn.on('data', (raw) => {
        const msg = raw as ClientMsg;
        if (msg?.t === 'there') return void conn.send({ t: 'here', id: msg.id, away: document.hidden } satisfies HostMsg);
        if (tv) return host.fromScreen(tv, msg);
        if (!playerId && msg?.t === 'watch') {
          tv = host.watch();
          conns.set(tv, conn);
          conn.send({ t: 'welcome', playerId: tv, token: '' } satisfies HostMsg);
          return host.fromScreen(tv, msg);
        }
        if (!playerId) {
          if (msg?.t !== 'hello' || held) return;
          const hello = () => {
            const res = host.hello(msg.name, msg.token, msg.avatar);
          if (!res.ok) {
            // Voted out while offline: tell the device to stop reconnecting.
            const out: HostMsg = res.error.startsWith('closed.') ? { t: 'closed', reason: res.error } : { t: 'error', key: res.error };
            conn.send(out);
            setTimeout(() => conn.close(), 300);
            return;
          }
          playerId = res.playerId;
          const old = conns.get(playerId);
          // First the new link, then the end of the old one: the other way round, the end of the old link marked the player who had just come back as
          // gone, and the table never told them anything again (the game "stuck" of 2026-12-29).
          conns.set(playerId, conn);
          if (old && old !== conn) old.close();
          conn.send({ t: 'welcome', playerId, token: res.token } satisfies HostMsg);
          conn.send(fit({ t: 'snapshot', snap: host.snapshotFor(playerId) }));
          };
          if (!twinOf(msg, hello)) hello();
          return;
        }
        if (msg.t === 'twin') return asked.get(msg.id)?.(!!msg.yes);
        if (msg.t === 'away') {
          if (msg.on) away.add(playerId);
          else away.delete(playerId);
          if (!twin) host.absent(playerId, 'hidden', !!msg.hidden);
          return;
        }
        if (twin) {
          if (msg.t === 'close') {
            if (playerId !== host.hostId) return;
            link.close();
            return ev.onClosed('closed.remote');
          }
          // the controller is put down, the seat stays with the other device
          if (msg.t === 'leave' && (playerId === host.hostId || conns.has(playerId))) return void setTimeout(() => conn.close(), 100);
          if (msg.t === 'voice') return;
        }
        host.handle(playerId, msg);
        if (msg.t === 'leave') {
          conns.delete(playerId);
          setTimeout(() => conn.close(), 300);
        }
      });
      conn.on('close', () => {
        if (tv) {
          conns.delete(tv);
          host.unwatch(tv);
        }
        if (!playerId) return;
        const others = twins.get(playerId);
        if (others?.delete(conn)) {
          host.handle(playerId, { t: 'pad', pad: null });
          if (playerId !== host.hostId && !others.size && !conns.has(playerId)) host.disconnected(playerId);
        } else if (conns.get(playerId) === conn) {
          conns.delete(playerId);
          away.delete(playerId);
          if (!others?.size) host.disconnected(playerId);
        }
      });
    });
    peer.on('disconnected', () => {
      // Lost the signalling server only: existing games keep running.
      if (!closed && met) setTimeout(() => !closed && !p.destroyed && p.disconnected && p.reconnect(), 2000);
    });
    peer.on('error', (e: any) => {
      if (closed) return;
      if (e.type === 'unavailable-id') {
        peer?.destroy();
        if (!opts.restore && !opened && attempts < 3) {
          // Someone already uses this code: pick another one.
          store.del('tgos.line.' + code);
          code = newRoomCode();
          host.room.code = code;
          store.set('tgos.last', { code, role: 'host' });
        }
        attempts++;
        // A reloaded host's old id takes a few seconds to be released.
        setTimeout(start, opts.restore || opened ? 3000 : 200);
        return;
      }
      if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') {
        ev.onStatus('reconnecting');
        // Never destroy a line that worked: that would also cut the direct links to the guests.
        if (met && !p.destroyed) return; // 'disconnected' follows and reconnects
        attempts++;
        p.destroy();
        setTimeout(start, Math.min(10000, 1000 * attempts));
      }
    });
  };
  start();
  let left = 0;
  /** The line to the signalling server may be dead without a word: guests could no longer come in. A new one leaves the direct links alone. */
  const renew = () => {
    if (closed || !peer || peer.destroyed || document.hidden) return;
    if (!peer.disconnected && peer.open) peer.disconnect(); // 'disconnected' follows, and would only try again in 2 s
    if (peer.disconnected) peer.reconnect();
  };
  const onVisible = () => {
    for (const c of conns.values()) if (c.open) c.send({ t: 'hostAway', on: document.hidden } satisfies HostMsg);
    if (document.hidden) return stillHere(code), void (left = Date.now());
    if (closed || !peer || peer.destroyed) return;
    if (peer.disconnected || Date.now() - left > 10_000) renew();
    host.broadcast();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', renew);

  const link: RoomLink = {
    get code() {
      return code;
    },
    isHost: true,
    send: (msg) => (msg.t === 'twin' ? asked.get(msg.id)?.(msg.yes) : host.handle(host.hostId, msg)),
    screen(show) {
      const id = host.watch();
      tvs.set(id, show);
      return {
        ask: (msg) => host.fromScreen(id, msg),
        close() {
          tvs.delete(id);
          host.unwatch(id);
        },
      };
    },
    close() {
      closed = true;
      host.stop();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', renew);
      for (const c of [...conns.values(), ...[...twins.values()].flatMap((x) => [...x])]) {
        try {
          c.send({ t: 'closed', reason: 'closed.hostLeft' } satisfies HostMsg);
        } catch {
          /* ignore */
        }
      }
      store.del('tgos.host.' + code);
      store.del('tgos.line.' + code);
      store.del('tgos.last');
      setTimeout(() => peer?.destroy(), 300);
    },
  };
  return link;
}

/* ----------------------------------------------------------------- guest */

/** `watch`: this device is the TV. It takes no seat, and leaves this device's own seat and last table alone. */
export function joinRoom(opts: { code: string; name: string; avatar?: string; watch?: boolean }, ev: LinkEvents): RoomLink {
  const code = opts.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  let peer: Peer | null = null;
  let conn: DataConnection | null = null;
  let closed = false;
  let everOpen = false;
  let retries = 0;
  /** the table runs in another window of this same browser: its way back belongs to that window */
  const own = () => !!savedHostRoom(code);
  /** the next try, and the end of the one going on */
  let timer: ReturnType<typeof setTimeout> | undefined, limit: ReturnType<typeof setTimeout> | undefined;
  let triedAt = 0;
  /** the question that must be answered now: its number, and the wait for the answer */
  let trying: { id: number; timer: ReturnType<typeof setTimeout> } | null = null;
  let asks = 0;
  /** since when there is no link; what the host's phone said last about itself */
  let lost = 0, hostAway = false;
  /** the last move without an answer yet */
  let doubt: ReturnType<typeof setTimeout> | undefined;
  /** what was said and played while nobody knew whether the link lives; `seen` = the board it was meant for */
  let held: { msg: ClientMsg; at: number; seen: string; sent?: boolean }[] = [];
  let seen = '';

  const finish = (reason: string) => {
    if (closed) return;
    closed = true;
    calm();
    clearTimeout(timer);
    clearTimeout(limit);
    unlisten.abort();
    ev.onStatus('closed');
    ev.onClosed(reason);
    setTimeout(() => peer?.destroy(), 300);
  };

  const calm = () => {
    if (trying) clearTimeout(trying.timer);
    trying = null;
    clearTimeout(doubt);
  };
  const ask = () => {
    const id = ++asks;
    if (conn?.open) sendQuick(conn, { t: 'there', id } satisfies ClientMsg);
    return id;
  };
  /** Does the link still live? An answer to this very question counts, not something that was on its way before the phone slept. */
  const probe = (ms = BUSY_MS) => {
    if (closed || trying || !conn?.open) return;
    trying = { id: ask(), timer: setTimeout(() => ((trying = null), again(0, true)), ms) };
  };

  /** `anew`: also a new line to the signalling server. One that has just answered can be kept. */
  const again = (wait: number, anew: boolean) => {
    if (closed) return;
    calm();
    clearTimeout(limit);
    lost ||= Date.now();
    const old = conn;
    conn = null;
    old?.close();
    if (anew) {
      const p = peer;
      peer = null;
      p?.destroy();
    }
    ev.onStatus('reconnecting');
    clearTimeout(timer);
    timer = setTimeout(connect, wait);
  };
  const retry = (anew = true) => {
    if (closed) return;
    // Keep trying for a long while: the host may just be in another app for a moment.
    if (!document.hidden && retries++ > 400) return finish('closed.lost');
    again(Math.min(4000, 300 + retries * 500), anew);
  };

  const connect = () => {
    if (closed) return;
    triedAt = Date.now();
    clearTimeout(limit);
    // A link that never opens (blocked by a strict NAT, a server that does not answer) gives no error: try again. The first time may take long.
    limit = setTimeout(() => retry(), everOpen && retries % 3 < 2 ? 6000 + 2000 * (retries % 3) : 18_000);
    if (peer?.open) dial(peer);
    else boot();
  };

  const dial = (p: Peer) => {
    const c = (conn = p.connect(PREFIX + code, { reliable: true, serialization: 'json' }));
    let heard = 0, asked = 0, first = true, dealt = false;
    unanswered(c, retries, () => conn === c && !closed && retry(!p.open));
    c.on('open', () => {
      if (conn !== c) return c.close();
      c.send(opts.watch ? ({ t: 'watch' } satisfies ClientMsg) : ({ t: 'hello', name: opts.name, token: guestToken(code), avatar: opts.avatar, ...(REMOTE && { remote: true }) } satisfies ClientMsg));
      ask();
      // every host answers a TV
      if (opts.watch) heard = Date.now();
    });
    const pulse = setInterval(() => {
      if (conn !== c || closed) return clearInterval(pulse);
      if (!c.open) return;
      const now = Date.now(), slept = now - asked > ASK_MS * 3;
      asked = now;
      if (!opts.watch) stillHere(code);
      // this device itself slept: a new chance, but a short one
      if (slept && heard) return (heard = now), probe(ANSWER_MS);
      // a host with an older version never answers `there`: it is not judged
      if (heard && now - heard > (hostAway ? DEAF_MS / 2 : DEAF_MS)) return probe();
      ask();
    }, ASK_MS);
    asked = Date.now();
    c.on('data', (raw) => {
      if (conn !== c || closed) return;
      const msg = raw as HostMsg;
      if (heard) heard = Date.now();
      clearTimeout(limit);
      const hello = first;
      if (msg?.t !== 'here') first = false;
      switch (msg?.t) {
        case 'here':
          heard = Date.now();
          ev.onHostAway?.((hostAway = !!msg.away));
          if (trying && (msg.id === undefined || msg.id >= trying.id)) {
            calm();
            // it was never gone: what waited goes on its way, in order
            for (const h of held.splice(0)) if (!h.sent) deliver(h.msg);
          }
          break;
        case 'hostAway':
          ev.onHostAway?.((hostAway = msg.on));
          break;
        case 'welcome':
          everOpen = true;
          retries = lost = 0;
          if (!opts.watch) {
            store.set('tgos.guest.' + code, msg.token);
            if (!own()) store.set('tgos.last', { code, role: 'guest' });
          }
          look();
          ev.onStatus('open');
          ev.onWelcome?.(msg.playerId, msg.token, code);
          break;
        case 'snapshot': {
          clearTimeout(doubt);
          seen = JSON.stringify(msg.snap.view);
          ev.onSnapshot(msg.snap);
          // Back on a new line: a move that got lost is made again, if the board is still the one it was meant for.
          const now = Date.now();
          if (dealt) held = held.filter((h) => !h.sent || h.seen === seen);
          else for (const h of held.splice(0)) if (now - h.at < HOLD_MS && (h.msg.t === 'chat' || h.seen === seen)) deliver(h.msg);
          dealt = true;
          break;
        }
        case 'hold':
          ev.onHold?.();
          break;
        case 'twinAsk':
          ev.onTwin?.(msg.id);
          break;
        case 'react':
          ev.onReact?.(msg.from, msg.emoji, msg.id);
          break;
        case 'brag':
          ev.onBrag?.(msg.from, msg.id);
          break;
        case 'pad':
          ev.onPad?.(msg.from, msg.pad);
          break;
        case 'live':
          ev.onLive?.(msg.data);
          break;
        case 'rtc':
        case 'clipData':
        case 'clipGone':
          ev.onVoice?.(msg);
          break;
        case 'error':
          clearTimeout(doubt);
          held = [];
          // refused at the door, now or when coming back: asking again every few seconds would not help
          if (!everOpen || hello) finish(msg.key);
          else ev.onError(msg.key);
          break;
        case 'closed':
          if (!opts.watch) {
            store.del('tgos.guest.' + code);
            if (!own()) store.del('tgos.last');
          }
          finish(msg.reason);
          break;
      }
    });
    c.on('close', () => conn === c && !closed && retry(!everOpen || !p.open));
    c.on('error', () => conn === c && !closed && retry(!everOpen || !p.open));
    // the network changed (Wi-Fi to mobile data), or is very weak
    (c as unknown as { on(e: string, f: (s: string) => void): void }).on('iceStateChanged', (st) => conn === c && st === 'disconnected' && probe());
  };

  ev.onStatus('connecting');
  const boot = () => {
    const p = new Peer('g' + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''), peerOptions());
    const before = peer;
    peer = p;
    before?.destroy();
    adoptQuietLine(p);
    p.on('open', () => peer === p && !conn && !closed && dial(p));
    p.on('error', (e: any) => {
      if (closed || peer !== p) return;
      if (e.type === 'peer-unavailable') {
        if (!everOpen) {
          // the table is gone: do not offer to go back to it
          if (!opts.watch && lastSession()?.code === code) store.del('tgos.last');
          return finish('err.noRoom');
        }
        if (!conn?.open) retry(false); // host is reloading; the server is well
        return;
      }
      // The line to the server only matters while there is no direct link to the table.
      if (!conn?.open && ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected', 'unavailable-id'].includes(e.type)) retry();
    });
    p.on('disconnected', () => {
      if (!closed && peer === p && !conn?.open) retry();
    });
  };

  const unlisten = new AbortController();
  const { signal } = unlisten;
  /** Somebody looks at this device again, or it has another network. */
  const back = () => {
    if (!opts.watch && !closed) stillHere(code);
    if (closed || document.hidden) return;
    if (conn?.open) return probe(ANSWER_MS);
    // a try that was made just now goes on; one from before the phone slept is worth nothing
    if (triedAt && Date.now() - triedAt < 3000) return;
    retries = 0;
    if (triedAt) again(0, true);
  };
  document.addEventListener('visibilitychange', back, { signal });
  for (const e of ['online', 'pageshow', 'focus']) window.addEventListener(e, back, { signal });
  (navigator as unknown as { connection?: EventTarget }).connection?.addEventListener?.('change', back, { signal });
  // the host must know whether anybody looks at this device: a controller may then take over without a question, and the others are told
  const look = () => !closed && conn?.open && !opts.watch && void conn.send({ t: 'away', on: unseen(), hidden: document.hidden } satisfies ClientMsg);
  document.addEventListener('visibilitychange', look, { signal });
  for (const e of ['focus', 'blur']) window.addEventListener(e, look, { signal });
  iceReady.then(connect);

  const deliver = (msg: ClientMsg) => {
    if (!conn?.open) return;
    sendQuick(conn, msg);
    if (msg.t !== 'action') return;
    // every move is answered, by a new picture of the table or by a refusal
    held = [...held.filter((h) => Date.now() - h.at < HOLD_MS).slice(-20), { msg, at: Date.now(), seen, sent: true }];
    clearTimeout(doubt);
    doubt = setTimeout(() => probe(), MOVE_MS);
  };

  return {
    code,
    isHost: false,
    send(msg) {
      if (conn?.open && !trying) return deliver(msg);
      const kept = msg.t === 'action' || msg.t === 'chat';
      if (kept && (trying || (everOpen && lost && Date.now() - lost < HOLD_MS))) held.push({ msg, at: Date.now(), seen });
      else if (conn?.open) sendQuick(conn, msg);
      else if (!['pad', 'sync', 'watch', 'voice'].includes(msg.t)) ev.onError('err.offline');
    },
    close() {
      if (conn?.open) conn.send({ t: 'leave' } satisfies ClientMsg);
      // The seat token stays, so coming back with the same code returns to the same seat.
      if (!opts.watch && !own()) store.del('tgos.last');
      finish('closed.left');
    },
  };
}
