import { sfx } from '../../sound/sound';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { LView, Placement } from '../../../games/lettra/logic';
import { BONUS, SIZE, measure, points } from '../../../games/lettra/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { flyLabel } from '../../ui/fly';

type Pending = Placement & { from: number }; // from = rack index

function Tile({ l, lang, blank, small, cls = '', ...rest }: { l: string; lang: 'fr' | 'en'; blank?: boolean; small?: boolean; cls?: string } & React.HTMLAttributes<HTMLDivElement>) {
  const v = blank || l === '?' ? 0 : points(lang, l);
  return (
    <div className={'ltile' + (small ? ' ltile-sm' : '') + (blank ? ' is-blank' : '') + ' ' + cls} {...rest}>
      <span className="ltile-l">{l === '?' ? '' : l}</span>
      {v > 0 && <span className="ltile-v">{v}</span>}
    </div>
  );
}

export function LettraCover() {
  return (
    <div className="cover-lettra" aria-hidden>
      {['L', 'E', 'T', 'T', 'R', 'A'].map((l, i) => (
        <div key={i} className="cover-ltile" style={{ ['--i' as any]: i }}>
          <Tile l={l} lang="fr" />
        </div>
      ))}
    </div>
  );
}

export function LettraBoard({ snap, send, playerName, playerColor }: BoardProps) {
  const { t } = useI18n();
  const v = snap.view as LView;
  const lang = v.lang;
  const myTurn = !v.end && v.turn === snap.you;
  const [order, setOrder] = useState<number[]>([]); // display order of rack indexes
  const [pending, setPending] = useState<Pending[]>([]);
  const [sel, setSel] = useState<number | null>(null); // rack index
  const autoSel = useRef(false); // the selection moved on by itself after placing a tile
  const [swapMode, setSwapMode] = useState(false);
  const [swapSel, setSwapSel] = useState<number[]>([]);
  const [blankAt, setBlankAt] = useState<{ sq: number; from: number } | null>(null);
  const [zoom, setZoom] = useState(false);
  const [confirmPass, setConfirmPass] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const prevMoves = useRef(v.history.length);

  // a new snapshot: reset the rack order when the rack changed, clear my pending tiles
  const rackKey = v.rack.join('');
  useEffect(() => {
    setOrder(v.rack.map((_, i) => i));
    setPending([]);
    setSel(null);
    setSwapMode(false);
    setSwapSel([]);
  }, [rackKey, v.history.length]);

  // float the score of the newest move over its tiles
  useEffect(() => {
    if (v.history.length > prevMoves.current) {
      const m = v.history[v.history.length - 1]!;
      if (m.kind === 'play' && m.tiles?.length && boardRef.current) {
        if (m.by !== snap.you) m.tiles.forEach((_, i) => sfx('tile', { wait: i * 85 }));
        const el = boardRef.current.querySelector(`[data-sq="${m.tiles[m.tiles.length - 1]!.sq}"]`);
        const scoreEl = document.querySelector(`[data-score="${m.by}"]`);
        if (el && scoreEl) flyLabel(`+${m.score}`, el, scoreEl);
      }
    }
    prevMoves.current = v.history.length;
  }, [v.history.length]);

  // the live checks read the view from the board element
  useEffect(() => {
    if (boardRef.current) (boardRef.current as unknown as { view?: LView }).view = v;
  });

  const used = new Set(pending.map((p) => p.from));
  const placedAt = new Map(pending.map((p) => [p.sq, p]));
  const preview = useMemo(() => (pending.length ? measure(lang, v.board, pending) : null), [pending, v.board, lang]);
  const lastTiles = new Set([...v.history].reverse().find((m) => m.kind === 'play')?.tiles?.map((x) => x.sq) ?? []);

  const tapSquare = (sq: number) => {
    if (!myTurn || swapMode) return;
    const p = placedAt.get(sq);
    if (p) {
      sfx('pick');
      setPending(pending.filter((x) => x.sq !== sq));
      return;
    }
    if (v.board[sq] || sel === null) return;
    const l = v.rack[sel]!;
    if (l === '?') return setBlankAt({ sq, from: sel });
    sfx('tile');
    setPending([...pending, { sq, l, from: sel }]);
    // keep going with the next free tile selected, which makes typing words quick
    const nextFree = order.find((i) => i !== sel && !used.has(i));
    setSel(nextFree ?? null);
    autoSel.current = true;
  };

  const tapRack = (i: number) => {
    if (swapMode) {
      setSwapSel(swapSel.includes(i) ? swapSel.filter((x) => x !== i) : [...swapSel, i]);
      return;
    }
    if (used.has(i)) {
      setPending(pending.filter((p) => p.from !== i));
      return;
    }
    setSel(sel === i && !autoSel.current ? null : i);
    autoSel.current = false;
  };

  const play = () => {
    if (!pending.length) return;
    send({ t: 'action', action: { t: 'play', tiles: pending.map(({ sq, l, blank }) => ({ sq, l, blank })) } });
  };

  const shuffle = () => {
    sfx('deal');
    const o = [...order];
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [o[i], o[j]] = [o[j]!, o[i]!];
    }
    setOrder(o);
  };

  const byId = new Map(snap.players.map((p) => [p.id, p]));
  const turnBot = !!byId.get(v.turn)?.bot;
  const status = v.end
    ? ''
    : myTurn
      ? t('lettra.yourTurn')
      : turnBot
        ? t('lettra.thinking', { name: playerName(v.turn) })
        : t('lettra.theirTurn', { name: playerName(v.turn) });
  // for the gamepad: where the next letter is likely to go (after the last one, or the star, or beside a word)
  const next = (() => {
    const free = (q: number) => q >= 0 && q < SIZE * SIZE && !v.board[q] && !placedAt.has(q);
    const last = pending[pending.length - 1]?.sq;
    if (last !== undefined) {
      const down = pending.length > 1 && pending[0]!.sq % SIZE === last % SIZE;
      for (let q = last + (down ? SIZE : 1); q < SIZE * SIZE && (down || q % SIZE); q += down ? SIZE : 1) if (free(q)) return q;
    }
    const mid = (SIZE * SIZE - 1) / 2;
    if (free(mid)) return mid;
    for (let q = 0; q < SIZE * SIZE; q++) if (free(q) && ((q % SIZE && v.board[q - 1]) || v.board[q - SIZE] || v.board[q + SIZE])) return q;
    return -1;
  })();
  const previewScore = preview && 'score' in preview ? preview.score : null;

  return (
    <div className={'lettra' + (zoom ? ' is-zoom' : '')}>
      <div className="lettra-main">
        <div className="lettra-board-wrap">
          <div className="lettra-board" ref={boardRef} data-testid="lboard" data-pad-field>
            {Array.from({ length: SIZE * SIZE }, (_, sq) => {
              const cell = v.board[sq];
              const p = placedAt.get(sq);
              const b = BONUS[sq];
              return (
                <div
                  key={sq}
                  data-sq={sq}
                  className={'lsq' + (b ? ' b-' + b : '') + (myTurn && !cell && sel !== null && !p ? ' is-open' : '')}
                  onClick={() => tapSquare(sq)}
                  data-pad={(myTurn && !swapMode && (p || (!cell && sel !== null))) || undefined}
                  data-pad-start={(myTurn && !swapMode && sel !== null && sq === next) || undefined}
                >
                  {cell ? (
                    <Tile l={cell.l} blank={cell.blank} lang={lang} small cls={lastTiles.has(sq) ? 'is-last' : ''} />
                  ) : p ? (
                    <Tile l={p.l} blank={p.blank} lang={lang} small cls="is-pending" />
                  ) : b ? (
                    <span className="lsq-label">{b === 'start' ? '★' : (<><span className="lbl-long">{t('lettra.' + b)}</span><span className="lbl-short">{t('lettra.' + b + 'S')}</span></>)}</span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className={'lettra-bar' + (myTurn ? ' is-mine' : '')}>
          <div key={status} className={'turn-banner' + (myTurn ? ' is-mine' : '')} data-testid="lstatus">
            {status}
          </div>
          {snap.you && v.rack.length > 0 && (
            <div className="lrack" data-testid="rack">
              {order.map((i) =>
                v.rack[i] === undefined ? null : (
                  <Tile
                    key={i + v.rack[i]!}
                    l={v.rack[i]!}
                    lang={lang}
                    cls={(used.has(i) ? 'is-used' : '') + (sel === i ? ' is-sel' : '') + (swapSel.includes(i) ? ' is-swap' : '')}
                    onClick={() => tapRack(i)}
                    data-testid={'rack-' + i}
                    data-pad-back={sel === i || undefined}
                    role="button"
                  />
                ),
              )}
            </div>
          )}
          {myTurn && !swapMode && (
            <div className="lactions">
              <button className="btn btn-gold" disabled={!pending.length || previewScore === null} onClick={play} data-testid="lplay">
                {pending.length ? (previewScore !== null ? t('lettra.play', { pts: '+' + previewScore }) : t('lettra.play', { pts: '' })) : t('lettra.playNone')}
              </button>
              {pending.length > 0 && (
                <button className="btn btn-ghost btn-small" onClick={() => setPending([])}>
                  ↺ {t('lettra.recall')}
                </button>
              )}
              <button className="btn btn-ghost btn-small" onClick={shuffle}>
                ⇄ {t('lettra.shuffle')}
              </button>
              <button className="btn btn-ghost btn-small" disabled={v.bag < 7} onClick={() => (setPending([]), setSwapMode(true))} data-testid="lswap">
                {t('lettra.swap')}
              </button>
              {confirmPass ? (
                <button className="btn btn-small btn-danger" onClick={() => (setConfirmPass(false), send({ t: 'action', action: { t: 'pass' } }))} data-testid="lpass-yes">
                  {t('lettra.passSure')}
                </button>
              ) : (
                <button className="btn btn-ghost btn-small" onClick={() => setConfirmPass(true)} data-testid="lpass">
                  {t('lettra.pass')}
                </button>
              )}
            </div>
          )}
          {myTurn && swapMode && (
            <div className="lactions">
              <span className="muted small">{t('lettra.swapPick')}</span>
              <button
                className="btn btn-gold btn-small"
                disabled={!swapSel.length}
                onClick={() => send({ t: 'action', action: { t: 'swap', letters: swapSel.map((i) => v.rack[i]!) } })}
              >
                {t('lettra.swapDo', { n: swapSel.length })}
              </button>
              <button className="btn btn-ghost btn-small" onClick={() => (setSwapMode(false), setSwapSel([]))}>
                {t('lettra.cancel')}
              </button>
            </div>
          )}
        </div>
      </div>

      <aside className="lettra-side">
        <div className="lscores" data-testid="lscores">
          {v.players.map((p) => (
            <div key={p.id} className={'lscore' + (p.id === v.turn && !v.end ? ' is-active' : '')} data-score={p.id}>
              <Avatar name={playerName(p.id)} color={playerColor(p.id)} size={30} />
              <span className="lscore-name">{playerName(p.id)}</span>
              <b>{p.score}</b>
              {v.end && v.end.rackPenalty[p.id] ? <small className="muted">{t('lettra.rackLeft', { n: v.end.rackPenalty[p.id] })}</small> : null}
            </div>
          ))}
          <div className="lbag">
            <span className="lbag-ico">👜</span> {t('lettra.bag', { n: v.bag })}
            <button className="btn btn-ghost btn-small lzoom" onClick={() => setZoom(!zoom)}>
              🔍 {t('lettra.zoom')}
            </button>
          </div>
        </div>
        <div className="lwords">
          <h3 className="section-title">{t('lettra.words')}</h3>
          {v.history.length === 0 ? (
            <p className="muted small">{t('lettra.noWords')}</p>
          ) : (
            <ol>
              {[...v.history].reverse().slice(0, 30).map((m, i) => (
                <li key={v.history.length - i}>
                  <span className="lw-who">{playerName(m.by)}</span>
                  {m.kind === 'play' ? (
                    <>
                      <span className="lw-words">{m.words!.map((w) => w.word).join(', ')}</span>
                      <b>+{m.score}</b>
                      {m.tiles!.length === 7 && <em className="lw-bonus">{t('lettra.bonusAll')}</em>}
                    </>
                  ) : (
                    <span className="muted">{m.kind === 'pass' ? t('lettra.passed') : t('lettra.swapped', { n: m.swapped ?? 0 })}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>

      {blankAt && (
        <div className="modal-back" onClick={() => setBlankAt(null)}>
          <div className="modal lblank" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">{t('lettra.blankPick')}</h3>
            <div className="lblank-grid">
              {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => (
                <button
                  key={l}
                  className="lblank-btn"
                  data-testid={'blank-' + l}
                  onClick={() => {
                    setPending([...pending, { sq: blankAt.sq, l, blank: true, from: blankAt.from }]);
                    setBlankAt(null);
                    setSel(null);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

