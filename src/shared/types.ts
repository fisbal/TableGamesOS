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
  botMs?(state: S): number;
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
}

/* ---------------- Network protocol ---------------- */

export interface PublicPlayer {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  color: number; // avatar palette index
  /** the android chosen (src/shared/avatars.ts); missing when the host or the guest runs an older version */
  avatar?: string;
  bot?: boolean;
}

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
  ts: number;
}

/** Guest -> host */
export type ClientMsg =
  | { t: 'hello'; name: string; token?: string; avatar?: string }
  | { t: 'avatar'; avatar: string }
  | { t: 'action'; action: unknown }
  | { t: 'start' }
  /** solo games: start over at once, with these options */
  | { t: 'newDeal'; options?: Record<string, string | number> }
  | { t: 'options'; options: Record<string, string | number> }
  | { t: 'setGame'; gameId: string }
  | { t: 'rematch' }
  | { t: 'kick'; playerId: string }
  /** ask the table to vote on removing a player (counts as a yes) */
  | { t: 'voteStart'; playerId: string }
  | { t: 'vote'; id: number; yes: boolean }
  | { t: 'addBot' }
  | { t: 'leave' }
  | { t: 'chat'; text?: string; phrase?: string }
  | { t: 'react'; emoji: string };

/** Host -> guest */
export type HostMsg =
  | { t: 'welcome'; playerId: string; token: string }
  | { t: 'snapshot'; snap: RoomSnapshot }
  | { t: 'error'; key: string }
  | { t: 'react'; from: string; emoji: string; id: number }
  /** a very good move: this player's android walks in and shows off */
  | { t: 'brag'; from: string; id: number }
  | { t: 'closed'; reason: string };

export const MAX_PLAYERS = 10;
