import { sfx } from '../../sound/sound';
import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CardBack, CardFace } from './PlayingCard';
import { calm } from './Solo';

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
  frozen,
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
  frozen?: boolean;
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
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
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
      sfx('no', { vol: 0.6 });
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
  const cancel = () => {
    press.current = null;
    setDrag(null);
  };

  return (
    <div ref={box} className="ctable" style={{ width: w, height: h, ['--w' as any]: cw + 'px' }} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} data-testid="ctable">
      {piles.map((p) => (
        <button key={p.id} className={'cpile' + (p.hot ? ' is-hot' : '')} style={{ transform: `translate(${p.x}px, ${p.y}px)` }} onClick={p.onTap} tabIndex={p.onTap ? 0 : -1} data-testid={'pile-' + p.id}>
          {p.label}
        </button>
      ))}
      {cw > 0 &&
        cards.map((c) => {
          const at = drag?.uids.indexOf(c.uid) ?? -1;
          const x = ready ? c.x + (at >= 0 ? drag!.dx : 0) : origin.x;
          const y = ready ? c.y + (at >= 0 ? drag!.dy : 0) : origin.y;
          const z = at >= 0 ? 900 + at : c.z;
          return (
            <div
              key={c.uid}
              ref={(el) => {
                if (el) els.current.set(c.uid, el);
                else els.current.delete(c.uid);
              }}
              className={'pc' + (at >= 0 ? ' is-drag' : '') + (c.flat ? ' is-flat' : '') + (hot.includes(c.uid) ? ' is-hot' : '')}
              style={{ transform: `translate(${x}px, ${y}px)`, zIndex: z }}
              data-z={z}
              data-uid={c.uid}
              data-v={c.v ?? ''}
              data-testid={'card-' + c.uid}
              onPointerDown={(e) => down(e, c.uid)}
            >
              <Card v={c.v} back={c.v === null} />
            </div>
          );
        })}
    </div>
  );
}
