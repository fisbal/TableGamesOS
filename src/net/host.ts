/**
 * RoomHost — the authoritative room, run inside the host's browser.
 * Transport-agnostic: the host page wires it to PeerJS connections (peer.ts),
 * tests wire it to plain functions. Game rules live in GameModule (pure).
 */
import type { ChatMsg, ClientMsg, HostMsg, PadView, PublicPlayer, RoomSnapshot, RoomStatus, Rng, VoteView } from '../shared/types';
import { CLIP_MAX_MS, CLIP_PART, CLIP_PARTS, MAX_PLAYERS } from '../shared/types';
import { GAMES } from '../games/registry';
import { BRAGS, type Memo } from '../games/brag';
import { AVATARS, avatarDef, isAvatar } from '../shared/avatars';

export interface HostPlayer extends PublicPlayer {
  token: string;
}

export interface SavedRoom {
  code: string;
  gameId: string;
  status: RoomStatus;
  players: HostPlayer[];
  options: Record<string, string | number>;
  state: unknown;
  winners: string[] | null;
  rev: number;
  hostId: string;
  chat?: ChatMsg[];
  /** Voted out of the game in progress: names for the boards, tokens to refuse their old seat. */
  former?: HostPlayer[];
  /** Live games: the countdown in progress, and when it started. */
  clock?: { key: string; start: number };
  /** what each player would like to play next */
  wishes?: Record<string, string>;
}

interface Vote {
  id: number;
  target: string;
  ballots: Map<string, boolean>;
  /** yes votes always needed, even if voters drop out meanwhile */
  floor: number;
  endsAt: number;
}

/** How long a vote stays open, and how long before the same player can be voted on again. */
export const VOTE_MS = 60_000;
export const VOTE_COOLDOWN_MS = 60_000;
/** With a single possible voter, the other player must be away or have held up the game this long (default for a game). */
export const STALL_MS = 90_000;

export const PHRASES = ['gg', 'wellPlayed', 'yourTurn', 'hurry', 'oops', 'thanks', 'again', 'hello'];
export const REACTIONS = ['👏', '😂', '😮', '😅', '❤️', '🎉', '😡', '🤞'];
const CHAT_KEEP = 80;
/** Live games: how often the host lets time pass, and how often a drawing in progress is saved. */
export const BEAT_MS = 150;
const LIVE_SAVE_MS = 2_000;
/** Voice messages stay in the host's memory only, the newest ones. */
export const CLIPS_KEEP = 20;
const VOICE_NEWS_MS = 120_000;
export const BOT_NAMES = ['Ada', 'Max', 'Lili', 'Hugo', 'Zoé', 'Léo', 'Nina', 'Oscar', 'Mia'];
export const BOT_PREFIX = '🤖 ';

/** The players show off now and then, not at every turn: the least time between two shows, and between two of the same player. */
export const BRAG_GAP_MS = 45_000;
export const BRAG_AGAIN_MS = 120_000;
/** Robots let the show play before they go on. */
export const BRAG_WAIT_MS = 5_500;

const rid = (n = 10) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};

export function newRoomCode(): string {
  // No look-alike characters (0/O, 1/I/L).
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const a = new Uint8Array(5);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => abc[b % abc.length]).join('');
}

/** The longest name that is still easy to read on the winner's cup. */
export const NAME_MAX = 14;

export function cleanName(name: unknown): string {
  return String(name ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, NAME_MAX)
    .trim();
}

export class RoomHost {
  room: SavedRoom;
  private send: (playerId: string, msg: HostMsg) => void;
  private rng: Rng;
  onChange?: (room: SavedRoom) => void;
  private chatTimes = new Map<string, number[]>();
  private now: () => number = () => Date.now();

  /** How robots wait between moves (tests pass a synchronous scheduler). */
  schedule: (fn: () => void, ms: number) => void = (fn, ms) => setTimeout(fn, ms);
  botDelay = 950;
  private botPending = false;

  private vote: Vote | null = null;
  private voteSeq = 0;
  private voteCooldown = new Map<string, number>();
  /** Since when each active player has been expected to play. */
  private waitingSince = new Map<string, number>();

  private bragSeq = 0;
  private bragMemo: Memo = {};
  private bragTimes = new Map<string, number>();
  private bragLast = -Infinity;

  /** TVs showing the table: they take no seat and see what a stranger may see (`view(state, null)`). */
  private screens = new Set<string>();
  /** the TVs that can be heard */
  private loud = new Set<string>();
  private screenSeq = 0;

  constructor(
    init: SavedRoom | { code: string; gameId: string; hostName: string; avatar?: string },
    send: (playerId: string, msg: HostMsg) => void,
    rng: Rng = Math.random,
  ) {
    this.send = send;
    this.rng = rng;
    if ('players' in init) {
      this.room = init;
      for (const p of this.room.players) {
        p.connected = p.id === this.room.hostId || !!p.bot;
        p.avatar ??= this.freeAvatar(this.room.players); // saved by an older version
        delete p.voice;
        delete p.away;
      }
    } else {
      const game = GAMES[init.gameId];
      if (!game) throw new Error('unknown game');
      const host: HostPlayer = {
        id: 'p_' + rid(6),
        token: rid(16),
        name: cleanName(init.hostName) || 'Host',
        connected: true,
        isHost: true,
        color: 0,
        avatar: isAvatar(init.avatar) ? init.avatar : this.freeAvatar([]),
      };
      this.room = {
        code: init.code,
        gameId: init.gameId,
        status: 'lobby',
        players: [host],
        options: Object.fromEntries(game.options.map((o) => [o.key, o.default])),
        state: null,
        winners: null,
        rev: 1,
        hostId: host.id,
      };
    }
  }

  get hostId() {
    return this.room.hostId;
  }

  get game() {
    return GAMES[this.room.gameId];
  }

  /** A one-player game on its own device: no table, no guests. At a family table the host plays it and everybody looks on. */
  private get alone() {
    return this.room.code === 'SOLO';
  }

  /** How many can sit at the table. Any number of people can look on at a one-player game. */
  private get seats() {
    return this.game.solo && !this.alone ? MAX_PLAYERS : Math.min(MAX_PLAYERS, this.game.maxPlayers);
  }

  /** The person who is here now and has this token, or else this name: a controller may play for the same seat. */
  seatOf(name: string, token?: string): HostPlayer | undefined {
    const here = this.room.players.filter((p) => !p.bot && p.connected), n = cleanName(name).toLowerCase();
    return here.find((p) => !!token && p.token === token) ?? here.find((p) => cleanName(p.name).toLowerCase() === n);
  }

  /** A connection said hello. Returns the player id it now speaks for. */
  hello(name: string, token?: string, avatar?: string): { ok: true; playerId: string; token: string } | { ok: false; error: string } {
    const r = this.room;
    const known = token ? r.players.find((p) => p.token === token) : undefined;
    if (known) {
      known.connected = true;
      delete known.away;
      this.absences.delete(known.id);
      delete known.voice; // a new connection joins the voice chat again by itself
      const n = cleanName(name);
      if (n) known.name = n;
      if (isAvatar(avatar)) known.avatar = avatar;
      this.changed();
      return { ok: true, playerId: known.id, token: known.token };
    }
    if (r.status !== 'lobby') {
      if (token && r.former?.some((p) => p.token === token)) return { ok: false, error: 'closed.voted' };
      // Mid-game, someone who left (or lost their phone's memory) gets their own seat back by name.
      const n = cleanName(name).toLowerCase();
      const seat = r.players.find((p) => !p.bot && !p.isHost && !p.connected && cleanName(p.name).toLowerCase() === n);
      if (!seat) return { ok: false, error: 'err.inProgress' };
      seat.connected = true;
      if (isAvatar(avatar)) seat.avatar = avatar;
      delete seat.voice;
      this.sys('chat.back', { name: seat.name });
      this.changed();
      return { ok: true, playerId: seat.id, token: seat.token };
    }
    const limit = this.seats;
    if (r.players.length >= limit) return { ok: false, error: 'err.full' };
    const n = cleanName(name);
    if (!n) return { ok: false, error: 'err.name' };
    const used = new Set(r.players.map((p) => p.color));
    let color = 0;
    while (used.has(color)) color++;
    const p: HostPlayer = { id: 'p_' + rid(6), token: rid(16), name: n, connected: true, isHost: false, color, avatar: isAvatar(avatar) ? avatar : this.freeAvatar(r.players) };
    r.players.push(p);
    this.sys('chat.joined', { name: p.name });
    this.changed();
    return { ok: true, playerId: p.id, token: p.token };
  }

  /** what each gamepad points at, for a TV that comes later than the gamepad (the controller, src/client/remote) */
  private pads = new Map<string, PadView>();

  /** A TV wants to show this table. Returns the id its messages go to. */
  watch(): string {
    const id = 'tv_' + ++this.screenSeq;
    this.screens.add(id);
    this.broadcast(); // the phones offer to become gamepads
    return id;
  }

  unwatch(id: string) {
    this.loud.delete(id);
    if (this.screens.delete(id)) this.broadcast();
  }

  /** What a TV may ask for: nothing but a new picture of the table, or what it missed of a drawing. */
  fromScreen(id: string, msg: ClientMsg) {
    if (!this.screens.has(id)) return;
    if (msg?.t === 'watch') {
      if (typeof msg.sound === 'boolean' && msg.sound !== this.loud.has(id)) {
        msg.sound ? this.loud.add(id) : this.loud.delete(id);
        this.broadcast(); // the phones in the room leave the sounds of the table to the TV
      }
      this.send(id, { t: 'snapshot', snap: this.snapshotFor(id) });
      // the last one that moved comes last
      for (const [from, pad] of this.pads) this.send(id, { t: 'pad', from, pad });
    }
    if (msg?.t === 'sync') this.sync(id, msg.what);
  }

  private sync(to: string, what: unknown) {
    const r = this.room;
    if (!r.state || !this.game.live) return;
    for (const data of this.game.live.sync(r.state, what)) this.send(to, { t: 'live', data });
  }

  /** News for everybody who looks at the table: the players who are here, and the TVs. */
  private tell(msg: HostMsg, except?: string) {
    for (const p of this.room.players) if (p.connected && !p.bot && p.id !== except) this.send(p.id, msg);
    for (const id of this.screens) this.send(id, msg);
  }

  private absences = new Map<string, Set<string>>();

  /** A player's phone shows something else (`hidden`), or its link is weak (`link`): the others see that they are expected back. */
  absent(playerId: string, why: 'hidden' | 'link', on: boolean) {
    const p = this.room.players.find((x) => x.id === playerId);
    if (!p?.connected) return;
    const all = this.absences.get(playerId) ?? new Set();
    this.absences.set(playerId, all);
    if (on) all.add(why);
    else all.delete(why);
    if (!!p.away === !!all.size) return;
    if (all.size) p.away = true;
    else delete p.away;
    this.changed();
  }

  disconnected(playerId: string) {
    this.pads.delete(playerId);
    this.absences.delete(playerId);
    const p = this.room.players.find((x) => x.id === playerId);
    if (p && p.connected) {
      p.connected = false;
      delete p.away;
      delete p.voice;
      this.uploads.delete(playerId);
      this.changed();
    }
  }

  handle(playerId: string, msg: ClientMsg): void {
    const r = this.room;
    const me = r.players.find((p) => p.id === playerId);
    if (!me) return;
    const isHost = playerId === r.hostId;
    const err = (key: string) => this.send(playerId, { t: 'error', key });

    switch (msg?.t) {
      case 'action': {
        if (r.status !== 'playing') return err('err.notPlaying');
        const relay = this.game.live?.relay(r.state, msg.action) ?? null;
        const res = this.game.apply(r.state, playerId, msg.action, this.rng);
        if (!res.ok) return relay ? undefined : err(res.error);
        const before = r.state;
        r.state = res.state;
        if (relay) return this.relay([relay], playerId);
        this.waitingSince.delete(playerId);
        this.checkResult();
        this.brag(playerId, before);
        return this.changed();
      }
      case 'sync':
        return this.sync(playerId, msg.what);
      case 'start': {
        if (!isHost) return err('err.hostOnly');
        if (r.status === 'playing') return;
        const n = r.players.length;
        if (n < this.game.minPlayers) return err('err.needPlayers');
        if (this.game.ready && !this.game.ready(r.options)) {
          // e.g. Lettra's word list is still downloading: start as soon as it is in
          this.send(playerId, { t: 'error', key: 'err.preparing' });
          this.prepareGame().then(
            () => r.status === 'lobby' && this.handle(playerId, msg),
            () => err('err.prepareFailed'),
          );
          return;
        }
        r.state = this.game.setup(
          r.players.filter((p) => !this.game.solo || p.isHost).map((p) => ({ id: p.id, name: p.name })),
          r.options,
          this.rng,
        );
        r.status = 'playing';
        r.winners = null;
        r.former = [];
        delete r.clock;
        delete r.wishes;
        this.waitingSince.clear();
        this.voteCooldown.clear();
        this.bragMemo = {};
        return this.changed();
      }
      case 'newDeal': {
        if (!isHost || !this.game.solo) return;
        for (const def of this.game.options) {
          const v = msg.options?.[def.key];
          if (v !== undefined && def.choices.some((c) => c.value === v)) r.options[def.key] = v;
        }
        r.status = 'lobby';
        return this.handle(playerId, { t: 'start' });
      }
      case 'avatar': {
        if (!isAvatar(msg.avatar) || me.avatar === msg.avatar) return;
        me.avatar = msg.avatar;
        return this.changed();
      }
      case 'options': {
        if (!isHost || r.status === 'playing') return;
        for (const def of this.game.options) {
          const v = msg.options?.[def.key];
          if (v !== undefined && def.choices.some((c) => c.value === v)) r.options[def.key] = v;
        }
        return this.changed();
      }
      case 'setGame': {
        if (!isHost || r.status === 'playing') return;
        const g = GAMES[msg.gameId];
        if (!g || this.alone) return err('err.badMove');
        if (g.solo) r.players = r.players.filter((p) => !p.bot);
        else if (r.players.filter((p) => !p.bot).length > g.maxPlayers) return err('err.tooMany');
        // robots make room for a smaller table
        while (!g.solo && r.players.length > g.maxPlayers) r.players.splice(r.players.map((p) => !!p.bot).lastIndexOf(true), 1);
        r.gameId = g.id;
        r.options = Object.fromEntries(
          g.options.map((o) => {
            const v = msg.options?.[o.key];
            return [o.key, v !== undefined && o.choices.some((c) => c.value === v) ? v : o.default];
          }),
        );
        r.status = 'lobby';
        r.state = null;
        r.winners = null;
        return this.changed();
      }
      case 'pad': {
        if (JSON.stringify(msg.pad ?? null).length > 6000) return;
        this.pads.delete(playerId);
        if (msg.pad) this.pads.set(playerId, msg.pad);
        for (const id of this.screens) this.send(id, { t: 'pad', from: playerId, pad: msg.pad ?? null });
        return;
      }
      case 'wish': {
        if (r.status === 'playing' || this.alone) return;
        const g = msg.gameId === null ? null : GAMES[msg.gameId];
        if (g === undefined) return;
        r.wishes = { ...r.wishes };
        if (g) r.wishes[playerId] = g.id;
        else delete r.wishes[playerId];
        return this.changed();
      }
      case 'rematch': {
        if (!isHost) return err('err.hostOnly');
        r.status = 'lobby';
        r.state = null;
        r.winners = null;
        return this.changed();
      }
      case 'addBot': {
        if (!isHost) return err('err.hostOnly');
        if (r.status === 'playing') return err('err.inProgress');
        const limit = Math.min(MAX_PLAYERS, this.game.maxPlayers);
        if (r.players.length >= limit) return err('err.full');
        if (!this.game.bot) return err('err.noBots');
        const used = new Set(r.players.map((p) => p.name));
        const name = BOT_PREFIX + (BOT_NAMES.find((n) => !used.has(BOT_PREFIX + n)) ?? String(r.players.length));
        const colors = new Set(r.players.map((p) => p.color));
        let color = 0;
        while (colors.has(color)) color++;
        r.players.push({ id: 'b_' + rid(6), token: rid(16), name, connected: true, isHost: false, color, avatar: this.freeAvatar(r.players), bot: true });
        this.sys('chat.joined', { name });
        return this.changed();
      }
      case 'kick': {
        if (!isHost || msg.playerId === r.hostId) return;
        this.send(msg.playerId, { t: 'closed', reason: 'closed.kicked' });
        return this.remove(msg.playerId);
      }
      case 'voteStart': {
        const target = r.players.find((p) => p.id === msg.playerId);
        if (r.status !== 'playing' || this.game.solo) return err('err.notPlaying');
        if (!target || target.isHost || target.bot || target.id === playerId) return err('err.voteWho');
        if (this.vote) return err('err.voteBusy');
        if ((this.voteCooldown.get(target.id) ?? 0) > this.now()) return err('err.voteAgain');
        const alone = this.voters(target.id).length < 2;
        // One person cannot simply throw out an opponent who is there and playing.
        if (alone && target.connected && !this.stalled(target.id)) return err('err.voteAlone');
        const id = ++this.voteSeq;
        this.vote = {
          id,
          target: target.id,
          ballots: new Map([[playerId, true]]),
          floor: alone ? 1 : 2,
          endsAt: this.now() + VOTE_MS,
        };
        this.sys('chat.voteOn', { name: target.name });
        setTimeout(() => this.vote?.id === id && this.changed(), VOTE_MS + 50);
        return this.changed();
      }
      case 'vote': {
        const v = this.vote;
        if (!v || v.id !== msg.id || playerId === v.target) return;
        v.ballots.set(playerId, !!msg.yes);
        return this.changed();
      }
      case 'chat': {
        if (!this.allowChat(playerId)) return err('err.slowDown');
        if (msg.phrase && PHRASES.includes(msg.phrase)) return this.post({ from: playerId, phrase: msg.phrase });
        const text = String(msg.text ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 240);
        if (text) this.post({ from: playerId, text });
        return;
      }
      case 'react': {
        if (!REACTIONS.includes(msg.emoji) || !this.allowChat(playerId)) return;
        const id = ++this.reactSeq;
        this.tell({ t: 'react', from: playerId, emoji: msg.emoji, id });
        return;
      }
      case 'voice': {
        if (this.alone) return;
        const mode = msg.mode === 'on' || msg.mode === 'muted' || msg.mode === 'listen' ? msg.mode : undefined;
        if (me.voice === mode) return;
        const quiet = !r.players.some((p) => p.voice);
        if (mode) me.voice = mode;
        else delete me.voice;
        if (quiet && mode && mode !== 'listen' && this.now() - this.voiceNews > VOICE_NEWS_MS) {
          this.voiceNews = this.now();
          this.sys('chat.voiceOn', { name: me.name });
        }
        return this.changed();
      }
      case 'rtc': {
        const to = r.players.find((p) => p.id === msg.to);
        if (!me.voice || !to?.voice || !to.connected || to === me) return;
        if (!msg.data || JSON.stringify(msg.data).length > 14_000) return;
        return this.send(to.id, { t: 'rtc', from: playerId, data: msg.data });
      }
      case 'clipPart':
        return this.takeClip(playerId, msg, err);
      case 'clipGet': {
        const clip = this.clips.get(msg.id);
        if (!clip) return this.send(playerId, { t: 'clipGone', id: String(msg.id) });
        clip.forEach((data, i) => this.send(playerId, { t: 'clipData', id: msg.id, i, n: clip.length, data }));
        return;
      }
      case 'leave': {
        if (isHost) return; // host closes the room from its own page
        if (r.status === 'playing') {
          // Keep the seat and the cards: the player can come back with the table code.
          me.connected = false;
          delete me.voice;
          this.sys('chat.away', { name: me.name });
          this.changed();
          return;
        }
        return this.remove(playerId);
      }
    }
  }

  remove(playerId: string, sysKey = 'chat.left') {
    if (this.drop(playerId, sysKey)) this.changed();
  }

  /** Takes a player out of the room, and out of the game if one is running. */
  private drop(playerId: string, sysKey: string): HostPlayer | null {
    const r = this.room;
    const idx = r.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return null;
    const [gone] = r.players.splice(idx, 1);
    this.sys(sysKey, { name: gone.name });
    this.waitingSince.delete(playerId);
    if (r.status === 'playing') {
      (r.former ??= []).push({ ...gone, connected: false });
      if (this.game.onPlayerLeave) r.state = this.game.onPlayerLeave(r.state, playerId, this.rng);
      this.checkResult();
    }
    return gone;
  }

  private checkResult() {
    const r = this.room;
    const result = this.game.result(r.state);
    if (!result) return;
    r.status = 'ended';
    r.winners = result.winners;
  }

  /** A person nobody has yet, for robots and for guests who did not choose. */
  private freeAvatar(players: PublicPlayer[]): string {
    const used = new Set(players.map((p) => avatarDef(p.avatar)?.id));
    const free = AVATARS.filter((a) => !used.has(a.id));
    // not drawn from the game's own rng, which only deals cards
    return free[Math.floor(Math.random() * free.length)]!.id;
  }

  /** After a move: was it good enough for the player's painted person to come and show off? */
  private brag(playerId: string, before: unknown) {
    const r = this.room;
    const good = BRAGS[r.gameId]?.(r.state, before, playerId, this.bragMemo);
    // some feats belong to somebody else than the one who moved (a drawing everybody guessed)
    if (typeof good === 'string') playerId = good;
    // the end of the game has its own show
    if (!good || r.status !== 'playing') return;
    const t = this.now();
    if (t - this.bragLast < BRAG_GAP_MS || t - (this.bragTimes.get(playerId) ?? -Infinity) < BRAG_AGAIN_MS) return;
    this.bragLast = t;
    this.bragTimes.set(playerId, t);
    // the countdown waits for the show
    if (this.tick() && r.clock) r.clock.start += BRAG_WAIT_MS;
    const id = ++this.bragSeq;
    this.tell({ t: 'brag', from: playerId, id });
  }

  /* ------------------------------------------------- vote to remove a player */

  /** Everyone at the table right now, except robots and the player in question. */
  private voters(target: string) {
    return this.room.players.filter((p) => p.connected && !p.bot && p.id !== target);
  }

  private get stallMs() {
    return this.game.stallMs ?? STALL_MS;
  }

  private stalled(playerId: string) {
    const since = this.waitingSince.get(playerId);
    return since !== undefined && this.now() - since >= this.stallMs;
  }

  private tally(v: Vote) {
    const voters = this.voters(v.target);
    const cast = voters.map((p) => v.ballots.get(p.id));
    return {
      yes: cast.filter((b) => b === true).length,
      no: cast.filter((b) => b === false).length,
      open: cast.filter((b) => b === undefined).length,
      need: Math.max(v.floor, Math.floor(voters.length / 2) + 1),
    };
  }

  /** Closes the vote once it is decided, out of time, or no longer makes sense. */
  private settleVote() {
    const v = this.vote;
    if (!v) return;
    const target = this.room.players.find((p) => p.id === v.target);
    if (!target || this.room.status !== 'playing') {
      this.vote = null;
      return;
    }
    const { yes, open, need } = this.tally(v);
    if (yes >= need) {
      this.vote = null;
      this.send(target.id, { t: 'closed', reason: 'closed.voted' });
      this.drop(target.id, 'chat.voted');
    } else if (yes + open < need || this.now() >= v.endsAt) {
      this.vote = null;
      this.voteCooldown.set(target.id, this.now() + VOTE_COOLDOWN_MS);
      this.sys('chat.voteFailed', { name: target.name });
    }
  }

  private voteFor(playerId: string): VoteView | null {
    const v = this.vote;
    if (!v) return null;
    const { yes, no, need } = this.tally(v);
    return {
      id: v.id,
      target: v.target,
      yes,
      no,
      need,
      left: Math.max(0, v.endsAt - this.now()),
      mine: v.ballots.get(playerId) ?? null,
      canVote: playerId !== v.target,
    };
  }

  /* ------------------------------------------------- games against the clock */

  private beatTimer: ReturnType<typeof setInterval> | null = null;
  private savedAt = 0;

  /** The countdown running now; a new one starts when the game has moved on. */
  private tick() {
    const r = this.room;
    const c = r.status === 'playing' ? this.game.live?.clock(r.state) : null;
    if (!c) return null;
    if (r.clock?.key !== c.key) r.clock = { key: c.key, start: this.now() };
    return { at: this.now() - r.clock.start, ms: c.ms };
  }

  /** Small, frequent news (a line being drawn): straight to the others, without a new picture of the table. */
  private relay(list: unknown[], from?: string) {
    for (const data of list) this.tell({ t: 'live', data }, from);
    if (this.now() - this.savedAt < LIVE_SAVE_MS) return;
    this.savedAt = this.now();
    this.onChange?.(this.room);
  }

  /** Lets time pass in a live game: the countdown ends, robots draw and guess. */
  beat() {
    const r = this.room;
    const live = this.game.live;
    const t = this.tick();
    if (!live || !t) return;
    if (this.game.ready && !this.game.ready(r.options)) return;
    const before = r.state;
    const b = live.beat(before, t.at, r.players.filter((p) => p.bot).map((p) => p.id), this.rng);
    if (!b) return;
    r.state = b.state;
    if (b.relay?.length) this.relay(b.relay);
    if (!b.changed) return;
    this.checkResult();
    if (b.by) this.brag(b.by, before);
    this.changed();
  }

  private runClock() {
    const on = this.room.status === 'playing' && !!this.game.live;
    if (on && !this.beatTimer) this.beatTimer = setInterval(() => this.beat(), BEAT_MS);
    if (!on) this.stop();
  }

  /** The table is closed on this device: time stops. */
  stop() {
    if (this.beatTimer) clearInterval(this.beatTimer);
    this.beatTimer = null;
  }

  private trackWaiting() {
    const r = this.room;
    const due = new Set(r.status === 'playing' ? this.game.activePlayers(r.state) : []);
    for (const id of this.waitingSince.keys()) if (!due.has(id)) this.waitingSince.delete(id);
    for (const id of due) if (!this.waitingSince.has(id)) this.waitingSince.set(id, this.now());
  }

  private reactSeq = 0;

  /* ------------------------------------------------- voice */

  private voiceNews = -VOICE_NEWS_MS;
  private clips = new Map<string, string[]>();
  private uploads = new Map<string, { key: string; n: number; parts: string[] }>();

  /** Collects one voice message, then posts it as a chat line. The sound stays here until someone presses play. */
  private takeClip(playerId: string, m: Extract<ClientMsg, { t: 'clipPart' }>, err: (key: string) => void) {
    if (this.alone) return;
    if (m.i === 0) {
      this.uploads.delete(playerId);
      if (!this.allowChat(playerId)) return err('err.slowDown');
      if (!(Number.isInteger(m.n) && m.n >= 1 && m.n <= CLIP_PARTS)) return;
      this.uploads.set(playerId, { key: m.key, n: m.n, parts: [] });
    }
    const up = this.uploads.get(playerId);
    if (!up || up.key !== m.key) return;
    if (m.i !== up.parts.length || typeof m.data !== 'string' || m.data.length > CLIP_PART || !/^[A-Za-z0-9+/=]+$/.test(m.data)) {
      this.uploads.delete(playerId);
      return;
    }
    up.parts.push(m.data);
    if (up.parts.length < up.n) return;
    this.uploads.delete(playerId);
    const id = rid(8);
    this.clips.set(id, up.parts);
    while (this.clips.size > CLIPS_KEEP) this.clips.delete(this.clips.keys().next().value!);
    const ms = Math.round(Math.min(CLIP_MAX_MS, Math.max(0, Number(m.ms) || 0)));
    const peaks = String(m.peaks ?? '').replace(/\D/g, '').slice(0, 40);
    // The text is what a device with an older version shows.
    this.post({ from: playerId, text: `🎤 ${Math.max(1, Math.round(ms / 1000))} s`, clip: { id, ms, peaks } });
  }

  /** At most 6 chat lines or reactions per player every 5 seconds. */
  private allowChat(playerId: string) {
    const t = this.now();
    const list = (this.chatTimes.get(playerId) ?? []).filter((x) => t - x < 5000);
    if (list.length >= 6) return false;
    list.push(t);
    this.chatTimes.set(playerId, list);
    return true;
  }

  private sys(key: string, params: Record<string, string>) {
    this.pushChat({ from: null, sys: key, params });
  }

  private pushChat(m: Omit<ChatMsg, 'id' | 'ts'>) {
    const chat = (this.room.chat ??= []);
    const id = (chat.at(-1)?.id ?? 0) + 1;
    chat.push({ ...m, id, ts: this.now() });
    if (chat.length > CHAT_KEEP) chat.splice(0, chat.length - CHAT_KEEP);
  }

  private post(m: Omit<ChatMsg, 'id' | 'ts'>) {
    this.pushChat(m);
    this.changed();
  }

  snapshotFor(playerId: string): RoomSnapshot {
    const r = this.room;
    const tv = this.screens.has(playerId);
    const running = r.status !== 'lobby' && r.state;
    const clock = this.tick();
    return {
      code: r.code,
      gameId: r.gameId,
      status: r.status,
      players: r.players.map(({ token, ...p }) => p),
      options: { ...r.options },
      you: tv ? '' : playerId,
      view: running ? this.game.view(r.state, tv ? null : playerId) : null,
      activePlayers: running ? this.game.activePlayers(r.state) : [],
      winners: r.winners,
      rev: r.rev,
      chat: tv ? [] : (r.chat ?? []),
      vote: this.voteFor(playerId),
      waited: Object.fromEntries([...this.waitingSince].map(([id, since]) => [id, this.now() - since])),
      stallMs: this.stallMs,
      clock: clock && { left: Math.max(0, clock.ms - clock.at), of: clock.ms },
      voice: !this.alone,
      screens: this.screens.size,
      loud: this.loud.size > 0,
      wishes: Object.fromEntries(Object.entries(r.wishes ?? {}).filter(([id]) => r.players.some((p) => p.id === id))),
      former: running ? (r.former ?? []).map(({ token, ...p }) => p) : [],
    };
  }

  /** Sends every connected player their own view. */
  broadcast() {
    for (const p of this.room.players) {
      if (p.connected) this.send(p.id, { t: 'snapshot', snap: this.snapshotFor(p.id) });
    }
    for (const id of this.screens) this.send(id, { t: 'snapshot', snap: this.snapshotFor(id) });
  }

  /** Starts loading what the current game needs (no-op for most games). */
  prepareGame(): Promise<void> {
    const g = this.game;
    if (!g.prepare || g.ready?.(this.room.options)) return Promise.resolve();
    return g.prepare(this.room.options).then(() => this.driveBots());
  }

  private changed() {
    this.settleVote();
    this.trackWaiting();
    this.room.rev++;
    if (this.game.prepare) this.prepareGame().catch(() => {});
    this.broadcast();
    this.onChange?.(this.room);
    this.driveBots();
  }

  /** If a robot is due to play, let it make one move after a short, human-like pause. */
  driveBots() {
    const r = this.room;
    this.runClock();
    if (this.game.live) return; // its robots move with the clock
    if (this.botPending || r.status !== 'playing' || !this.game.bot) return;
    const bot = this.game.activePlayers(r.state).map((id) => r.players.find((p) => p.id === id)).find((p) => p?.bot);
    if (!bot) return;
    this.botPending = true;
    const rev = r.rev;
    this.schedule(() => {
      this.botPending = false;
      if (r.rev !== rev || r.status !== 'playing') return this.driveBots();
      const action = this.game.bot!(r.state, bot.id, this.rng);
      if (action == null) return;
      const res = this.game.apply(r.state, bot.id, action, this.rng);
      if (!res.ok) {
        console.warn('robot move refused', res.error, action);
        return;
      }
      const before = r.state;
      r.state = res.state;
      this.checkResult();
      this.brag(bot.id, before);
      this.changed();
    }, (this.game.botMs?.(r.state, bot.id) ?? this.botDelay) + Math.max(0, this.bragLast + BRAG_WAIT_MS - this.now()));
  }
}
