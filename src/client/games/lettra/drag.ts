import { useEffect, useRef, useState } from 'react';
import { SIZE } from '../../../games/lettra/logic';

/** Where a letter would land: a place on the rack (in the order shown), a square, or nowhere. */
export type Target = { rack: number } | { sq: number } | null;
export type Drag = { from: number; to: Target; w: number };

type Rules = {
  /** may this square take the letter? (free, or holding a letter placed this turn) */
  open: (sq: number) => boolean;
  drop: (from: number, to: Target) => void;
};

/** A letter starts to move after this many pixels: less than that is a tap. */
const START = 7;
const EDGE = 44;

/**
 * Letters follow the finger (or the mouse): along the rack, to the board, from square to square and back.
 * Listeners sit on the window and the letter in the air is a copy, so nothing is lost when React moves the
 * real one. `touch-action: none` on the letters keeps the page still.
 */
export function useLetterDrag(rules: Rules) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef(rules);
  live.current = rules;
  const root = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const pos = useRef('');
  const stop = useRef<(() => void) | null>(null);
  const ended = useRef(-1e9);
  const flying = useRef(false);
  useEffect(() => {
    // for browsers that would still slide the page although `touch-action` says no
    const el = root.current;
    const still = (e: TouchEvent) => flying.current && e.cancelable && e.preventDefault();
    el?.addEventListener('touchmove', still, { passive: false });
    return () => {
      el?.removeEventListener('touchmove', still);
      stop.current?.();
    };
  }, []);

  // the copy is drawn after the first move: put it where the finger is
  const setGhost = (el: HTMLDivElement | null) => {
    ghost.current = el;
    if (el) el.style.transform = pos.current;
  };

  const grab = (from: number) => (e: React.PointerEvent) => {
    if (stop.current || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const rack = root.current?.querySelector<HTMLElement>('.lrack');
    const board = root.current?.querySelector<HTMLElement>('.lettra-board');
    const wrap = board?.parentElement;
    if (!rack || !board || !wrap) return;
    const id = e.pointerId, x0 = e.clientX, y0 = e.clientY;
    const touch = e.pointerType !== 'mouse';
    let x = x0, y = y0, on = false, frame = 0;
    let to: Target = null, key = '';
    const scale = rack.getBoundingClientRect().width / rack.offsetWidth;
    const w = (rack.firstElementChild as HTMLElement).offsetWidth * scale;
    // everything around the board that can scroll: the enlarged board, then the page
    const rolls: HTMLElement[] = [];
    for (let p: HTMLElement | null = wrap; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) rolls.push(p);

    const at = (cx: number, cy: number): Target => {
      const r = rack.getBoundingClientRect();
      if (y > r.top && y < r.bottom + w && x > r.left - w && x < r.right + w) {
        let best = 0, near = Infinity;
        // offsetLeft: the places themselves, not the letters sliding out of the way
        [...rack.children].forEach((c, k) => {
          const el = c as HTMLElement;
          const d = Math.abs(r.left + (el.offsetLeft + el.offsetWidth / 2) * scale - cx);
          if (d < near) (near = d), (best = k);
        });
        return { rack: best };
      }
      const v = wrap.getBoundingClientRect();
      if (cx < v.left || cx > v.right || cy < v.top || cy > v.bottom) return null;
      const a = board.querySelector('[data-sq="0"]')!.getBoundingClientRect();
      const z = board.querySelector(`[data-sq="${SIZE * SIZE - 1}"]`)!.getBoundingClientRect();
      const step = (z.left - a.left) / (SIZE - 1);
      const col = (cx - a.left - a.width / 2) / step, row = (cy - a.top - a.height / 2) / step;
      // the closest square that can take the letter: small squares, big fingers
      let best = -1, near = 0.85;
      for (let i = Math.floor(row); i <= Math.floor(row) + 1; i++)
        for (let j = Math.floor(col); j <= Math.floor(col) + 1; j++) {
          if (i < 0 || j < 0 || i >= SIZE || j >= SIZE) continue;
          const d = Math.hypot(i - row, j - col);
          if (d < near && live.current.open(i * SIZE + j)) (near = d), (best = i * SIZE + j);
        }
      return best < 0 ? null : { sq: best };
    };

    const show = () => {
      // under a finger the letter rises above it, little by little, so that it stays in sight
      const lift = touch ? w * 0.95 * Math.min(1, Math.hypot(x - x0, y - y0) / 40) : 0;
      to = at(x, y - lift);
      pos.current = `translate(${x}px, ${y - lift}px) translate(-50%, -50%)`;
      if (ghost.current) ghost.current.style.transform = pos.current;
      const k = JSON.stringify(to);
      if (k !== key) {
        key = k;
        setDrag({ from, to, w });
      }
    };

    /** near an edge, what is hidden comes closer; only the way the finger went, as the rack itself is near the bottom */
    const roll = () => {
      frame = requestAnimationFrame(roll);
      let moved = false;
      const by = (el: Element, dx: number, dy: number) => {
        const l = el.scrollLeft, t = el.scrollTop;
        el.scrollBy(dx, dy);
        if (el.scrollLeft !== l || el.scrollTop !== t) moved = true;
      };
      for (const el of rolls) {
        const r = el.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        by(el, x < r.left + EDGE ? -6 : x > r.right - EDGE ? 6 : 0, y < r.top + EDGE && y < y0 - 20 ? -6 : y > r.bottom - EDGE && y > y0 + 20 ? 6 : 0);
      }
      const bar = 70; // the title bar stays on top of the page
      const below = y > innerHeight - EDGE && y > y0 + 20 && y < rack.getBoundingClientRect().top; // over the rack there is nothing more to look for
      by(document.scrollingElement!, 0, y < bar + EDGE && y < y0 - 20 ? -6 : below ? 6 : 0);
      if (moved) show();
    };

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      x = ev.clientX;
      y = ev.clientY;
      if (!on) {
        if (Math.hypot(x - x0, y - y0) < START) return;
        on = flying.current = true;
        frame = requestAnimationFrame(roll);
      }
      ev.preventDefault();
      show();
    };
    const finish = (drop: boolean) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
      removeEventListener('resize', leave);
      cancelAnimationFrame(frame);
      stop.current = null;
      flying.current = false;
      if (!on) return;
      ended.current = performance.now();
      setDrag(null);
      if (drop) live.current.drop(from, to);
    };
    const up = (ev: PointerEvent) => ev.pointerId === id && finish(true);
    const cancel = (ev: PointerEvent) => ev.pointerId === id && finish(false);
    const leave = () => finish(false);
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('resize', leave);
    stop.current = leave;
  };

  /** the browser still sends a click after a drag: it must not count as a tap (a new touch does) */
  const noClick = {
    onPointerDownCapture: () => void (ended.current = -1e9),
    onClickCapture: (e: React.MouseEvent) => performance.now() - ended.current < 120 && e.stopPropagation(),
  };

  return { drag, grab, root, setGhost, noClick };
}
