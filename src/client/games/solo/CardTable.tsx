import { sfx } from '../../sound/sound';
import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CardBack, CardFace } from './PlayingCard';
import { calm, scaleOf, useTold } from './Solo';

export interface CardPos {
  uid: number;
  v: number | null;
  x: number;
  y: number;
  z: number;
  flat?: boolean; // deep in a pile: no shadow
}
export interface Pile {
  id: string;
  x: number;
  y: number;
  h: number; // reaches down to the last card of a column
  label?: ReactNode;
  hot?: boolean;
  onTap?(): void;
}

const Card = memo(function Card({ v, back }: { v: number | null; back: boolean }) {
  return (
    <span className={'pc-in' + (back ? ' is-back' : '')}>
      {v !== null && <CardFace v={v} />}
      <CardBack />
    </span>
  );
});

/**
 * Every card lives in one layer at an absolute place, so any change of place
 * (deal, move, undo, somebody's drag let go) glides there by itself.
 */
export function CardTable({
  deal,
  cards,
  piles,
  cw,
  w,
  h,
  origin,
  hot,
  onTap,
  group,
  canDrop,
  onDrop,
  onHold,
  frozen,
  stock,
}: {
  deal: number;
  cards: CardPos[];
  piles: Pile[];
  cw: number;
  w: number;
  h: number;
  origin: { x: number; y: number }; // where the cards are dealt from
  hot: number[]; // hinted cards
  onTap(uid: number): boolean;
  group(uid: number): number[] | null;
  canDrop(uid: number, pile: string): boolean;
  onDrop(uid: number, pile: string): void;
  /** the card picked up with the gamepad, for the TV */
  onHold?(uid: number | null): void;
  frozen?: boolean;
  /** gamepad: what the green button does with the pile of cards still to come */
  stock?: string;
}) {
  const ch = cw * 1.4;
  const box = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<number, HTMLElement>());
  const prev = useRef(new Map<number, string>());
  const sink = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const press = useRef<{ uid: number; x: number; y: number; id: number } | null>(null);
  const [drag, drawDrag] = useState<{ uids: number[]; dx: number; dy: number } | null>(null);
  // the ref is what the handlers trust: a quick flick can end before the page has redrawn
  const held = useRef<typeof drag>(null);
  const setDrag = (d: typeof drag) => {
    held.current = d;
    drawDrag(d);
  };
  const [dealt, setDealt] = useState(-1);
  const ready = dealt === deal || calm();

  useEffect(() => {
    if (!cw || dealt === deal) return;
    sfx('deal');
    const id = setTimeout(() => setDealt(deal), 60);
    return () => clearTimeout(id);
  }, [deal, cw, dealt]);

  // a card on the move passes over the others
  const lastDeal = useRef(-1);
  useLayoutEffect(() => {
    let went = false;
    for (const c of cards) {
      const key = `${c.x.toFixed(1)},${c.y.toFixed(1)}`;
      const el = els.current.get(c.uid);
      if (el && prev.current.get(c.uid) !== key && !drag) {
        went = true;
        el.style.zIndex = String(500 + c.z);
        // one timer a card: an older one would sink this card early, under a neighbour still gliding
        clearTimeout(sink.current.get(c.uid));
        sink.current.set(c.uid, setTimeout(() => (el.style.zIndex = el.dataset.z ?? ''), 320));
      }
      prev.current.set(c.uid, key);
    }
    if (went && lastDeal.current === deal) sfx('card', { wait: 90 });
    if (dealt === deal) lastDeal.current = deal;
  });

  const down = (e: PointerEvent, uid: number) => {
    if (e.button || frozen) return;
    press.current = { uid, x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const drag = held.current;
    const k = scaleOf(box.current!);
    const dx = (e.clientX - p.x) / k;
    const dy = (e.clientY - p.y) / k;
    if (!drag) {
      if (Math.hypot(dx, dy) < 8) return;
      const uids = group(p.uid);
      if (!uids) return;
      box.current!.setPointerCapture(e.pointerId);
      setDrag({ uids, dx, dy });
    } else setDrag({ ...drag, dx, dy });
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    const drag = held.current;
    press.current = null;
    if (!p || p.id !== e.pointerId) return;
    if (!drag) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 12 || onTap(p.uid)) return;
      sfx('no', { vol: 0.6, mine: true });
      if (!calm())
        els.current.get(p.uid)?.firstElementChild?.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '-3px' }, { translate: '0' }], 260);
      return;
    }
    const c = cards.find((x) => x.uid === drag.uids[0])!;
    const x = c.x + drag.dx;
    const y = c.y + drag.dy;
    let best: string | null = null;
    let most = cw * ch * 0.08;
    for (const q of piles) {
      const ox = Math.min(x + cw, q.x + cw) - Math.max(x, q.x);
      const oy = Math.min(y + ch, q.y + q.h) - Math.max(y, q.y);
      if (ox > 0 && oy > 0 && ox * oy > most && canDrop(p.uid, q.id)) {
        most = ox * oy;
        best = q.id;
      }
    }
    setDrag(null);
    if (best) onDrop(p.uid, best);
  };
  /* ---------- with the gamepad: OK picks a card up, OK on another place puts it down ---------- */
  const [hold, setHold] = useState<number | null>(null);
  const told = useTold('hold:');
  const up1 = hold ?? (told ? Number(told) : null);
  const lifted = up1 === null ? null : group(up1);
  useEffect(() => setHold(null), [deal, frozen]);
  const topOf = (q: Pile) => cards.filter((c) => Math.abs(c.x - q.x) < 1 && c.y > q.y - 1 && c.y < q.y + q.h).sort((a, b) => b.z - a.z)[0]?.uid;
  /** where this card may go; one empty column is as good as another */
  const goals = (uid: number) => {
    const all = piles.filter((q) => canDrop(uid, q.id)).map((q) => ({ id: q.id, top: topOf(q) }));
    const free = all.find((q) => q.top === undefined && q.id[0] === 't');
    return all.filter((q) => q.top !== undefined || q.id[0] !== 't' || q === free);
  };
  useEffect(() => onHold?.(hold), [hold]);
  const open = hold === null ? [] : goals(hold);
  const stockTop = piles.find((q) => q.id === 'stock');
  const next = stockTop && topOf(stockTop);
  const play = (uid: number | undefined, pile?: string) => {
    if (hold !== null) {
      const to = open.find((q) => (uid === undefined ? q.id === pile : q.top === uid));
      setHold(null);
      if (to) onDrop(hold, to.id);
      return;
    }
    if (uid === undefined) return;
    const to = uid === next ? [] : goals(uid);
    if (to.length > 1) return sfx('card', { mine: true }), setHold(uid);
    if (to.length) return onDrop(uid, to[0]!.id);
    if (!onTap(uid)) sfx('no', { vol: 0.6, mine: true });
  };
  const canPad = (uid: number) => !frozen && (hold === null ? uid === next || !!group(uid) : uid === hold || open.some((q) => q.top === uid));
  const start = frozen || hold !== null ? undefined : hot.find((u) => group(u)) ?? cards.filter((c) => c.v !== null && c.z >= 30 && c.z < 60 && group(c.uid) && goals(c.uid).length)[0]?.uid ?? cards.filter((c) => c.v !== null && c.z >= 60 && group(c.uid) && goals(c.uid).length).sort((a, b) => b.x - a.x || b.y - a.y).at(-1)?.uid ?? next; // no move on the table: the card to draw, never a button
  /** how much of a card is seen under the ones that lie on it */
  const seen = (c: CardPos) => Math.min(1, ...cards.filter((q) => q.z > c.z && Math.abs(q.x - c.x) < 1 && q.y > c.y).map((q) => (q.y - c.y) / ch));
  const place = [hold ?? '', ...cards.map((c) => Math.round(c.x) * 7 + Math.round(c.y))].join().split('').reduce((a, x) => (a * 31 + x.charCodeAt(0)) | 0, 7);

  const cancel = () => {
    press.current = null;
    setDrag(null);
  };

  return (
    <div ref={box} className="ctable" style={{ width: w, height: h, ['--w' as any]: cw + 'px' }} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} data-testid="ctable" data-pad-free={place}>
      {piles.map((p) => (
        <button key={p.id} className={'cpile' + (p.hot ? ' is-hot' : '')} style={{ transform: `translate(${p.x}px, ${p.y}px)` }} onClick={(e) => (hold !== null && !e.detail ? play(undefined, p.id) : p.onTap?.())} data-nopad={(topOf(p) === undefined && (hold === null ? p.onTap && !frozen : open.some((q) => q.id === p.id)) ? undefined : true)} data-pad-main={(p.id === 'stock' && stock && next === undefined && hold === null) || undefined} data-pad-name={p.id === 'stock' ? stock : undefined} tabIndex={p.onTap ? 0 : -1} data-testid={'pile-' + p.id}>
          {p.label}
        </button>
      ))}
      {cw > 0 &&
        cards.map((c) => {
          const at = drag?.uids.indexOf(c.uid) ?? -1;
          const x = ready ? c.x + (at >= 0 ? drag!.dx : 0) : origin.x;
          const y = ready ? c.y + (at >= 0 ? drag!.dy : lifted?.includes(c.uid) ? -cw * 0.16 : 0) : origin.y;
          const z = at >= 0 ? 900 + at : c.z;
          return (
            <div
              key={c.uid}
              ref={(el) => {
                if (el) els.current.set(c.uid, el);
                else els.current.delete(c.uid);
              }}
              className={'pc' + (at >= 0 ? ' is-drag' : '') + (c.flat ? ' is-flat' : '') + (hot.includes(c.uid) ? ' is-hot' : '') + (lifted?.includes(c.uid) ? ' is-held' : '')}
              style={{ transform: `translate(${x}px, ${y}px)`, zIndex: z }}
              data-z={z}
              data-uid={c.uid}
              data-v={c.v ?? ''}
              data-testid={'card-' + c.uid}
              onPointerDown={(e) => down(e, c.uid)}
              data-pad={canPad(c.uid) || undefined}
              data-pad-first={c.uid === start || undefined}
              data-pad-main={(!!stock && !frozen && hold === null && c.uid === next) || undefined}
              data-pad-name={c.uid === next ? stock : undefined}
              data-pad-h={canPad(c.uid) ? seen(c).toFixed(2) : undefined}
              onClick={(e) => !e.detail && play(c.uid)}
            >
              <Card v={c.v} back={c.v === null} />
            </div>
          );
        })}
    </div>
  );
}
