import { useState } from 'react';
import type { BoardProps } from '../registry';
import { canMove, locate, runLength, tapMove, type SAction, type SView } from '../../../games/spider/logic';
import { useI18n } from '../../i18n';
import { CardTable, type CardPos, type Pile } from '../solo/CardTable';
import { SoloFrame, useSize } from '../solo/Solo';
import { CardFace } from '../solo/PlayingCard';

export function SpiderCover() {
  return (
    <div className="cover-spider" aria-hidden>
      <svg viewBox="0 0 320 170" className="cover-web">
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i * Math.PI) / 6;
          return <line key={i} x1="160" y1="85" x2={160 + Math.cos(a) * 220} y2={85 + Math.sin(a) * 220} />;
        })}
        {[30, 58, 88, 120, 156].map((r) => (
          <path key={r} d={Array.from({ length: 13 }, (_, i) => {
            const a = (i * Math.PI) / 6;
            const p = `${(160 + Math.cos(a) * r).toFixed(1)} ${(85 + Math.sin(a) * r).toFixed(1)}`;
            const m = a - Math.PI / 12;
            return i ? `Q${(160 + Math.cos(m) * r * 0.86).toFixed(1)} ${(85 + Math.sin(m) * r * 0.86).toFixed(1)} ${p}` : `M${p}`;
          }).join('')} />
        ))}
      </svg>
      <div className="cover-run">
        {[12, 11, 10, 9].map((v, i) => (
          <span key={v} className="pc cover-step" style={{ ['--i' as any]: i }}>
            <span className="pc-in">
              <CardFace v={v} />
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function SpiderBoard({ snap, send }: BoardProps) {
  const { t, lang } = useI18n();
  const v = snap.view as SView;
  const c = v.core;
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const act = (action: SAction) => send({ t: 'action', action });
  const live = snap.status === 'playing';
  const [hold, setHold] = useState<number | null>(null);

  const tight = w < 700;
  const cw = Math.floor(Math.max(0, Math.min((w - 9 * 3) / 10, h / 5.2, 112)));
  const ch = cw * 1.4;
  const gap = Math.min(cw * 0.2, (w - cw * 10) / 9);
  const x0 = (w - cw * 10 - gap * 9) / 2;
  const X = (i: number) => x0 + i * (cw + gap);
  const y0 = 4;
  const y1 = y0 + ch + Math.max(12, cw * 0.2);

  const cards: CardPos[] = [];
  const deals = c.stock.length / 10;
  c.stock.forEach((uid, i) => {
    const pack = Math.floor(i / 10);
    cards.push({ uid, v: null, x: X(9) - pack * cw * 0.24, y: y0, z: 20 - pack * 2 + (i % 10 ? 0 : 1), flat: i % 10 > 0 });
  });
  c.done.forEach((run, k) => run.forEach((uid, i) => cards.push({ uid, v: v.faces[uid], x: X(0) + k * cw * 0.5, y: y0, z: k * 14 + (12 - i), flat: i > 0 })));
  const piles: Pile[] = [
    { id: 'done', x: X(0), y: y0, h: ch, label: <span className="redeal">{c.done.length}/8</span> },
    { id: 'stock', x: X(9), y: y0, h: ch, hot: v.hint?.t === 'deal' },
  ];
  c.tab.forEach((col, i) => {
    const dn = c.down[i];
    const upN = Math.max(0, col.length - dn - 1);
    let a = cw * (tight ? 0.22 : 0.15);
    let b = cw * (tight ? 0.62 : 0.44);
    const need = dn * a + upN * b + ch;
    const room = h - y1 - 4;
    if (need > room) {
      const k = Math.max(0.25, (room - ch) / (need - ch));
      a *= k;
      b *= k;
    }
    let y = y1;
    col.forEach((uid, j) => {
      cards.push({ uid, v: v.faces[uid], x: X(i), y, z: 60 + j });
      if (j < col.length - 1) y += j < dn ? a : b;
    });
    piles.push({ id: 't' + i, x: X(i), y: y1, h: y - y1 + ch, hot: v.hint?.t === 'move' && v.hint.to === i && !col.length });
  });
  cards.sort((p, q) => p.uid - q.uid);

  const hot: number[] = [];
  if (v.hint?.t === 'move') {
    const l = locate(c, v.hint.uid);
    if (l) hot.push(...c.tab[l.from].slice(-l.n), ...c.tab[v.hint.to].slice(-1));
  } else if (v.hint?.t === 'deal') hot.push(...c.stock.filter((_, i) => i % 10 === 0).slice(-1));
  const movable = (uid: number) => {
    const l = locate(c, uid);
    return l && l.n <= runLength(c, v.faces, l.from) ? l : null;
  };
  const deal = () => act({ t: 'deal' });

  const message = !live ? null : v.hint?.t === 'undo' ? t('klondike.hintUndo') : v.hint?.t === 'deal' ? t('spider.hintDeal') : v.stuck ? t('klondike.stuck') : v.moves === 0 ? t('spider.start') : null;
  return (
    <SoloFrame
      snap={snap}
      send={send}
      main="deal"
      tell={hold === null ? '' : 'hold:' + hold}
      message={message}
      tools={[{ id: 'deal', label: t('spider.deal'), onClick: deal, disabled: !live || !deals, badge: deals }]}
      facts={[[t('solo.moves'), v.moves], [t('solo.score'), c.score.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA')], [t('spider.runs'), `${c.done.length}/8`, 'extra']]}
    >
      <div ref={ref} className="solo-fit">
        <CardTable
          deal={v.deal}
          cards={cards}
          piles={piles}
          cw={cw}
          w={w}
          h={h}
          origin={{ x: X(9), y: y0 }}
          hot={hot}
          onHold={setHold}
          frozen={!live}
          onTap={(uid) => {
            if (c.stock.includes(uid)) {
              deal();
              return true;
            }
            const m = tapMove(c, v.faces, uid);
            if (m) act({ t: 'move', ...m });
            return !!m;
          }}
          group={(uid) => {
            const l = movable(uid);
            return l && c.tab[l.from].slice(-l.n);
          }}
          canDrop={(uid, to) => {
            const l = movable(uid);
            return !!l && to[0] === 't' && canMove(c, v.faces, l.from, l.n, +to.slice(1));
          }}
          onDrop={(uid, to) => act({ t: 'move', ...locate(c, uid)!, to: +to.slice(1) })}
        />
      </div>
    </SoloFrame>
  );
}
