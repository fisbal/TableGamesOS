import { sfx } from '../../sound/sound';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import { boxOf, colOf, PEERS, rowOf, type UAction, type UView } from '../../../games/sudoku/logic';
import { useI18n } from '../../i18n';
import { SoloFrame, useSize, useTold } from '../solo/Solo';
import { usePoint } from '../../pad/point';

export function SudokuCover() {
  const g = [5, 3, 0, 6, 0, 2, 0, 9, 8];
  return (
    <div className="cover-sudoku" aria-hidden>
      {g.map((n, i) => (
        <span key={i} className={i === 4 ? 'is-key' : n && i % 2 ? 'is-mine' : ''}>
          {i === 4 ? 7 : n || ''}
        </span>
      ))}
    </div>
  );
}

export function SudokuBoard({ snap, send }: BoardProps) {
  const { t } = useI18n();
  const v = snap.view as UView;
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const [sel, setSel] = useState(() => v.grid.findIndex((x) => !x));
  const [notes, setNotes] = useState(false);
  const act = (action: UAction) => send({ t: 'action', action });
  const live = snap.status === 'playing';
  useEffect(() => {
    if (v.hint) setSel(v.hint.cell);
  }, [v.hint]);

  // the gamepad: the square pointed at is the one played on; OK goes to the numbers, a number goes back to the square
  const point = usePoint();
  const at = point?.items[point.at]?.k;
  const told = useTold('sel:');
  const key = useRef(5);
  useEffect(() => {
    if (at?.startsWith('cell-')) setSel(Number(at.slice(5)));
    else if (told) setSel(Number(told));
  }, [at, told]);

  const wide = w > h * 1.15;
  const pad = 14; // the wooden frame
  const size = Math.floor(Math.max(0, wide ? Math.min(h, w * 0.62, 760) : Math.min(w, h - Math.min(150, w * 0.32))));
  const locked = sel >= 0 && v.given[sel] > 0;

  const play = (n: number) => {
    if (!live || sel < 0 || locked) return;
    key.current = n;
    if (notes && !v.grid[sel]) act({ t: 'note', cell: sel, value: n });
    else act({ t: 'set', cell: sel, value: n });
  };
  const erase = () => live && sel >= 0 && !locked && (v.grid[sel] || v.notes[sel]) && act({ t: 'clear', cell: sel });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-back')) return;
      if (/^[1-9]$/.test(e.key)) play(+e.key);
      else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') erase();
      else if (e.key.toLowerCase() === 'n') setNotes((x) => !x);
      else if (e.key.startsWith('Arrow')) {
        const [dy, dx] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]!;
        const c = Math.max(0, sel);
        setSel(((rowOf(c) + dy + 9) % 9) * 9 + ((colOf(c) + dx + 9) % 9));
      } else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const near = useMemo(() => new Set(sel >= 0 ? PEERS[sel] : []), [sel]);
  // finished rows, columns and squares light up for a moment
  const done = useMemo(() => {
    const out = new Set<number>();
    for (const of of [rowOf, colOf, boxOf])
      for (let k = 0; k < 9; k++) {
        const cs = v.grid.map((_, i) => i).filter((i) => of(i) === k);
        if (cs.every((i) => v.grid[i] && !v.wrong.includes(i))) cs.forEach((i) => out.add(i));
      }
    return out;
  }, [v.grid]);
  const before = useRef({ deal: v.deal, done: done.size, errors: v.errors, moves: v.moves });
  useEffect(() => {
    const b = before.current;
    before.current = { deal: v.deal, done: done.size, errors: v.errors, moves: v.moves };
    if (b.deal !== v.deal) return;
    if (v.errors > b.errors) sfx('no');
    else if (done.size > b.done) sfx('clear2');
    else sfx('pencil');
  }, [v.grid, v.notes]);
  const isKey = (n: number) => live && (v.left[n]! > 0 || notes);
  const begin = locked ? 0 : isKey(key.current) ? key.current : [1, 2, 3, 4, 5, 6, 7, 8, 9].find(isKey);
  const digit = sel >= 0 ? v.grid[sel] : 0;
  const why = v.hint && t('sudoku.why.' + v.hint.why, { n: v.hint.value });
  const message = !live ? null : why ? why : notes ? t('sudoku.notesOn') : v.moves === 0 ? t('sudoku.start') : null;

  return (
    <SoloFrame
      snap={snap}
      send={send}
      message={message}
      main="note"
      tell={'sel:' + sel}
      tools={[
        { id: 'erase', label: t('sudoku.erase'), onClick: erase, disabled: !live || locked || sel < 0 || !(v.grid[sel] || v.notes[sel]) },
        { id: 'note', label: t('sudoku.notes'), onClick: () => setNotes(!notes), on: notes, disabled: !live },
      ]}
      facts={[...(v.check ? ([[t('sudoku.errors'), v.errors]] as [string, number][]) : []), [t('sudoku.hints'), v.hints]]}
    >
      <div ref={ref} className={'solo-fit sud' + (wide ? ' is-wide' : '')}>
        {size > 0 && (
          <div className="sud-board" style={{ width: size, height: size, padding: size > 500 ? pad : 7, ['--c' as any]: (size - (size > 500 ? pad : 7) * 2) / 9 + 'px' }}>
            <div className="sud-grid" role="grid">
              {v.grid.map((n, i) => (
                <button
                  key={i}
                  className={
                    'sud-cell' +
                    (v.given[i] ? ' is-given' : '') +
                    (near.has(i) ? ' is-near' : '') +
                    (digit && n === digit ? ' is-same' : '') +
                    (i === sel ? ' is-sel' : '') +
                    (v.wrong.includes(i) ? ' is-wrong' : '') +
                    (v.hint?.cell === i ? ' is-hint' : '') +
                    (done.has(i) ? ' is-done' : '')
                  }
                  data-c={colOf(i) % 3 === 2 && colOf(i) < 8 ? 'r' : ''}
                  data-r={rowOf(i) % 3 === 2 && rowOf(i) < 8 ? 'b' : ''}
                  style={{ animationDelay: `${((rowOf(i) + colOf(i)) % 9) * 28}ms` }}
                  onClick={() => setSel(i)}
                  data-testid={'cell-' + i}
                  data-pad-back={(i === sel && !notes) || undefined}
                  data-pad-first={i === sel || undefined}
                  aria-label={`${rowOf(i) + 1}, ${colOf(i) + 1}: ${n || '—'}`}
                >
                  {n ? (
                    <span className="sud-n" key={n}>
                      {n}
                    </span>
                  ) : v.notes[i] ? (
                    <span className="sud-notes">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => (
                        <i key={k} className={k === digit ? 'is-same' : ''}>
                          {v.notes[i] & (1 << k) ? k : ''}
                        </i>
                      ))}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className={'sud-pad' + (notes ? ' is-notes' : '')} style={wide ? undefined : { width: size }} data-pad-field>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button key={n} className="sud-key" onClick={() => play(n)} disabled={!live || (v.left[n] <= 0 && !notes)} data-testid={'key-' + n} data-pad-start={n === begin || undefined}>
              <b>{n}</b>
              <small>{Math.max(0, v.left[n])}</small>
            </button>
          ))}
        </div>
      </div>
    </SoloFrame>
  );
}
