/**
 * The phone as a pocket console, for a table shown on the TV. The game's own board is the picture on the console's screen, drawn smaller:
 * the pad walks through the buttons that the board offers and presses them, and a finger on the screen works too. So every rule and every
 * button of a game works without a word about the pad in that game; only boards made of squares (chess, checkers) tell how to press one
 * (`PadSurface`). In games with nothing secret in the hand (`open`) the TV also shows what is pointed at; in the others only this screen does.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ClientMsg, PadView } from '../../shared/types';
import { useI18n } from '../i18n';
import { Brand } from '../ui/Brand';
import { setPadOn, setPoint, type PadBoard } from './point';
import { createStick, type Dir, type Lean } from './stick';
import './pad.css';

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
const textOf = (b: HTMLElement) => (b.dataset.padName || b.textContent?.trim() || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 70);

const CLICKS = 'button:not(:disabled), [role=button], [data-pad], input:not(:disabled)';
/** the large button of the moment, most urgent first */
const MAIN = ['[data-pad-main]', '.fo-catch', '.fo-callbtn.is-late', '.lo-shout', '.btn-big', '.btn-gold', '.fo-callbtn'];
/** where to start: what the game itself lights up */
const FIRST = ['[data-pad-first]', '.is-playable', 'input', '.ltile', '.is-can', '.sp-vow', '.jk-pile.is-hot', '.gr-card', '.btn-gold', '.is-on'];
const mid = (b: Element) => {
  const r = b.getBoundingClientRect();
  const h = r.height * (Number((b as HTMLElement).dataset.padH) || 1); // a card under others: only the strip that is seen
  return { x: r.left + r.width / 2, y: r.top + h / 2, w: r.width, h };
};
type Spot = ReturnType<typeof mid>;
const closest = (all: HTMLElement[], to: Spot) => {
  const far = (b: HTMLElement) => ((c) => Math.hypot(c.x - to.x, c.y - to.y))(mid(b));
  const near = all.filter((b) => b.closest('[data-pad-free]'));
  return near.length ? near.reduce((a, b) => (far(b) < far(a) ? b : a)) : undefined;
};
/** The next thing in that direction, as the eye sees it. */
function toward(all: HTMLElement[], from: HTMLElement, d: Dir) {
  const a = mid(from), flat = d === 'left' || d === 'right', sign = d === 'left' || d === 'up' ? -1 : 1;
  // cards in columns, tiles in a heap: no lines to follow
  const free = !!from.closest('[data-pad-free]');
  let best: HTMLElement | undefined, least = Infinity;
  for (const b of all) {
    if (b === from) continue;
    const c = mid(b);
    const on = sign * (flat ? c.x - a.x : c.y - a.y), off = Math.abs(flat ? c.y - a.y : c.x - a.x);
    // to the side: on the same line only. Up and down: another line, the nearest one first
    if (on < (free && flat ? a.w * 0.4 : 3) || (flat ? !(free && b.closest('[data-pad-free]')) && off > Math.max(a.h, c.h) * 0.5 : on < Math.min(a.h, c.h) * 0.45)) continue;
    const far = flat ? on + off : on * 2 + Math.max(0, off - (a.w + c.w) / 4);
    if (far < least) (least = far), (best = b);
  }
  // at the end of a line: the next one of the same group (a hand of cards on two lines)
  if (!best && flat && !free) {
    const group = all.filter((b) => b.parentElement === from.parentElement);
    best = group[group.indexOf(from) + sign];
  }
  // still nothing: what stands beside, a little higher or lower (the console lying down: the table on the left, the hand on the right)
  if (!best && flat && !free)
    for (const b of all) {
      const c = mid(b), on = sign * (c.x - a.x), off = Math.abs(c.y - a.y);
      if (b === from || on < a.w * 0.6 || off > Math.max(a.h, c.h) * 1.2) continue;
      if (on + off * 2 < least) (least = on + off * 2), (best = b);
    }
  return best;
}

/** `tall`: a larger screen. `glow`: a game with cards of one player, for all to see: walked by what the eye sees, and the TV shows it. `open`: nothing secret in the hand, the TV shows what is pointed at. `menu`: what stands behind the Menu button. */
/** `head`: other words than "your turn" at the top of the screen. `fixed`: there is no page without the console to go to. */
export function Pad({ root, send, active, beat, waiting, open, glow, tall, title, menu, chat, head, fixed }: { head?: string; fixed?: boolean; root: RefObject<HTMLElement | null>; send(m: ClientMsg): void; active: boolean; beat: number; waiting: string; open: boolean; glow?: boolean; tall?: boolean; title: string; menu?: ReactNode; chat?: boolean }) {
  const { t } = useI18n();
  const glass = useRef<HTMLDivElement>(null);
  const [menuOn, setMenuOn] = useState(false);
  /** has the player moved since their turn came? until then, the best thing to start with is pointed at */
  const touched = useRef(false);
  useEffect(() => void (active && (touched.current = false)), [active]);
  const here = useRef<{ el: HTMLElement | null; id: string; at?: Spot; free?: boolean }>({ el: null, id: '' });
  const cur = useRef({ key: '', row: null as Element | null, sq: -1, board: false });
  const sent = useRef('');
  const live = useRef({ active, beat });
  live.current = { active, beat };
  const [now, setNow] = useState({ any: false, text: '', main: '', undo: false });

  /** What can be pressed at this moment. */
  const look = useCallback(() => {
    const el = root.current!;
    const { active } = live.current;
    const host = el.querySelector<PadBoard>('[data-testid=board3d]');
    // a question or a window of the board comes first
    const promo = el.querySelector('.promo');
    const win = [...el.querySelectorAll('.modal-back')].pop();
    const rows: Row[] = [];
    const eye = !open || !!win; // go by what is seen on this screen, not row by row as on the TV
    if (eye) {
      const all = [...(win ?? el).querySelectorAll<HTMLElement>(CLICKS)].filter((b) => b.offsetWidth && !b.closest('[data-nopad]'));
      return { rows: all.length ? [{ el, items: all, cols: 0 }] : rows, board: undefined, eye, win };
    }
    for (const b of (promo ?? el).querySelectorAll<HTMLElement>('button:not(:disabled)')) {
      if (!b.offsetWidth || b.closest('.board3d-tools, [data-nopad]') || (!active && b.closest('.chess-actions'))) continue;
      // a list has one button per line of the list
      const box = b.closest('[data-pad-cols]') ?? b.parentElement!;
      const last = rows.find((r) => r.el === box);
      if (last) last.items.push(b);
      else rows.push({ el: box, items: [b], cols: Number((box as HTMLElement).dataset.padCols) || 0 });
    }
    return { rows, board: active && !promo ? host?.pad : undefined, eye, win };
  }, [root, open]);

  /** a finger that has just moved the picture keeps it where it is */
  const calm = useRef(0);
  /** the thing pointed at glows on this screen, and is in sight */
  const mark = useCallback(
    (b: HTMLElement | null, show: boolean) => {
      const el = root.current!;
      for (const x of el.querySelectorAll<HTMLElement>('[data-point]')) if (x !== b) delete x.dataset.point;
      if (!b) return;
      if (b.dataset.point !== 'at') b.dataset.point = 'at';
      if (!show && Date.now() < calm.current) return;
      for (let box = b.parentElement; box; box = box === el ? null : box.parentElement) {
        if (box.scrollHeight < box.clientHeight + 4 || !/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
        const r = b.getBoundingClientRect(), s = box.getBoundingClientRect();
        const z = s.height / box.offsetHeight || 1;
        if (r.height < s.height - 30 && (r.top < s.top + 6 || r.bottom > s.bottom - 6)) box.scrollBy({ top: (r.top + r.height / 2 - s.top - s.height / 2) / z, behavior: 'smooth' }), (calm.current = Date.now() + 700);
      }
    },
    [root],
  );

  const refresh = useCallback(() => {
    const el = root.current;
    if (!el) return;
    const { rows, board, eye, win } = look();
    el.classList.toggle('has-win', !!win);
    const c = cur.current;
    const all = rows.flatMap((r) => r.items);
    const tell = (n: { any: boolean; text: string; main: string; undo: boolean }) => setNow((o) => (JSON.stringify(o) === JSON.stringify(n) ? o : n));
    if (eye) {
      const show = (pad: PadView | null) => {
        const news = JSON.stringify(pad) + (pad ? live.current.beat : '');
        if (sent.current === news) return;
        sent.current = news;
        setPoint('me', pad);
        if (open || glow) send({ t: 'pad', pad });
      };
      const h = here.current;
      if (h.el && el.contains(h.el)) h.at = mid(h.el);
      const best = () => FIRST.map((q) => all.find((b) => b.matches(q))).find(Boolean);
      let at = h.el && all.includes(h.el) ? h.el : null;
      if (!touched.current) at = best() ?? at;
      const kept = !!at && at === h.el;
      at ??= (h.id && all.find((b) => b.dataset.testid === h.id)) || null;
      if (!at && all.length && h.at && h.free) at = closest(all, h.at) ?? best() ?? null;
      if (!at && all.length) {
        const near = h.el && all.find((b) => b.parentElement === h.el!.parentElement);
        at = near ?? best() ?? all[0]!;
      }
      here.current = { el: at, id: at?.dataset.testid ?? '', at: at ? mid(at) : h.at, free: !!at?.closest('[data-pad-free]') };
      mark(at, !kept);
      show(glow && !win && at ? { items: [{ k: at.dataset.testid ?? '', text: textOf(at) }], at: 0, tell: el.querySelector<HTMLElement>('[data-pad-tell]')?.dataset.padTell } : null);
      const main = MAIN.map((q) => all.find((b) => b.matches(q))).find(Boolean);
      return tell({ any: all.length > 0, text: '', main: main ? textOf(main) : '', undo: false });
    }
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
    const news = JSON.stringify(pad) + (pad ? live.current.beat : '');
    if (news !== sent.current) {
      sent.current = news;
      setPoint('me', pad);
      send({ t: 'pad', pad });
    }
    const to = at >= 0 ? all[at]! : null;
    mark(to, to !== here.current.el);
    here.current.el = to;
    const main = all.find((b) => b.classList.contains('btn-big'));
    tell({ any: !!pad, text: at >= 0 ? textOf(all[at]!) : '', main: main ? textOf(main) : '', undo: !!board && board.state().sel !== null });
  }, [look, mark, open, glow, root, send]);

  const soon = useCallback(() => {
    refresh();
    setTimeout(refresh, 30);
  }, [refresh]);

  const go = useCallback(
    (d: Dir) => {
      const { rows, board, eye, win } = look();
      touched.current = true;
      if (eye) {
        const all = rows[0]?.items ?? [], from = here.current.el;
        const to = from && all.includes(from) ? toward(all, from, d) : all[0];
        if (to) {
          here.current = { ...here.current, el: to, id: to.dataset.testid ?? '' };
          mark(to, true);
        } else if (d === 'up' || d === 'down') (win?.querySelector('.modal') ?? root.current!).scrollBy({ top: d === 'up' ? -90 : 90, behavior: 'smooth' });
        return soon();
      }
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
    [look, mark, root, soon],
  );

  const ok = useCallback(() => {
    const { rows, board, eye } = look();
    const c = cur.current;
    touched.current = true;
    if (eye) {
      const b = here.current.el;
      if (!b || !rows[0]?.items.includes(b)) return soon();
      const field = !!b.closest('[data-pad-field]');
      if (b instanceof HTMLInputElement) return b.focus(); // the keyboard of the phone
      const heap = b.closest<HTMLElement>('[data-pad-free]'), was = heap?.dataset.padFree, spot = mid(b);
      b.click();
      if (heap || b.closest('[data-pad-stay]')) {
        // a card has gone from here (or has been picked up): on to what lies closest to where it was
        setTimeout(() => {
          if (heap && heap.dataset.padFree !== was) {
            const next = look().rows[0]?.items.filter((x) => x !== b && heap.contains(x)) ?? [];
            if (next.length) here.current = { el: next.find((x) => x.dataset.padNext) ?? closest(next, spot)!, id: '' };
            if (here.current.el) (here.current.id = here.current.el.dataset.testid ?? ''), mark(here.current.el, true);
          }
          refresh();
        }, 40);
        return;
      }
      // from the hand to where the card or the letter goes, and back
      setTimeout(() => {
        const el = root.current;
        const to = !el || el.querySelector('.modal-back') ? null : el.querySelector<HTMLElement>(field ? '[data-pad-back]' : '[data-pad-start]');
        if (to) {
          here.current = { ...here.current, el: to, id: to.dataset.testid ?? '' };
          mark(to, true);
        } else if (field) here.current = { ...here.current, el: null, id: '' };
        refresh();
      }, 40);
      return;
    }
    if (c.board && board) board.press(c.sq);
    else {
      const all = rows.flatMap((r) => r.items);
      all.find((b, i) => keyOf(b, i) === c.key && (b.closest('[data-pad-cols]') ?? b.parentElement) === c.row)?.click();
    }
    soon();
  }, [look, mark, refresh, root, soon]);

  /** the second button: puts the piece back, or presses the large button of the game at once */
  const second = useCallback(() => {
    const { rows, board, eye } = look();
    const all = rows.flatMap((r) => r.items);
    if (board && board.state().sel !== null) board.cancel();
    else (eye ? MAIN.map((q) => all.find((b) => b.matches(q))).find(Boolean) : all.find((b) => b.classList.contains('btn-big')))?.click();
    if (glow) touched.current = false; // on to what a hint shows, or to the card just drawn
    soon();
  }, [look, glow, soon]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 120);
    return () => {
      clearInterval(id);
      setPoint('me', null);
      send({ t: 'pad', pad: null });
    };
  }, [refresh, send]);

  /* ---------- the board on the console's screen ---------- */
  const [late, setLate] = useState(false);
  useLayoutEffect(() => {
    const el = root.current, box = glass.current;
    // drawn before the board it shows (the shelf, opened with the console already on): once more, before anything is painted
    if (!el || !box) return setLate(true);
    el.classList.add('is-lcd');
    const css = el.style;
    const fit = () => {
      const a = box.getBoundingClientRect(), b = (el.offsetParent ?? document.body).getBoundingClientRect();
      css.setProperty('--x', a.left - b.left + 'px');
      css.setProperty('--y', a.top - b.top + 'px');
      css.setProperty('--w-lcd', box.clientWidth + 'px');
      css.setProperty('--h-lcd', box.clientHeight + 'px');
      size();
    };
    let z = 0, win = false;
    const over = () => el.scrollHeight > el.clientHeight + 3 || el.scrollWidth > el.clientWidth + 3;
    const least = () => Number(getComputedStyle(el).getPropertyValue('--lcd-min')) || 0.6;
    /** the largest size at which everything is in sight; below the smallest one, the screen follows what is pointed at */
    const size = (from = 0.9) => {
      const min = least();
      for (z = from; ; z = Math.max(min, z - 0.05)) {
        css.setProperty('--lcd', z.toFixed(2));
        css.setProperty('--in', (box.clientHeight - 12) / Number(z.toFixed(2)) + 'px');
        if (z <= min || !over()) return;
      }
    };
    fit();
    // a phone that is turned goes through sizes that are neither the old one nor the new one: measured in between, the board stayed too small
    let calmed = 0;
    const turned = () => {
      fit();
      clearTimeout(calmed);
      calmed = window.setTimeout(fit, 700);
    };
    const ro = new ResizeObserver(turned);
    ro.observe(box);
    addEventListener('resize', turned);
    const finger = () => void (calm.current = Date.now() + 6000);
    el.addEventListener('pointerdown', finger);
    let twice = 0, room = 0;
    const id = setInterval(() => {
      const w = !!el.querySelector('.modal-back');
      if (w !== win) {
        win = w;
        el.scrollTop = 0;
        return size();
      }
      // twice in a row: a card in the air is not a board that is too big
      twice = z > least() && over() ? twice + 1 : 0;
      if (twice > 1) size(z);
      // much less on the board than before (a new turn): larger again
      // (what stands on it, not the sheet under it: some boards are always as high as the screen)
      const on = document.createRange();
      on.selectNodeContents(el.firstElementChild!);
      const all = Math.min(el.firstElementChild!.getBoundingClientRect().height, on.getBoundingClientRect().height || Infinity);
      room = z < 0.85 && !w && all < el.clientHeight * 0.82 ? room + 1 : 0;
      if (room === 6) size();
    }, 250);
    return () => {
      ro.disconnect();
      clearTimeout(calmed);
      removeEventListener('resize', turned);
      el.removeEventListener('pointerdown', finger);
      clearInterval(id);
      el.classList.remove('is-lcd', 'has-win');
      for (const k of ['--x', '--y', '--w-lcd', '--h-lcd', '--lcd', '--in']) css.removeProperty(k);
      for (const x of el.querySelectorAll<HTMLElement>('[data-point]')) delete x.dataset.point;
    };
  }, [root, open, late]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (menuOn || (e.target as HTMLElement).closest?.('input, textarea')) return;
      const d = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Dir>)[e.key];
      if (!d && e.key !== 'Enter') return;
      e.preventDefault();
      if (d) go(d);
      else if (!e.repeat) ok();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [go, ok, menuOn]);

  const label2 = now.undo ? t('pad.undo') : now.main;
  return (
    <section className={'pad' + (now.any ? ' is-live' : '') + (open && !tall ? '' : ' is-hand')} data-testid="pad" data-nopad>
      <div className="pad-body">
        <svg className="pad-lower" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d="M0 9C30 -3 70 -3 100 9V100H0Z" fill="url(#pad-felt)" />
          <path d="M0 9C30 -3 70 -3 100 9" fill="none" stroke="#d9b356" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <defs>
            <linearGradient id="pad-felt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1f7253" />
              <stop offset=".5" stopColor="#144b37" />
              <stop offset="1" stopColor="#08291d" />
            </linearGradient>
          </defs>
        </svg>
        <div className="pad-screen">
          <div className="pad-head" role="status">
            <i className="pad-lamp" />
            <b>{head ?? (active ? t('pad.turn') : waiting ? t('pad.wait', { name: waiting }) : t('pad.look'))}</b>
            <span>{title}</span>
          </div>
          <div className="pad-glass" ref={glass} />
          {open && (
            <div className="pad-strip" data-testid="pad-text">
              {now.text}
            </div>
          )}
        </div>
        <Brand />
        <Stick go={go} ok={ok} />
        <div className="pad-acts">
          <span className="pad-act is-second">
            <Key className="pad-second" label={label2} off={!label2} press={second} testId="pad-second">
              <Suit d={SPADE} />
            </Key>
            <small>{label2}</small>
          </span>
          <span className="pad-act is-ok">
            <Key className="pad-ok" label={t('pad.ok')} press={ok} testId="pad-ok">
              <Suit d={CLUB} />
            </Key>
            <small>{t('pad.ok')}</small>
          </span>
        </div>
        <div className="pad-pills">
          <button className="pad-pill" onClick={() => setMenuOn(true)} data-testid="pad-menu">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" />
            </svg>
            {t('pad.menu')}
          </button>
          {chat && <span className="chat-slot" id="chat-slot" />}
        </div>
        <span className="pad-vents" aria-hidden>
          <i /><i /><i /><i />
        </span>
      </div>
      {menuOn && (
        <div className="modal-back pad-menu-back" onClick={() => setMenuOn(false)}>
          <div className="modal pad-menu" role="dialog" aria-modal aria-label={t('pad.menu')} onClick={(e) => (e.target as HTMLElement).closest('[data-shut]') ? setMenuOn(false) : e.stopPropagation()}>
            <button className="btn btn-gold" onClick={() => setMenuOn(false)} data-testid="pad-menu-close">
              {t('pad.close')}
            </button>
            {!fixed && (
              <button className="btn btn-ghost" onClick={() => setPadOn(false)} data-testid="pad-off">
                {t('pad.off')}
              </button>
            )}
            {menu}
          </div>
        </div>
      )}
    </section>
  );
}

const SPADE = 'M0-9C5-3 9-1 9 4A4.600 4.600 0 0 1 1.500 7L3 11H-3L-1.500 7A4.600 4.600 0 0 1-9 4C-9-1-5-3 0-9Z';
const CLUB = 'M0-10A4.800 4.800 0 0 1 4-2.600A4.800 4.800 0 1 1 1.500 5L3 10H-3L-1.500 5A4.800 4.800 0 1 1-4-2.600A4.800 4.800 0 0 1 0-10Z';
const Suit = ({ d }: { d: string }) => (
  <svg viewBox="-19 -19 38 38" aria-hidden>
    <path d={d} fill="currentColor" />
  </svg>
);

/**
 * The joystick, made to be used without looking: the thumb may land anywhere on the left side and slide from there. A tap on the edge of the
 * disc is one step that way, a press on the middle is OK. Held to one side, it goes on; every step is a small buzz. How it feels: `stick.ts`.
 */
function Stick({ go, ok }: { go(d: Dir): void; ok(): void }) {
  const { t } = useI18n();
  const disc = useRef<HTMLDivElement>(null);
  const act = useRef(go), press = useRef(ok);
  act.current = go;
  press.current = ok;
  const finger = useRef<number | null>(null);
  const [lean, setLean] = useState<Lean | null>(null);
  const d = lean?.d ?? null;
  const step = (d: Dir) => {
    navigator.vibrate?.(9);
    act.current(d);
  };
  const [stick] = useState(() => createStick(step, setLean, () => {
    navigator.vibrate?.(14);
    press.current();
  }));
  useEffect(() => () => stick.up(false), [stick]);
  const up = (e: React.PointerEvent) => {
    if (finger.current !== e.pointerId) return;
    finger.current = null;
    stick.up(e.type === 'pointerup');
  };
  return (
    <div
      className="pad-zone"
      onPointerDown={(e) => {
        if (finger.current !== null) return;
        e.preventDefault();
        finger.current = e.pointerId;
        oneTouch(e.clientX, e.clientY);
        const b = disc.current!.getBoundingClientRect();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* the finger is gone already */
        }
        stick.down(e.clientX, e.clientY, b.left + b.width / 2, b.top + b.height / 2, b.width);
      }}
      onPointerMove={(e) => finger.current === e.pointerId && stick.move(e.clientX, e.clientY)}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className={'pad-stick' + (d ? ' is-' + d : '')} ref={disc} role="group" aria-label={t('pad.stick')}>
        {(['up', 'right', 'down', 'left'] as const).map((k) => (
          // screen readers and tests press these; a finger is read by the zone around
          <button key={k} type="button" className={'pad-way way-' + k} aria-label={t('pad.' + k)} onClick={(e) => e.detail === 0 && step(k)} data-testid={'pad-' + k}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M12 7 19 16.500Q12 13.500 5 16.500Z" fill="currentColor" />
            </svg>
          </button>
        ))}
        <span className="pad-cap" style={{ transform: `translate(${lean?.x ?? 0}px, ${lean?.y ?? 0}px)` }}>
          <i />
        </span>
      </div>
    </div>
  );
}

/**
 * A key acts when the finger comes down, and the console may be gone when it goes up (a game starts): the browser would then click whatever
 * stands behind. That click is dropped.
 */
function oneTouch(x: number, y: number) {
  const drop = (e: MouseEvent) => {
    if (!e.detail || Math.hypot(e.clientX - x, e.clientY - y) > 40) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const up = () => setTimeout(() => removeEventListener('click', drop, true), 400);
  addEventListener('click', drop, true);
  addEventListener('pointerup', up, { capture: true, once: true });
  addEventListener('pointercancel', up, { capture: true, once: true });
}

/** Answers when the finger comes down, like a real gamepad. */
function Key({ className, label, press, off, testId, children }: { className: string; label: string; press(): void; off?: boolean; testId: string; children: React.ReactNode }) {
  const [down, setDown] = useState(false);
  const act = useRef(press);
  act.current = press;
  return (
    <button
      type="button"
      className={className + (down ? ' is-pressed' : '')}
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
        oneTouch(e.clientX, e.clientY);
        setDown(true);
        navigator.vibrate?.(14);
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
