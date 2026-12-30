/**
 * Contract every game module implements. Game logic is pure and runs on the
 * server (authoritative); clients only receive a per-player "view".
 * To add a game: create src/games/<id>/logic.ts implementing GameModule,
 * register it in src/games/registry.ts, and add a board component +
 * FR/EN strings in src/client/games/<id>/ and src/client/games/registry.tsx.
 */
export interface PlayerRef {
  id: string;
  name: string;
}

export type Rng = () => number; // returns [0, 1)

export type ActionResult<S> = { ok: true; state: S } | { ok: false; error: string };

export interface GameOptionDef {
  key: string;
  /** i18n key (namespaced to the game) */
  label: string;
  choices: { value: string | number; label: string }[];
  default: string | number;
  /** Hides the option when the others make it pointless. */
  when?(options: Record<string, string | number>): boolean;
}

export interface GameModule<S = any, A = any, V = any> {
  id: string;
  /** One-player game: runs on this device only, with no table code or lobby. */
  solo?: boolean;
  minPlayers: number;
  maxPlayers: number;
  options: GameOptionDef[];
  /** How long a turn may last before the table is offered a vote (default 90 s; thinking games need more). */
  stallMs?: number;
  /** Pause before a robot moves, for games with long animations (default: the host's own). */
  botMs?(state: S, playerId: string): number;
  setup(players: PlayerRef[], options: Record<string, string | number>, rng: Rng): S;
  /** Apply an action. Must be pure: never mutate `state`. Error = i18n key. */
  apply(state: S, playerId: string, action: A, rng: Rng): ActionResult<S>;
  /** What one player (or a spectator when null) is allowed to see. */
  view(state: S, playerId: string | null): V;
  /** Ids of players whose turn it is (for UI + timeouts). */
  activePlayers(state: S): string[];
  /** null while running; winners' ids when finished. */
  result(state: S): { winners: string[] } | null;
  /** A robot's next action, or null to wait. Robots act one step at a time. */
  bot?(state: S, playerId: string, rng: Rng): A | null;
  /** Loads what the game needs before it can start (e.g. a word list). */
  prepare?(options: Record<string, string | number>): Promise<void>;
  /** True once prepare() has finished for these options. */
  ready?(options: Record<string, string | number>): boolean;
  /** Called when a player leaves for good during a game. */
  onPlayerLeave?(state: S, playerId: string, rng: Rng): S;
  /** Games played against the clock, where things also happen between the moves. Robots are then moved by `beat`, not by `bot`. */
  live?: LiveGame<S, A>;
}

export interface LiveGame<S = any, A = any> {
  /** The countdown running now. A new key starts a new countdown. */
  clock(state: S): { key: string; ms: number } | null;
  /** Called several times a second, `at` ms after the countdown started (it goes on past its end). null = nothing happens. */
  beat(state: S, at: number, bots: string[], rng: Rng): Beat<S> | null;
  /** What to pass straight on to the others when this move is too small and frequent for a new picture of the table; null = an ordinary move. */
  relay(before: S, action: A): unknown | null;
  /** Everything a device needs to catch up on what was relayed, in parts that fit in one message each. */
  sync(state: S, what: unknown): unknown[];
}
export interface Beat<S = any> {
  state: S;
  /** relayed to every device */
  relay?: unknown[];
  /** the table changed: everyone gets a new picture of it */
  changed?: boolean;
  /** whose move it was, if it was one */
  by?: string;
}

/* ---------------- Network protocol ---------------- */

export interface PublicPlayer {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  color: number; // avatar palette index
  /** the painted person chosen (src/shared/avatars.ts); missing when the host or the guest runs an older version */
  avatar?: string;
  bot?: boolean;
  /** at the table, but their phone shows another app, is locked, or has a weak link just now: they are expected back */
  away?: boolean;
  /** In the live voice chat: talking, microphone off, or only listening. */
  voice?: VoiceMode;
}

export type VoiceMode = 'on' | 'muted' | 'listen';

/** WebRTC set-up between two players' devices, passed along by the host. `c` names the attempt. */
export type RtcSignal =
  | { k: 'offer' | 'answer'; c: string; sdp: string }
  | { k: 'ice'; c: string; cand: RTCIceCandidateInit };

/** A recorded voice message. The sound itself is only sent to those who press play. */
export interface ClipInfo {
  id: string;
  ms: number;
  /** loudness over time, one digit per bar */
  peaks: string;
}
/** Longest voice message, and how its sound travels: base64 text cut in parts (a message must stay under 16 KB). */
export const CLIP_MAX_MS = 30_000;
export const CLIP_PART = 12_000;
export const CLIP_PARTS = 30;

export type RoomStatus = 'lobby' | 'playing' | 'ended';

export interface RoomSnapshot {
  code: string;
  gameId: string;
  status: RoomStatus;
  players: PublicPlayer[];
  options: Record<string, string | number>;
  you: string;
  view: unknown | null;
  activePlayers: string[];
  winners: string[] | null;
  /** increments on every change; lets the UI animate */
  rev: number;
  chat: ChatMsg[];
  /** Vote in progress to remove a player. Missing when the host runs a version without votes. */
  vote?: VoteView | null;
  /** For each player expected to play: how long they have kept the table waiting (ms, when sent). */
  waited?: Record<string, number>;
  /** From how long on they count as not playing anymore. */
  stallMs?: number;
  /** Players removed during this game: boards may still show their name. */
  former?: PublicPlayer[];
  /** Between two games: who would like which one (player id -> game id). Missing when the host runs an older version. */
  wishes?: Record<string, string>;
  /** how many TVs show this table */
  screens?: number;
  /** one of these TVs plays the sounds of the table */
  loud?: boolean;
  /** Countdown of a game played against the clock: ms left when sent, out of how many. */
  clock?: { left: number; of: number } | null;
  /** this device is a controller that plays for a seat together with another device */
  twin?: boolean;
  /** True when the host's version can carry voice. */
  voice?: boolean;
}

/** What a player points at with the phone as a gamepad, for the TV to show. */
export interface PadView {
  /** what can be pressed; `k` finds the same thing on the TV's table, `text` is written at the bottom when it is not there */
  items: { k: string; text: string; on?: boolean }[];
  /** the item pointed at; -1 = a square of the board */
  at: number;
  /** chess and checkers: the square pointed at, and what the player has started */
  board?: { at: number; sel: number | null; targets: number[]; captures: number[] };
  /** one-player games: what the player has picked up, in the game's own words */
  tell?: string;
}

/** What one player sees of a vote. Ballots stay secret: only the counts are shared. */
export interface VoteView {
  id: number;
  /** who would be removed */
  target: string;
  yes: number;
  no: number;
  /** yes votes needed */
  need: number;
  /** milliseconds left when this was sent (device clocks differ) */
  left: number;
  /** your own ballot; null = not voted yet */
  mine: boolean | null;
  canVote: boolean;
}

/** One line of the table chat. Phrases and system lines are i18n keys, so each
 *  reader sees them in their own language. */
export interface ChatMsg {
  id: number;
  from: string | null;
  text?: string;
  phrase?: string;
  sys?: string;
  params?: Record<string, string>;
  clip?: ClipInfo;
  ts: number;
}

/** Guest -> host */
export type ClientMsg =
  /** `remote`: this is the controller, perhaps of somebody who already sits here with another device */
  | { t: 'hello'; name: string; token?: string; avatar?: string; remote?: boolean }
  /** the answer to `twinAsk`: that controller is mine */
  | { t: 'twin'; id: string; yes: boolean }
  /** nobody is looking at this device now; `hidden`: another app is in front, or the phone is locked */
  | { t: 'away'; on: boolean; hidden?: boolean }
  /** from the host's own controller: close the table for everybody */
  | { t: 'close' }
  /** instead of `hello`: a TV that shows the table to everybody in the room, without a seat */
  | { t: 'watch'; sound?: boolean }
  /** "is anybody there?", answered by `here` with the same number */
  | { t: 'there'; id?: number }
  | { t: 'avatar'; avatar: string }
  | { t: 'action'; action: unknown }
  /** live games: send me what I missed */
  | { t: 'sync'; what: unknown }
  | { t: 'start' }
  /** solo games: start over at once, with these options */
  | { t: 'newDeal'; options?: Record<string, string | number> }
  | { t: 'options'; options: Record<string, string | number> }
  /** the table plays another game now; the players and the code stay */
  | { t: 'setGame'; gameId: string; options?: Record<string, string | number> }
  /** between two games: the one this player would like (null = never mind) */
  | { t: 'wish'; gameId: string | null }
  /** gamepad: shown on the TVs, nowhere else */
  | { t: 'pad'; pad: PadView | null }
  | { t: 'rematch' }
  | { t: 'kick'; playerId: string }
  /** ask the table to vote on removing a player (counts as a yes) */
  | { t: 'voteStart'; playerId: string }
  | { t: 'vote'; id: number; yes: boolean }
  | { t: 'addBot' }
  | { t: 'leave' }
  | { t: 'chat'; text?: string; phrase?: string }
  | { t: 'react'; emoji: string }
  | { t: 'voice'; mode: VoiceMode | 'off' }
  | { t: 'rtc'; to: string; data: RtcSignal }
  /** a voice message, in order, part i of n */
  | { t: 'clipPart'; key: string; i: number; n: number; ms: number; peaks: string; data: string }
  | { t: 'clipGet'; id: string };

/** Host -> guest */
export type HostMsg =
  | { t: 'welcome'; playerId: string; token: string }
  /** a controller waits while the person it says it belongs to is asked, on the device they play with */
  | { t: 'hold' }
  | { t: 'here'; id?: number; away?: boolean }
  /** the phone that runs the table is put away, or taken up again */
  | { t: 'hostAway'; on: boolean }
  | { t: 'twinAsk'; id: string }
  | { t: 'snapshot'; snap: RoomSnapshot }
  | { t: 'error'; key: string }
  | { t: 'react'; from: string; emoji: string; id: number }
  /** a very good move: this player's painted person comes in and shows off */
  | { t: 'brag'; from: string; id: number }
  /** live games: what happened between two pictures of the table (a line being drawn) */
  | { t: 'live'; data: unknown }
  | { t: 'rtc'; from: string; data: RtcSignal }
  | { t: 'clipData'; id: string; i: number; n: number; data: string }
  | { t: 'clipGone'; id: string }
  /** TVs only: what a player points at */
  | { t: 'pad'; from: string; pad: PadView | null }
  | { t: 'closed'; reason: string };

export const MAX_PLAYERS = 10;
