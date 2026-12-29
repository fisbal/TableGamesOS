import { useEffect, useState } from 'react';
import type { BoardProps } from '../registry';
import { canMove, locate, stockDone, tapMove, type KAction, type KView } from '../../../games/klondike/logic';
import { useI18n } from '../../i18n';
import { CardTable, type CardPos, type Pile } from '../solo/CardTable';
import { SoloFrame, useSize, type Tool } from '../solo/Solo';
import { CardBack, CardFace, Suit } from '../solo/PlayingCard';

export function KlondikeCover() {
  return (
    <div className="cover-cards" aria-hidden>
      {[25, 11, 36, 49, 0].map((v, i) => (
        <span key={v} className="pc cover-pc" style={{ ['--i' as any]: i - 2 }}>
          <span className="pc-in">
            <CardFace v={v} />
          </span>
        </span>
      ))}
    </div>
  );
}
export { CardBack };

export function KlondikeBoard({ snap, send }: BoardProps) {
  const { t } = useI18n();
  const v = snap.view as KView;
  const c = v.core;
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const act = (action: KAction) => send({ t: 'action', action });
  const live = snap.status === 'playing';
  const [hold, setHold] = useState<number | null>(null);

  // once every card is face up, the rest can play itself
  useEffect(() => {
    if (!v.auto || !live) return;
    const id = setTimeout(() => act({ t: 'auto' }), 110);
    return () => clearTimeout(id);
  }, [v.auto, v.moves, live]);

  const cw = Math.floor(Math.max(0, Math.min((w - 6 * 5) / 7, h / 5.3, 122)));
  const ch = cw * 1.4;
  const gap = Math.min(cw * 0.24, (w - cw * 7) / 6);
  const x0 = (w - cw * 7 - gap * 6) / 2;
  const X = (i: number) => x0 + i * (cw + gap);
  const y0 = 4;
  const y1 = y0 + ch + Math.max(12, cw * 0.22);

  const cards: CardPos[] = [];
  c.stock.forEach((uid, i) => cards.push({ uid, v: null, x: X(6), y: y0, z: i, flat: i < c.stock.length - 1 }));
  const fan = v.draw === 3 ? 3 : 1;
  c.waste.forEach((uid, i) => {
    const back = Math.min(fan - 1, c.waste.length - 1, c.waste.length - 1 - i);
    cards.push({ uid, v: v.faces[uid], x: X(5) - back * cw * 0.4, y: y0, z: 30 + i, flat: c.waste.length - 1 - i > fan });
  });
  c.found.forEach((p, s) => p.forEach((uid, i) => cards.push({ uid, v: v.faces[uid], x: X(s), y: y0, z: i, flat: i < p.length - 1 })));
  const piles: Pile[] = c.found.map((_, s) => ({ id: 'f' + s, x: X(s), y: y0, h: ch, label: <Suit s={s} />, hot: v.hint?.t === 'move' && v.hint.to === 'f' + s }));
  piles.push({ id: 'stock', x: X(6), y: y0, h: ch, label: c.waste.length ? <span className="redeal">{c.again === 0 ? '✕' : '↻'}{!!c.again && <small>{c.again}</small>}</span> : null, onTap: () => live && !stockDone(c) && act({ t: 'draw' }), hot: v.hint?.t === 'draw' });
  c.tab.forEach((col, i) => {
    const dn = c.down[i];
    const upN = Math.max(0, col.length - dn - 1);
    let a = cw * 0.17;
    let b = cw * 0.46;
    const need = dn * a + upN * b + ch;
    const room = h - y1 - 4;
    if (need > room) {
      const k = Math.max(0.3, (room - ch) / (need - ch));
      a *= k;
      b *= k;
    }
    let y = y1;
    col.forEach((uid, j) => {
      cards.push({ uid, v: v.faces[uid], x: X(i), y, z: 60 + j });
      if (j < col.length - 1) y += j < dn ? a : b;
    });
    piles.push({ id: 't' + i, x: X(i), y: y1, h: y - y1 + ch, hot: v.hint?.t === 'move' && v.hint.to === 't' + i && !col.length });
  });
  cards.sort((p, q) => p.uid - q.uid); // stable order: React never moves the elements

  const hot: number[] = [];
  if (v.hint?.t === 'move') {
    const l = locate(c, v.hint.uid);
    if (l?.from[0] === 't') hot.push(...c.tab[+l.from[1]].slice(-l.n));
    else hot.push(v.hint.uid);
    if (v.hint.to[0] === 't') hot.push(...c.tab[+v.hint.to[1]].slice(-1));
  } else if (v.hint?.t === 'draw') hot.push(...c.stock.slice(-1));

  const tools: Tool[] = v.canAuto && !v.auto && live ? [{ id: 'finish', label: t('klondike.finish'), onClick: () => act({ t: 'auto' }), glow: true }] : [];
  const message = !live ? null : v.hint?.t === 'undo' ? t('klondike.hintUndo') : v.hint?.t === 'draw' ? t('klondike.hintDraw') : v.canAuto && !v.auto ? t('klondike.canFinish') : v.stuck ? t('klondike.stuck') : c.again !== undefined && !c.stock.length ? t(c.again ? 'klondike.again' : 'klondike.lastTrip', { n: c.again }) : v.moves === 0 ? t(v.sure ? 'klondike.sure' : 'klondike.start') : null;

  return (
    <SoloFrame snap={snap} send={send} main="" tell={hold === null ? '' : 'hold:' + hold} tools={tools} message={message} facts={[[t('solo.moves'), v.moves]]}>
      <div ref={ref} className="solo-fit">
        <CardTable
          deal={v.deal}
          cards={cards}
          piles={piles}
          cw={cw}
          w={w}
          h={h}
          origin={{ x: X(6), y: y0 }}
          hot={hot}
          onHold={setHold}
          stock={t('klondike.draw')}
          frozen={!live || v.auto}
          onTap={(uid) => {
            if (c.stock.includes(uid)) {
              act({ t: 'draw' });
              return true;
            }
            const m = tapMove(c, v.faces, uid);
            if (m) act({ t: 'move', ...m });
            return !!m;
          }}
          group={(uid) => {
            const l = locate(c, uid);
            return !l ? null : l.from[0] === 't' ? c.tab[+l.from[1]].slice(-l.n) : [uid];
          }}
          canDrop={(uid, to) => {
            const l = locate(c, uid);
            return !!l && canMove(c, v.faces, { ...l, to });
          }}
          onDrop={(uid, to) => act({ t: 'move', ...locate(c, uid)!, to })}
        />
      </div>
    </SoloFrame>
  );
}
