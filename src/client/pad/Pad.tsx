/**
 * The phone as a gamepad, for a table shown on the TV. The game's own board stays alive behind it, out of sight: the pad walks through
 * the buttons that the board offers, row by row, and presses them. So every rule and every button of a game works without a word about
 * the pad in that game; only boards made of squares (chess, checkers) tell how to press one (`PadSurface`).
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ClientMsg, PadView } from '../../shared/types';
import { useI18n } from '../i18n';
import { setPadOn, type PadBoard } from './point';
import './pad.css';

type Dir = 'up' | 'down' | 'left' | 'right';
type Row = { el: Element; items: HTMLElement[]; cols: number };

const PadIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7.200 7h9.600c2.600 0 4 2 4.500 5l.6 3.600c.3 2.300-2.600 3.400-4 1.600L16 14.800H8l-1.900 2.400c-1.400 1.800-4.300.7-4-1.600L2.700 12c.5-3 1.900-5 4.500-5Z" />
    <path d="M7.800 9.400v3M6.300 10.900h3M15.300 10h.01M17.300 11.800h.01" />
  </svg>
);

export const PadButton = () => {
  const { t } = useI18n();
  return (
    <button className="btn pad-on" onClick={() => setPadOn(true)} data-testid="pad-on" data-nopad>
      <PadIcon /> {t('pad.on')}
    </button>
  );
};

const keyOf = (b: HTMLElement, i: number) => b.dataset.seat ?? b.dataset.testid ?? 'b' + i;
const textOf = (b: HTMLElement) => (b.textContent?.trim() || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 70);

export function Pad({ root, send, active, beat, waiting }: { root: RefObject<HTMLElement | null>; send(m: ClientMsg): void; active: boolean; beat: number; waiting: string }) {
  const { t } = useI18n();
  const cur = useRef({ key: '', row: null as Element | null, sq: -1, board: false });
  const sent = useRef('');
  const live = useRef({ active, beat });
  live.current = { active, beat };
  const [aside, setAside] = useState(false);
  const [now, setNow] = useState({ any: false, text: '', main: '', undo: false });

  /** What can be pressed at this moment. */
  const look = useCallback(() => {
    const el = root.current!;
    const { active } = live.current;
    const host = el.querySelector<PadBoard>('[data-testid=board3d]');
    const promo = el.querySelector('.promo');
    const rows: Row[] = [];
    for (const b of (promo ?? el).querySelectorAll<HTMLElement>('button:not(:disabled)')) {
      if (!b.offsetWidth || b.closest('.board3d-tools, [data-nopad]') || (!active && b.closest('.chess-actions'))) continue;
      // a list has one button per line of the list
      const box = b.closest('[data-pad-cols]') ?? b.parentElement!;
      const last = rows.find((r) => r.el === box);
      if (last) last.items.push(b);
      else rows.push({ el: box, items: [b], cols: Number((box as HTMLElement).dataset.padCols) || 0 });
    }
    return { rows, board: active && !promo ? host?.pad : undefined };
  }, [root]);

  const refresh = useCallback(() => {
    const el = root.current;
    if (!el) return;
    // rules, first steps: a window of the board is read on the phone
    const window_ = !!el.querySelector('.modal-back');
    setAside(window_);
    const { rows, board } = window_ ? { rows: [], board: undefined } : look();
    const c = cur.current;
    const all = rows.flatMap((r) => r.items);
    const boxes = [board, ...rows.map((r) => r.el)].filter(Boolean);
    const same = c.board ? !!board : rows.some((r) => r.el === c.row);
    const first = c.board ? !!board : rows[0]?.el === c.row && !board;
    if (!same || (!first && boxes.length !== (c as { n?: number }).n)) {
      // something new to play with: start at the top
      c.board = !!board;
      c.row = board ? null : (rows[0]?.el ?? null);
      c.key = '';
    }
    (c as { n?: number }).n = boxes.length;
    if (board && c.sq < 0) c.sq = board.start;
    let at = -1;
    if (!c.board && all.length) {
      at = all.findIndex((b, i) => keyOf(b, i) === c.key && (b.closest('[data-pad-cols]') ?? b.parentElement) === c.row);
      if (at < 0) at = all.indexOf(rows.find((r) => r.el === c.row)!.items.at(0)!);
      c.key = keyOf(all[at]!, at);
    }
    const pad: PadView | null =
      all.length || board
        ? { items: all.map((b, i) => ({ k: keyOf(b, i), text: textOf(b), ...(b.getAttribute('aria-pressed') === 'true' ? { on: true } : {}) })), at, ...(board ? { board: { at: c.board ? c.sq : -1, ...board.state() } } : {}) }
        : null;
    // now and then once more, for a TV that has just come
    const mark = JSON.stringify(pad) + (pad ? live.current.beat : '');
    if (mark !== sent.current) {
      sent.current = mark;
      send({ t: 'pad', pad });
    }
    const main = all.find((b) => b.classList.contains('btn-big'));
    setNow((o) => {
      const n = { any: !!pad, text: at >= 0 ? textOf(all[at]!) : '', main: main ? textOf(main) : '', undo: !!board && board.state().sel !== null };
      return JSON.stringify(o) === JSON.stringify(n) ? o : n;
    });
  }, [look, root, send]);

  const soon = useCallback(() => {
    refresh();
    setTimeout(refresh, 30);
  }, [refresh]);

  const go = useCallback(
    (d: Dir) => {
      const { rows, board } = look();
      const c = cur.current;
      const step = d === 'up' || d === 'left' ? -1 : 1;
      if (c.board && board) {
        const n = board.n;
        let r = Math.floor(c.sq / n), f = c.sq % n;
        if (d === 'left' || d === 'right') f += step * (board.dark ? 2 : 1);
        else if (d === 'down' && r === 0) {
          if (rows[0]) Object.assign(c, { board: false, row: rows[0].el, key: '' });
          return soon();
        } else {
          if (board.dark && r - step >= 0 && r - step < n) f += r % 2 ? -1 : 1;
          r -= step;
        }
        if (r >= 0 && r < n && f >= 0 && f < n) c.sq = r * n + f;
        return soon();
      }
      const all = rows.flatMap((x) => x.items);
      const y = rows.findIndex((x) => x.el === c.row);
      if (y < 0) return soon();
      const row = rows[y]!;
      const x = Math.max(0, row.items.findIndex((b) => keyOf(b, all.indexOf(b)) === c.key));
      let to = -1;
      if (d === 'left' || d === 'right') to = x + step;
      else if (row.cols) to = x + step * row.cols;
      if (row.items[to]) c.key = keyOf(row.items[to]!, all.indexOf(row.items[to]!));
      else if (d === 'up' || d === 'down') {
        const next = rows[y + step];
        if (next) {
          c.row = next.el;
          const b = next.items[step < 0 && next.cols ? next.items.length - 1 : 0]!;
          c.key = keyOf(b, all.indexOf(b));
        } else if (step < 0 && board) c.board = true;
      }
      soon();
    },
    [look, soon],
  );

  const ok = useCallback(() => {
    const { rows, board } = look();
    const c = cur.current;
    if (c.board && board) board.press(c.sq);
    else {
      const all = rows.flatMap((r) => r.items);
      all.find((b, i) => keyOf(b, i) === c.key && (b.closest('[data-pad-cols]') ?? b.parentElement) === c.row)?.click();
    }
    soon();
  }, [look, soon]);

  /** the second button: puts the piece back, or presses the large button of the game at once */
  const second = useCallback(() => {
    const { rows, board } = look();
    if (board && board.state().sel !== null) board.cancel();
    else rows.flatMap((r) => r.items).find((b) => b.classList.contains('btn-big'))?.click();
    soon();
  }, [look, soon]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 120);
    return () => {
      clearInterval(id);
      send({ t: 'pad', pad: null });
    };
  }, [refresh, send]);
  // the board plays on behind the pad
  useEffect(() => {
    const el = root.current;
    if (!el || aside) return;
    el.classList.add('is-padded');
    return () => el.classList.remove('is-padded');
  }, [root, aside]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (aside || (e.target as HTMLElement).closest?.('input, textarea')) return;
      const d = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Dir>)[e.key];
      if (!d && e.key !== 'Enter') return;
      e.preventDefault();
      if (d) go(d);
      else if (!e.repeat) ok();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [go, ok, aside]);

  if (aside) return null;
  return (
    <section className={'pad' + (now.any ? ' is-live' : '')} data-testid="pad" data-nopad>
      <div className="pad-screen" role="status">
        <b>{t('pad.look')}</b>
        <span data-testid="pad-text">{now.any ? now.text : waiting && t('pad.wait', { name: waiting })}</span>
      </div>
      <div className="pad-cross">
        {(['up', 'left', 'right', 'down'] as const).map((d) => (
          <Key key={d} className={'pad-arrow is-' + d} label={t('pad.' + d)} press={() => go(d)} again testId={'pad-' + d}>
            <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden>
              <path d="M12 6.500 19 16H5Z" fill="currentColor" />
            </svg>
          </Key>
        ))}
      </div>
      <div className="pad-acts">
        <Key className="pad-second" label={now.undo ? t('pad.undo') : now.main} off={!now.undo && !now.main} press={second} testId="pad-second">
          {now.undo ? t('pad.undo') : now.main || '·'}
        </Key>
        <Key className="pad-ok" label={t('pad.ok')} press={ok} testId="pad-ok">
          {t('pad.ok')}
        </Key>
      </div>
      <button className="link pad-off" onClick={() => setPadOn(false)} data-testid="pad-off">
        {t('pad.off')}
      </button>
    </section>
  );
}

/** Answers when the finger comes down, like a real gamepad. Held, an arrow goes on. */
function Key({ className, label, press, again, off, testId, children }: { className: string; label: string; press(): void; again?: boolean; off?: boolean; testId: string; children: React.ReactNode }) {
  const [down, setDown] = useState(false);
  const act = useRef(press);
  act.current = press;
  useEffect(() => {
    if (!down || !again) return;
    let id = setTimeout(function more() {
      act.current();
      id = setTimeout(more, 130);
    }, 380);
    return () => clearTimeout(id);
  }, [down, again]);
  return (
    <button
      type="button"
      className={className + (down ? ' is-down' : '')}
      aria-label={label}
      disabled={off}
      data-testid={testId}
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* the finger is gone already */
        }
        setDown(true);
        navigator.vibrate?.(12);
        act.current();
      }}
      onPointerUp={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
      // screen readers press without a finger
      onClick={(e) => e.detail === 0 && act.current()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}
