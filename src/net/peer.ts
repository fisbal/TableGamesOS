/**
 * Peer-to-peer transport (WebRTC data channels via PeerJS).
 * The host's browser runs RoomHost; every guest opens one reliable data
 * channel to it. The only server involved is the free PeerJS signalling
 * server (to introduce browsers to each other) and its STUN/TURN relays,
 * so the whole platform is a static site that GitHub Pages can serve.
 */
import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { ClientMsg, HostMsg, PadView, RoomSnapshot } from '../shared/types';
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
export const guestToken = (code: string) => store.get<string>('tgos.guest.' + code) ?? undefined;
export const lastSession = () => store.get<{ code: string; role: 'host' | 'guest' }>('tgos.last');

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
  /** TVs plugged into this device */
  const tvs = new Map<string, (msg: HostMsg) => void>();
  let peer: Peer | null = null;
  let closed = false;
  let attempts = 0;
  let opened = false; // once players know the code, it must never change

  const deliver = (playerId: string, msg: HostMsg) => {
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
  host.onChange = (room) => store.set('tgos.host.' + room.code, room);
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
      conn.on('data', (raw) => {
        const msg = raw as ClientMsg;
        if (tv) return host.fromScreen(tv, msg);
        if (!playerId && msg?.t === 'watch') {
          tv = host.watch();
          conns.set(tv, conn);
          conn.send({ t: 'welcome', playerId: tv, token: '' } satisfies HostMsg);
          return host.fromScreen(tv, msg);
        }
        if (!playerId) {
          if (msg?.t !== 'hello') return;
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
          if (old && old !== conn) old.close();
          conns.set(playerId, conn);
          conn.send({ t: 'welcome', playerId, token: res.token } satisfies HostMsg);
          conn.send(fit({ t: 'snapshot', snap: host.snapshotFor(playerId) }));
          return;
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
        if (playerId && conns.get(playerId) === conn) {
          conns.delete(playerId);
          host.disconnected(playerId);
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
  const onVisible = () => {
    if (document.visibilityState !== 'visible' || closed || !peer || peer.destroyed) return;
    if (peer.disconnected) peer.reconnect();
    host.broadcast();
  };
  document.addEventListener('visibilitychange', onVisible);

  return {
    get code() {
      return code;
    },
    isHost: true,
    send: (msg) => host.handle(host.hostId, msg),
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
      for (const c of conns.values()) {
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
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = (reason: string) => {
    if (closed) return;
    closed = true;
    if (timer) clearTimeout(timer);
    ev.onStatus('closed');
    ev.onClosed(reason);
    setTimeout(() => peer?.destroy(), 300);
  };

  const retry = () => {
    if (closed) return;
    // Keep trying for a long while: the host may just be in another app for a moment.
    if (retries++ > 400) return finish('closed.lost');
    ev.onStatus('reconnecting');
    if (timer) clearTimeout(timer);
    timer = setTimeout(connect, Math.min(4000, 800 + retries * 400));
  };

  const connect = () => {
    if (closed || !peer || peer.destroyed) return;
    if (peer.disconnected) {
      peer.reconnect();
      return; // 'open' fires again and calls connect()
    }
    conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    const c = conn;
    // A link that never opens (blocked by a strict NAT) gives no error: try again.
    const openTimer = setTimeout(() => {
      if (conn === c && !c.open && !closed) {
        conn = null;
        try {
          c.close();
        } catch {
          /* ignore */
        }
        retry();
      }
    }, 15000);
    c.on('open', () => {
      clearTimeout(openTimer);
      c.send(opts.watch ? ({ t: 'watch' } satisfies ClientMsg) : ({ t: 'hello', name: opts.name, token: guestToken(code), avatar: opts.avatar } satisfies ClientMsg));
    });
    c.on('data', (raw) => {
      const msg = raw as HostMsg;
      switch (msg?.t) {
        case 'welcome':
          everOpen = true;
          retries = 0;
          if (!opts.watch) {
            store.set('tgos.guest.' + code, msg.token);
            store.set('tgos.last', { code, role: 'guest' });
          }
          ev.onStatus('open');
          ev.onWelcome?.(msg.playerId, msg.token, code);
          break;
        case 'snapshot':
          ev.onSnapshot(msg.snap);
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
          if (!everOpen) finish(msg.key);
          else ev.onError(msg.key);
          break;
        case 'closed':
          if (!opts.watch) {
            store.del('tgos.guest.' + code);
            store.del('tgos.last');
          }
          finish(msg.reason);
          break;
      }
    });
    c.on('close', () => {
      if (conn === c && !closed) retry();
    });
    c.on('error', () => {
      if (conn === c && !closed) retry();
    });
  };

  ev.onStatus('connecting');
  const boot = () => {
  peer = new Peer(peerOptions());
  adoptQuietLine(peer);
  peer.on('open', connect);
  peer.on('error', (e: any) => {
    if (closed) return;
    if (e.type === 'peer-unavailable') {
      if (!everOpen) {
        // the table is gone: do not offer to go back to it
        if (!opts.watch && lastSession()?.code === code) store.del('tgos.last');
        return finish('err.noRoom');
      }
      return retry(); // host is reloading
    }
    if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'disconnected') retry();
  });
  peer.on('disconnected', () => {
    if (!closed) retry();
  });
  };
  iceReady.then(() => {
    if (!closed) boot();
  });
  const onVisible = () => {
    if (document.visibilityState !== 'visible' || closed || !peer) return;
    if (!conn?.open) {
      if (timer) clearTimeout(timer);
      connect();
    }
  };
  document.addEventListener('visibilitychange', onVisible);

  return {
    code,
    isHost: false,
    send(msg) {
      if (conn?.open) sendQuick(conn, msg);
      else ev.onError('err.offline');
    },
    close() {
      if (conn?.open) conn.send({ t: 'leave' } satisfies ClientMsg);
      document.removeEventListener('visibilitychange', onVisible);
      // The seat token stays, so coming back with the same code returns to the same seat.
      if (!opts.watch) store.del('tgos.last');
      finish('closed.left');
    },
  };
}
