import { sfx } from '../../sound/sound';
import { useEffect, useRef, useState } from 'react';
import { useTv } from '../../tv/on';
import type { BoardProps } from '../registry';
import { kindOf, type MAction, type MView } from '../../../games/mahjong/logic';
import { useI18n } from '../../i18n';
import { calm, SoloFrame, useSize, useTold } from '../solo/Solo';
import { TileFace } from './Tile';

export function MahjongCover() {
  return (
    <div className="cover-mj" aria-hidden>
      {[34 * 4, 0, 31 * 4, 9 * 4, 35 * 4 + 1, 18 * 4 + 4 * 4, 33 * 4].map((f, i) => (
        <span key={i} className="mj cover-tile" style={{ ['--i' as any]: i }}>
          <TileFace face={f} />
        </span>
      ))}
    </div>
  );
}

/** The two tiles meet halfway, then vanish in a puff of gold. */
function meet(a: HTMLElement, b: HTMLElement) {
  if (calm()) return;
  const ra = a.getBoundingClientRect();
  const rb = b.getBoundingClientRect();
  const mx = (ra.left + rb.left) / 2;
  const my = (ra.top + rb.top) / 2;
  const left = ra.left <= rb.left;
  [
    [a, ra, left ? -1 : 1],
    [b, rb, left ? 1 : -1],
  ].forEach(([el, r, side]) => {
    const rect = r as DOMRect;
    const g = (el as HTMLElement).cloneNode(true) as HTMLElement;
    g.removeAttribute('data-testid');
    g.className = 'mj mj-ghost';
    Object.assign(g.style, { position: 'fixed', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', transform: '', zIndex: '80', pointerEvents: 'none' });
    g.style.setProperty('--tw', rect.width + 'px');
    g.style.setProperty('--d', rect.width * 0.12 + 'px');
    document.body.appendChild(g);
    const dx = mx - rect.left + ((side as number) * rect.width) / 2;
    const dy = my - rect.top;
    const anim = g.animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 1.06}px, ${dy - 10}px) scale(1.16)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${dx}px, ${dy}px) scale(1.1)`, opacity: 1, offset: 0.72 },
        { transform: `translate(${dx}px, ${dy}px) scale(.5)`, opacity: 0 },
      ],
      { duration: 460, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' },
    );
    const done = () => g.remove();
    anim.onfinish = done;
    setTimeout(done, 900);
  });
  const burst = document.createElement('div');
  burst.className = 'mj-burst';
  Object.assign(burst.style, { left: mx + ra.width / 2 + 'px', top: my + ra.height / 2 + 'px' });
  burst.innerHTML = Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg"></i>`).join('');
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 1100);
}

export function MahjongBoard({ snap, send }: BoardProps) {
  const { t } = useI18n();
  const v = snap.view as MView;
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const [sel, setSel] = useState<number | null>(null);
  const told = useTold('sel:');
  const lit = sel ?? (told ? Number(told) : null);
  const els = useRef(new Map<number, HTMLElement>());
  const act = (action: MAction) => send({ t: 'action', action });
  const live = snap.status === 'playing';
  const box = useRef({ deal: -1, x: 0, y: 0, cols: 1, rows: 1, z: 0 });

  // the board keeps its place and size while tiles go away
  if (box.current.deal !== v.deal || v.tiles.some((s) => s.x + 2 > box.current.cols + box.current.x || s.y + 2 > box.current.rows + box.current.y)) {
    const xs = v.tiles.map((s) => s.x);
    const ys = v.tiles.map((s) => s.y);
    if (xs.length) box.current = { deal: v.deal, x: Math.min(...xs), y: Math.min(...ys), cols: Math.max(...xs) + 2 - Math.min(...xs), rows: Math.max(...ys) + 2 - Math.min(...ys), z: Math.max(...v.tiles.map((s) => s.z)) };
  }
  useEffect(() => setSel(null), [v.deal, v.mixes]);

  const b = box.current;
  const cols = b.cols / 2;
  const rows = b.rows / 2;
  const D = 0.12; // thickness, in tile widths
  const tw = Math.max(0, Math.min((w - 6) / (cols + D * (b.z + 1)), (h - 6) / (rows * 1.32 + D * (b.z + 1)), 96));
  const th = tw * 1.32;
  const d = tw * D;
  const x0 = (w - cols * tw - d * (b.z + 1)) / 2 + d * b.z;
  const y0 = (h - rows * th - d * (b.z + 1)) / 2 + d * b.z;

  // on the TV nobody taps: the pair is heard when it goes
  const onTv = useTv(), was = useRef(v);
  useEffect(() => {
    if (onTv && v.deal === was.current.deal && v.left < was.current.left) sfx('match');
    was.current = v;
  }, [v.left, v.deal]);
  const tap = (id: number) => {
    const tile = v.tiles.find((x) => x.id === id);
    if (!tile || !live) return;
    if (!tile.free) {
      sfx('no', { vol: 0.6, mine: true });
      if (!calm()) els.current.get(id)?.animate([{ translate: '0' }, { translate: '-4px' }, { translate: '4px' }, { translate: '-2px' }, { translate: '0' }], 240);
      return;
    }
    const other = v.tiles.find((x) => x.id === sel);
    if (sel === id) return setSel(null);
    if (other?.free && kindOf(other.face!) === kindOf(tile.face!)) {
      sfx('match', { wait: 260 });
      meet(els.current.get(id)!, els.current.get(sel!)!);
      setSel(null);
      return act({ t: 'pair', a: sel!, b: id });
    }
    sfx('tile', { mine: true });
    setSel(id);
  };

  const message = !live ? null : v.stuck ? t(v.mixesLeft === 0 ? 'mahjong.stuckUndo' : 'mahjong.stuck') : v.moves === 0 ? t('mahjong.start') : t(v.pairs === 1 ? 'mahjong.pairs1' : 'mahjong.pairs', { n: v.pairs });
  const order = v.tiles.slice().sort((p, q) => p.id - q.id);
  return (
    <SoloFrame
      snap={snap}
      send={send}
      message={message}
      tell={sel === null ? '' : 'sel:' + sel}
      tools={[{ id: 'shuffle', label: t('mahjong.shuffle'), onClick: () => act({ t: 'shuffle' }), disabled: !live || v.mixesLeft === 0, glow: v.stuck && v.mixesLeft !== 0, badge: v.mixesLeft ?? undefined }]}
      facts={[[t('mahjong.left'), `${v.left}/${v.total}`], [t('mahjong.board'), t('mahjong.b.' + v.board), 'extra']]}
    >
      <div ref={ref} className="solo-fit mj-table" style={{ ['--tw' as any]: tw + 'px', ['--d' as any]: d + 'px' }} data-testid="mjtable" data-pad-free={v.moves + '.' + v.left + '.' + (v.hint?.includes(sel ?? -1) ? sel : '')}>
        {tw > 0 &&
          order.map((s) => (
            <button
              key={v.deal + ':' + s.id}
              ref={(el) => {
                if (el) els.current.set(s.id, el);
                else els.current.delete(s.id);
              }}
              className={'mj' + (s.free ? ' is-free' : '') + (lit === s.id ? ' is-sel' : '') + (v.hint?.includes(s.id) ? ' is-hint' : '')}
              style={{ left: x0 + ((s.x - b.x) / 2) * tw - s.z * d, top: y0 + ((s.y - b.y) / 2) * th - s.z * d, zIndex: s.z * 1000 + (s.x - b.x) + (s.y - b.y) * 12, animationDelay: v.moves ? '0ms' : `${(s.y + s.x) * 9 + s.z * 90}ms` }}
              onClick={() => tap(s.id)}
              tabIndex={s.free ? 0 : -1}
              data-testid={'tile-' + s.id}
              data-nopad={s.free && live ? undefined : true}
              data-pad-next={(v.hint?.includes(sel ?? -1) && v.hint.includes(s.id) && sel !== s.id) || undefined}
              data-pad-first={(v.hint ? v.hint.includes(s.id) && sel !== s.id : s.free) || undefined}
              data-face={s.face ?? ''}
            >
              {s.face !== null && <TileFace face={s.face} />}
            </button>
          ))}
      </div>
    </SoloFrame>
  );
}
