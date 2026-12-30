/**
 * Music and sound effects. Everything heard here was made for this app (scripts/sound/), nothing is borrowed.
 * `sfx('dice')` plays an effect, `music('disco')` a piece; both do nothing when the player turned them off, when the page is hidden,
 * or before the first tap (browsers keep pages silent until then). While players talk to each other, everything gets quieter by itself.
 * When a TV plays the sounds of the table (`tableOnTv`), a phone in front of it keeps only its owner's: `MINE`, or `{ mine: true }`.
 */
import marks from './effects.json';

const files = import.meta.glob<string>('./files/*.mp3', { eager: true, import: 'default', query: '?url' });
const KEY = 'tgos.sound';
/** Quieter while the voice chat is on: people must hear each other. */
const TALK = { music: 0.22, fx: 0.4 };

export interface SoundPrefs {
  on: boolean;
  music: boolean;
  fx: boolean;
  /** 0 to 1 */
  vol: number;
}
export type Piece = 'shake' | 'twist' | 'disco' | 'robot' | 'salsa' | 'intro' | 'bronze' | 'silver' | 'cup' | 'winner' | 'leave';

/* ---------------------------------------------------------- the player's choice */
function read(): SoundPrefs {
  const std = { on: true, music: true, fx: true, vol: 0.8 };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { on: p.on !== false, music: p.music !== false, fx: p.fx !== false, vol: typeof p.vol === 'number' ? Math.min(1, Math.max(0, p.vol)) : std.vol };
  } catch {
    return std;
  }
}
let prefs = read();
const subs = new Set<() => void>();
export const soundPrefs = () => prefs;
export const onSoundPrefs = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export function setSound(p: Partial<SoundPrefs>) {
  prefs = { ...prefs, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* not kept */
  }
  level();
  if (prefs.on) wake();
  subs.forEach((f) => f());
}

/* ---------------------------------------------------------- the player */
interface Desk { ctx: AudioContext; all: GainNode; music: GainNode; fx: GainNode }
let desk: Desk | null = null;
const talk = new Set<string>();
/** Last sounds asked for, newest last: for the live checks. */
export const heard: { name: string; at: number; played: boolean }[] = [];
(globalThis as { heard?: typeof heard }).heard = heard;


function open(): Desk | null {
  if (desk) return desk;
  if (typeof AudioContext === 'undefined') return null;
  try {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const all = ctx.createGain(), music = ctx.createGain(), fx = ctx.createGain();
    // several effects at once are held back instead of crackling
    const hold = ctx.createDynamicsCompressor();
    hold.threshold.value = -9;
    hold.knee.value = 6;
    hold.ratio.value = 8;
    hold.attack.value = 0.002;
    hold.release.value = 0.12;
    music.connect(all);
    fx.connect(all);
    all.connect(hold).connect(ctx.destination);
    desk = { ctx, all, music, fx };
    level(0);
    return desk;
  } catch {
    return null;
  }
}
function level(ramp = 0.08) {
  if (!desk) return;
  const { ctx, all, music, fx } = desk, quiet = talk.size > 0, t = ctx.currentTime;
  const to = (g: GainNode, v: number) => (ramp ? g.gain.setTargetAtTime(v, t, ramp) : g.gain.setValueAtTime(v, t));
  // the ear hears loudness as a curve: the middle of the slider must sound like half
  to(all, prefs.on && !talk.has('rec') ? prefs.vol ** 1.6 : 0);
  to(music, prefs.music ? 0.75 * (quiet ? TALK.music : 1) : 0);
  to(fx, prefs.fx ? 0.8 * (quiet ? TALK.fx : 1) : 0);
}
/** The TV of a phone: the phone already plays every sound, and sends it along. */
export function silence() {
  prefs = { ...prefs, on: false };
}
/** Someone is talking or listening to a voice message (`rec` = this device is recording one: complete silence). */
export function hush(who: 'call' | 'clip' | 'rec', on: boolean) {
  if (talk.has(who) === on) return;
  on ? talk.add(who) : talk.delete(who);
  level();
}

/* ---------------------------------------------------------- who plays the table: the TV, or this phone */
/** Sounds for the one who holds the phone. The TV has none of them. */
const MINE = new Set(['pick', 'turn', 'chat', 'join']);
let tv = false, front = false, both: boolean | null = null;
/** `on` = a TV plays the sounds of this table; `inFront` = this phone is surely in the same room (it runs the table, or it is the controller). */
export function tableOnTv(on: boolean, inFront: boolean) {
  if (tv === on && front === inFront) return;
  if (!on) both = null;
  tv = on;
  front = inFront;
  if (!tableHere()) stopMusic();
  subs.forEach((f) => f());
}
export const tvPlays = () => tv;
/** Does this phone play the sounds of the table? Someone far away, on another network, hears nothing of that TV: they keep them. */
export const tableHere = () => !tv || (both ?? !front);
export function setTableHere(v: boolean) {
  both = v;
  if (!tableHere()) stopMusic();
  subs.forEach((f) => f());
}
/** Can this device be heard right now? What a TV tells the phones. */
export const audible = () => prefs.on && prefs.fx && desk?.ctx.state === 'running' && ready.has('effects');
(globalThis as { audible?: () => boolean }).audible = audible;

function wake() {
  const d = open();
  if (!d) return;
  if (d.ctx.state !== 'running' && !document.hidden) d.ctx.resume().catch(() => {});
  if (prefs.fx) void load('effects');
}
/** Nobody ever taps on a TV: without a tap to wait for, sound starts at once. A browser that refuses is asked again, until somebody touches the page. */
export function startTvSound(): () => void {
  startSound();
  const up = () => prefs.on && !audible() && wake();
  up();
  const id = setInterval(up, 2000);
  return () => clearInterval(id);
}
/** Called once by the app: sound may start at the first tap, sleeps with the page, and wakes up with it. */
export function startSound() {
  const tap = () => prefs.on && desk?.ctx.state !== 'running' && wake();
  for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, tap, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!desk) return;
    if (document.hidden) desk.ctx.suspend().catch(() => {});
    else desk.ctx.resume().catch(() => {});
  });
}

/* ---------------------------------------------------------- files */
interface Clip { buf: AudioBuffer; from: number }
const clips = new Map<string, Promise<Clip | null>>();
const ready = new Map<string, Clip>();
/** Every file starts with a tick 50 ms before its first sound; decoders add a delay of their own, so look for the tick. */
function start(buf: AudioBuffer) {
  const d = buf.getChannelData(0), n = Math.min(d.length, buf.sampleRate * 0.15);
  for (let i = 0; i < n; i++) if (Math.abs(d[i]!) > 0.1) return i / buf.sampleRate + 0.05;
  return 0.05;
}
function load(name: string): Promise<Clip | null> {
  let p = clips.get(name);
  if (!p) {
    p = (async () => {
      const d = open(), url = files[`./files/${name}.mp3`];
      if (!d || !url) return null;
      // the preview pages carry their files inside themselves
      const raw = url.startsWith('data:') ? Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer : await (await fetch(url)).arrayBuffer();
      const buf = await d.ctx.decodeAudioData(raw);
      const c = { buf, from: start(buf) };
      ready.set(name, c);
      return c;
    })().catch(() => {
      clips.delete(name); // a bad line: try again next time
      return null;
    });
    clips.set(name, p);
  }
  return p;
}
/** Fetches pieces ahead of time, when they would be heard. */
export const preloadMusic = (...names: Piece[]) => void (prefs.on && prefs.music && names.forEach(load));

/* ---------------------------------------------------------- playing */
const spots = marks as unknown as Record<string, [number, number]>;
const kinds = new Map<string, string[]>();
for (const k of Object.keys(spots)) {
  const base = k.replace(/\d$/, '');
  kinds.set(base, [...(kinds.get(base) ?? []), k]);
}
export const EFFECTS = [...kinds.keys()];
const lastAt = new Map<string, number>();
let voices = 0;
const note = (name: string, played: boolean) => {
  heard.push({ name, at: performance.now(), played });
  if (heard.length > 200) heard.shift();
};

export interface SfxOptions {
  /** ms from now */
  wait?: number;
  /** 1 = as recorded */
  vol?: number;
  /** speed and pitch; without it, small differences each time */
  rate?: number;
  /** the same sound again sooner than this (ms) is left out */
  gap?: number;
  /** for the one who holds this phone, also when the TV plays the table */
  mine?: boolean;
}
export function sfx(name: string, { wait = 0, vol = 1, rate, gap = 45, mine = MINE.has(name) }: SfxOptions = {}) {
  const set = kinds.get(name) ?? (spots[name] ? [name] : null);
  if (!set) return;
  if (document.hidden || (!mine && !tableHere())) return;
  const due = performance.now() + wait, last = lastAt.get(name) ?? -1e9;
  if (Math.abs(due - last) < gap) return;
  lastAt.set(name, due);
  const c = ready.get('effects'), d = desk;
  const can = !!c && !!d && prefs.on && prefs.fx && d.ctx.state === 'running' && voices < 24;
  note(name, can);
  if (!can) return;
  const [at, len] = spots[set[Math.floor(Math.random() * set.length)]!]!;
  const src = d.ctx.createBufferSource(), g = d.ctx.createGain();
  src.buffer = c.buf;
  src.playbackRate.value = rate ?? (set.length > 1 ? 0.95 + Math.random() * 0.1 : 1);
  g.gain.value = vol;
  src.connect(g).connect(d.fx);
  voices++;
  src.onended = () => {
    voices--;
    g.disconnect();
  };
  src.start(d.ctx.currentTime + wait / 1000, c.from + at, len);
}

export interface Playing { stop(fade?: number): void }
const QUIET: Playing = { stop() {} };
let now: Playing = QUIET;
/**
 * Plays a piece, in place of the one before. `at` = seconds until its first sound; when the file comes late, it starts in the middle, still in time.
 * One piece at a time: two winners' shows never play over each other.
 */
export function music(name: Piece, at = 0, fadeOld = 0.12): Playing {
  now.stop(fadeOld);
  if (!tableHere()) return (now = QUIET);
  note(name, prefs.on && prefs.music);
  if (!prefs.on || !prefs.music || document.hidden || !open()) return (now = QUIET);
  const due = performance.now() + at * 1000;
  let off = false, src: AudioBufferSourceNode | null = null, g: GainNode | null = null;
  const me: Playing = {
    stop(fade = 0.25) {
      if (off) return;
      off = true;
      if (!src || !g || !desk) return;
      const t = desk.ctx.currentTime;
      g.gain.setValueAtTime(1, t);
      g.gain.linearRampToValueAtTime(0, t + fade);
      src.stop(t + fade + 0.02);
    },
  };
  void load(name).then((c) => {
    if (off || !c || !desk || desk.ctx.state !== 'running') return;
    const late = (performance.now() - due) / 1000, t = desk.ctx.currentTime;
    if (late > c.buf.duration - c.from - 0.5) return;
    src = desk.ctx.createBufferSource();
    g = desk.ctx.createGain();
    src.buffer = c.buf;
    src.connect(g).connect(desk.music);
    if (late > 0.02) {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.06);
    }
    src.start(t + Math.max(0, -late), c.from + Math.max(0, late));
    src.onended = () => g?.disconnect();
  });
  return (now = me);
}
export const stopMusic = (fade = 0.25) => now.stop(fade);
