import { sfx } from '../../sound/sound';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { BoardProps } from '../registry';
import { canPlace, cellsAt, fullGroups, SHAPES, type BAction, type BView, type Piece } from '../../../games/blocks/logic';
import { useI18n } from '../../i18n';
import { scaleOf, SoloFrame, useSize, useTold } from '../solo/Solo';
import { usePoint } from '../../pad/point';
import { record } from '../solo/records';
import { countUp } from '../../ui/fly';

function Shape({ p, size, gap = 0 }: { p: { shape: number; wood: number }; size: number; gap?: number }) {
  const s = SHAPES[p.shape];
  return (
    <span className="bk-shape" style={{ width: s.w * size, height: s.h * size }}>
      {s.cells.map(([y, x]) => (
        <i key={y + '-' + x} className={'bk bk-' + p.wood} style={{ left: x * size + gap, top: y * size + gap, width: size - gap * 2, height: size - gap * 2 }} />
      ))}
    </span>
  );
}

export function BlocksCover() {
  const g = ['1100', '1022', '3324', '3344'];
  return (
    <div className="cover-blocks" aria-hidden>
      {g.flatMap((r, y) => [...r].map((c, x) => <span key={y + '-' + x} className="bk-cell">{c !== '0' && <i className={'bk bk-' + c} />}</span>))}
    </div>
  );
}

export function BlocksBoard({ snap, send }: BoardProps) {
  const { t, lang } = useI18n();
  const v = snap.view as BView;
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const boardRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLElement>(null);
  const prevScore = useRef(v.score);
  const press = useRef<{ slot: number; x: number; y: number; id: number; touch: boolean } | null>(null);
  const [drag, drawDrag] = useState<{ slot: number; x: number; y: number; lift: number } | null>(null);
  // the ref is what the handlers trust: a quick flick can end before the page has redrawn
  const flying = useRef<typeof drag>(null);
  const setDrag = (d: typeof drag) => {
    flying.current = d;
    drawDrag(d);
  };
  const [picked, setPicked] = useState<number | null>(null);
  // the gamepad: OK picks a piece, the joystick carries it over the board, OK puts it down
  const point = usePoint();
  const told = useTold('pick:');
  const pick = picked ?? (told ? Number(told) : null);
  const over = point?.items[point.at]?.k;
  const act = (action: BAction) => send({ t: 'action', action });
  const live = snap.status === 'playing';
  const fmt = (n: number) => n.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA');
  const best = Math.max(record('blocks', v.solo.key).bestScore ?? 0, v.score);

  useEffect(() => {
    countUp(scoreRef.current, prevScore.current, v.score, fmt);
    prevScore.current = v.score;
  }, [v.score, lang]);
  useEffect(() => setPicked(null), [v.moves, v.deal]);
  const before = useRef({ moves: v.moves, cleared: v.cleared });
  useEffect(() => {
    const b = before.current, n = v.cleared - b.cleared;
    before.current = { moves: v.moves, cleared: v.cleared };
    if (v.moves <= b.moves) return;
    sfx('wood');
    if (n > 0) sfx('clear' + Math.min(3, n), { wait: 110 });
  }, [v.moves]);
  useEffect(() => {
    if (v.hint) setPicked(v.hint.slot);
  }, [v.hint]);

  const n = v.size;
  const wide = w > h * 1.15;
  const frame = w < 500 ? 8 : 14;
  const size = Math.floor(Math.max(0, wide ? Math.min(h, w * 0.6, 780) : Math.min(w, h * 0.74)));
  const cell = Math.max(0, (size - frame * 2) / n);
  // pieces in hand are smaller than on the board, at the same scale unless they are very long
  const slotW = wide ? Math.min(w - size - 40, 230) : (Math.min(w, size * 1.15) - 16) / 3;
  const slotH = wide ? (h - 24) / 3 : h - size - 14;
  const small = Math.max(0, Math.min(cell * 0.72, slotW / 3.9, slotH / 3.9));
  const handSize = (p: Piece) => Math.min(small, (slotW - 12) / SHAPES[p.shape].w, (slotH - 12) / SHAPES[p.shape].h);

  /** Board cell under the held piece, if it fits there. */
  const target = (d: { slot: number; x: number; y: number; lift: number }): number | null => {
    const p = v.hand[d.slot];
    const r = boardRef.current?.getBoundingClientRect();
    if (!p || !r) return null;
    const s = SHAPES[p.shape];
    const c = r.width / n || cell; // smaller on the console's screen
    const col = Math.round((d.x - (s.w * c) / 2 - r.left) / c);
    const row = Math.round((d.y - d.lift - (s.h * c) / 2 - r.top) / c);
    let found: number | null = null;
    let near = 1.6;
    for (let y = row - 1; y <= row + 1; y++)
      for (let x = col - 1; x <= col + 1; x++) {
        if (y < 0 || x < 0 || x >= n || !canPlace(v.grid, n, p.shape, y * n + x)) continue;
        const off = Math.hypot((d.x - (s.w * c) / 2 - r.left) / c - x, (d.y - d.lift - (s.h * c) / 2 - r.top) / c - y);
        if (off < near && off < 0.95) {
          near = off;
          found = y * n + x;
        }
      }
    return found;
  };

  const down = (e: PointerEvent, slot: number) => {
    if (!live || e.button) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    press.current = { slot, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch' };
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (!flying.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
    // on a touch screen the piece floats above the finger so it stays visible
    const s = SHAPES[v.hand[p.slot]!.shape];
    setDrag({ slot: p.slot, x: e.clientX, y: e.clientY, lift: p.touch ? (s.h * cell) / 2 + 46 : 0 });
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    const drag = flying.current;
    press.current = null;
    if (!p || p.id !== e.pointerId) return;
    if (!drag) return setPicked(picked === p.slot ? null : p.slot);
    const at = target(drag);
    setDrag(null);
    if (at !== null) act({ t: 'place', slot: drag.slot, cell: at });
  };
  const inHand = pick !== null ? v.hand[pick] : null;
  const spots = inHand && live ? v.grid.map((_, i) => i).filter((i) => canPlace(v.grid, n, inHand.shape, i)) : [];
  const aim = over?.startsWith('bk-') && spots.includes(Number(over.slice(3))) ? Number(over.slice(3)) : null;
  const near = (i: number) => Math.hypot(Math.floor(i / n) - n / 2 + 1, (i % n) - n / 2 + 1);
  const begin = spots.length ? spots.reduce((a, b) => (near(b) < near(a) ? b : a)) : -1;

  /** Tap play: with a piece picked, tap a cell it should cover. */
  const tapCell = (i: number) => {
    const p = picked !== null ? v.hand[picked] : null;
    if (!p || !live) return;
    const s = SHAPES[p.shape];
    const at = s.cells
      .map(([y, x]) => [Math.floor(i / n) - y, (i % n) - x])
      .filter(([y, x]) => y >= 0 && x >= 0 && x < n && canPlace(v.grid, n, p.shape, y * n + x))
      .map(([y, x]) => y * n + x)
      .sort((a, b) => fullGroups(v.grid, n, cellsAt(n, p.shape, b)!).length - fullGroups(v.grid, n, cellsAt(n, p.shape, a)!).length)[0];
    if (at !== undefined) act({ t: 'place', slot: picked!, cell: at });
  };

  const held = drag && v.hand[drag.slot];
  const at = drag ? target(drag) : aim !== null ? aim : v.hint && picked === v.hint.slot ? v.hint.cell : null;
  const ghostPiece = held ?? (aim !== null ? inHand : null) ?? (v.hint ? v.hand[v.hint.slot] : null);
  const ghost = new Set(at !== null && ghostPiece ? cellsAt(n, ghostPiece.shape, at)! : []);
  const glow = new Set(ghost.size ? fullGroups(v.grid, n, [...ghost]).flat() : []);
  const last = v.last;
  const zoom = drag && boardRef.current ? scaleOf(boardRef.current) : 1;

  return (
    <SoloFrame
      snap={snap}
      send={send}
      tools={[]}
      tell={picked === null ? '' : 'pick:' + picked}
      message={!live ? null : last && last.streak > 1 ? <b className="bk-streak">{t('blocks.streak', { n: last.streak })}</b> : picked !== null && !drag ? t('blocks.tapCell') : v.moves === 0 ? t('blocks.start' + n) : null}
      facts={[[t('solo.score'), <span ref={scoreRef as any} key="s">{fmt(v.score)}</span>], [t('solo.best'), fmt(best)], [t('blocks.lines'), v.cleared, 'extra']]}
    >
      <div ref={ref} className={'solo-fit bks' + (wide ? ' is-wide' : '')}>
        {size > 0 && (
          <div className="bk-frame" style={{ width: size, height: size, padding: frame }}>
            <div ref={boardRef} className={'bk-board bk-n' + n} style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }} data-pad-free={v.moves} data-testid="bk-board">
              {v.grid.map((g, i) => {
                const alt = n === 9 ? (Math.floor(i / 27) + Math.floor((i % 9) / 3)) % 2 : 0;
                return (
                  <span key={i} className={'bk-cell' + (alt ? ' is-alt' : '')} onClick={(e) => (!e.detail && picked !== null && spots.includes(i) ? act({ t: 'place', slot: picked, cell: i }) : tapCell(i))} data-pad={spots.includes(i) || undefined} data-pad-start={i === begin || undefined} data-pad-first={(picked !== null && v.hint?.slot === picked && v.hint.cell === i) || undefined} data-testid={'bk-' + i}>
                    {g > 0 && <i className={`bk bk-${g}` + (glow.has(i) ? ' is-glow' : '') + (last?.cells.includes(i) ? ' is-new' : '')} />}
                    {!g && ghost.has(i) && <i className={`bk bk-${ghostPiece!.wood} is-ghost` + (glow.has(i) ? ' is-glow' : '')} />}
                    {last?.cleared.includes(i) && <i key={'c' + v.moves} className="bk-gone" style={{ animationDelay: `${((i % n) + Math.floor(i / n)) * 16}ms` }} />}
                  </span>
                );
              })}
              {last && last.gain > 0 && last.cleared.length > 0 && (
                <span key={'g' + v.moves} className="bk-gain" style={{ left: `${(((last.cells[0] % n) + 0.5) / n) * 100}%`, top: `${((Math.floor(last.cells[0] / n) + 0.5) / n) * 100}%` }}>
                  +{last.gain}
                </span>
              )}
            </div>
          </div>
        )}
        <div className="bk-hand">
          {v.hand.map((p: Piece | null, i) => (
            <button
              key={p ? p.id : 'e' + i}
              className={'bk-slot' + (pick === i ? ' is-picked' : '') + (p && !v.fits[i] ? ' is-stuck' : '') + (drag?.slot === i ? ' is-out' : '')}
              style={{ width: slotW, height: slotH }}
              disabled={!p}
              data-pad-first={(p && (v.hint ? v.hint.slot === i : v.fits[i])) || undefined}
              aria-label={p ? String(i + 1) : undefined}
              onClick={(e) => !e.detail && live && setPicked(picked === i ? null : i)}
              onPointerDown={(e) => down(e, i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => {
                press.current = null;
                setDrag(null);
              }}
              data-testid={'slot-' + i}
            >
              {p && <Shape p={p} size={handSize(p)} />}
            </button>
          ))}
        </div>
        {drag && held && (
          <div className="bk-held" style={{ left: drag.x / zoom - (SHAPES[held.shape].w * cell) / 2, top: (drag.y - drag.lift) / zoom - (SHAPES[held.shape].h * cell) / 2 }}>
            <Shape p={held} size={cell} gap={1} />
          </div>
        )}
      </div>
    </SoloFrame>
  );
}
