/** The TV's side of the gamepad: what the player points at glows on the table; what is not on the table is written at the bottom. */
import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import type { PadView } from '../../shared/types';
import { REMOTE } from '../../shared/site';
import { Avatar } from '../ui/Avatar';
import './pad.css';

/** Games without anything secret in the hand: the TV shows what is pointed at, they can be played without looking at the phone. */
export const OPEN_GAMES = new Set(['trento', 'greedy', 'chevaux', 'chess', 'checkers']);

/** A 3D board that can be played square by square (chess, checkers): `pad` on its element. */
export interface PadSurface {
  n: number;
  /** only the dark squares count */
  dark?: boolean;
  start: number;
  press(sq: number): void;
  cancel(): void;
  state(): { sel: number | null; targets: number[]; captures: number[] };
}
export type PadBoard = HTMLElement & { pad?: PadSurface };

/* ---------- does this person want the gamepad? remembered on this phone ---------- */
const KEY = 'tgos.pad';
let on = REMOTE; // the controller is a console each time it opens
try {
  on ||= localStorage.getItem(KEY) === '1';
} catch {
  /* private mode */
}
const subs = new Set<() => void>();
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const news = () => subs.forEach((f) => f());
/** The pad is offered when a TV shows the table; in the controller, always. */
export const padFits = (snap: { screens?: number }) => REMOTE || !!snap.screens;
/** The TV can lose the table for a moment (Wi-Fi): the console must not leave the player's hands for that. */
const TV_AWAY_MS = 30_000;
export function usePadFits(snap: { screens?: number }): boolean {
  const fits = padFits(snap);
  const [held, setHeld] = useState(fits);
  useEffect(() => {
    if (fits) return setHeld(true);
    const id = setTimeout(() => setHeld(false), TV_AWAY_MS);
    return () => clearTimeout(id);
  }, [fits]);
  return fits || held;
}
export const usePadOn = () => useSyncExternalStore(sub, () => on);
export function setPadOn(v: boolean) {
  on = v;
  try {
    if (!REMOTE) localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* until the page closes */
  }
  news();
}

/* ---------- on the TV ---------- */
let point: { from: string; pad: PadView } | null = null;
export function setPoint(from: string, pad: PadView | null) {
  if (pad) point = { from, pad };
  else if (point?.from === from) point = null;
  news();
}
/** What the gamepad points at: only ever set on a TV. */
export const usePoint = () => useSyncExternalStore(sub, () => point)?.pad;

const find = (root: HTMLElement, k: string) => root.querySelector<HTMLElement>(`[data-seat="${CSS.escape(k)}"], [data-testid="${CSS.escape(k)}"], [data-pick="${CSS.escape(k)}"]`);

/** `quiet`: everything there is to point at is on the screen already (the shelf of games). */
export function PadBar({ root, name, color, quiet }: { quiet?: boolean; root: RefObject<HTMLElement | null>; name(id: string): string; color(id: string): number }) {
  const p = useSyncExternalStore(sub, () => point);
  const [used, setUsed] = useState(false);
  const [here, setHere] = useState('');
  useEffect(() => {
    if (p) setUsed(true);
    // the table may be drawn again at any moment (a new throw): keep the marks on it
    const mark = () => {
      const el = root.current;
      if (!el) return;
      const want = new Map<HTMLElement, string>();
      const seen: string[] = [];
      p?.pad.items.forEach((it, i) => {
        const x = find(el, it.k);
        if (!x) return;
        seen.push(it.k);
        want.set(x, (i === p.pad.at ? 'at ' : '') + (it.on ? 'on ' : '') + 'can');
      });
      for (const x of el.querySelectorAll<HTMLElement>('[data-point]')) if (!want.has(x)) delete x.dataset.point;
      for (const [x, how] of want) if (x.dataset.point !== how) x.dataset.point = how;
      setHere(seen.join('\n'));
    };
    mark();
    const id = setInterval(mark, 120);
    return () => clearInterval(id);
  }, [p, root]);
  if (!used || quiet) return null;
  const there = new Set(here.split('\n'));
  return (
    <div className="tv-pad">
      {p && (
        <div className="tv-pad-bar" data-testid="tv-pad">
          <span className="tv-pad-who">
            <Avatar name={name(p.from)} color={color(p.from)} size={40} />
            <b>{name(p.from)}</b>
          </span>
          {p.pad.items.map((it, i) => (there.has(it.k) ? null : (
            <span key={it.k} className={'tv-pad-item' + (i === p.pad.at ? ' is-at' : '')}>
              {it.text}
            </span>
          )))}
        </div>
      )}
    </div>
  );
}
