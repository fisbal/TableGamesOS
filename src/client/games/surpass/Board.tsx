import { sfx } from '../../sound/sound';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { BoardProps } from '../registry';
import type { SView, Shape, Vow, SAction } from '../../../games/surpass/logic';
import { COMET_BASE, colourOf, deckFor, isComet, legalPlays, shapeFor, suggestPlay, targetFor, valueOf } from '../../../games/surpass/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { flyLabel, flyTo } from '../../ui/fly';
import { MiniCard, TvTable, useTv, useTvClose } from '../../tv/table';

/* ------------------------------------------------------------- card art */

const SUITS = ['sun', 'moon', 'sea', 'forest', 'ember'] as const;

/** Our own suit marks, drawn as simple shapes. */
export function SuitIcon({ c, size = 16 }: { c: number; size?: number }) {
  const s = { width: size, height: size, display: 'block' } as const;
  if (c < 0)
    return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden>
        <path d="M3 21 L13 11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity=".45" />
        <path d="M6 22 L14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity=".3" />
        <path d="M2 17 L11 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity=".3" />
        <path d="M16 2 l1.8 4.6 4.9.4-3.8 3.1 1.2 4.8L16 12.3 11.9 14.9l1.2-4.8L9.3 7l4.9-.4z" fill="currentColor" />
      </svg>
    );
  switch (SUITS[c]) {
    case 'sun':
      return (
        <svg viewBox="0 0 24 24" style={s} aria-hidden>
          <circle cx="12" cy="12" r="5" fill="currentColor" />
          {Array.from({ length: 8 }, (_, i) => (
            <rect key={i} x="11" y="1.5" width="2" height="4" rx="1" fill="currentColor" transform={`rotate(${i * 45} 12 12)`} />
          ))}
        </svg>
      );
    case 'moon':
      return (
        <svg viewBox="0 0 24 24" style={s} aria-hidden>
          <path d="M15.5 3a9 9 0 1 0 5.5 14.6A7.5 7.5 0 0 1 15.5 3z" fill="currentColor" />
        </svg>
      );
    case 'sea':
      return (
        <svg viewBox="0 0 24 24" style={s} aria-hidden>
          {[7, 12.5, 18].map((y) => (
            <path key={y} d={`M2 ${y} q2.5 -3.2 5 0 t5 0 t5 0 t5 0`} fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
          ))}
        </svg>
      );
    case 'forest':
      return (
        <svg viewBox="0 0 24 24" style={s} aria-hidden>
          <path d="M12 2 C19 6 20 14 12 21 C4 14 5 6 12 2z" fill="currentColor" />
          <path d="M12 6 V22" stroke="rgba(255,255,255,.55)" strokeWidth="1.4" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" style={s} aria-hidden>
          <path d="M12 2c1 4 6 6.5 6 12a6 6 0 0 1-12 0c0-3 1.6-4.8 3-6 0 2 1 3.4 2.2 3.8C10.5 9 11 5 12 2z" fill="currentColor" />
        </svg>
      );
  }
}

export function SCard({
  card,
  size = 'md',
  state,
  onClick,
  testId,
}: {
  card: number | 'back';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  state?: string;
  onClick?: () => void;
  testId?: string;
}) {
  const { t } = useI18n();
  const cls = ['scard', `scard-${size}`, state ?? '', onClick ? 'is-clickable' : ''];
  if (card === 'back')
    return (
      <div className={[...cls, 'scard-back'].join(' ')} data-testid={testId}>
        <span className="scard-back-mark">
          <SuitIcon c={-1} size={18} />
        </span>
      </div>
    );
  const Tag = (onClick ? 'button' : 'div') as 'button';
  const btn = onClick ? { type: 'button' as const, onClick } : {};
  if (isComet(card))
    return (
      <Tag className={[...cls, 'scard-comet'].join(' ')} {...btn} data-testid={testId} data-card={card} aria-label={t('surpass.comet')}>
        <span className="scard-v tl">✦</span>
        <span className="scard-mid">
          <SuitIcon c={-1} size={64} />
        </span>
        {size !== 'xs' && <span className="scard-wild">{t('surpass.wild')}</span>}
      </Tag>
    );
  const c = colourOf(card);
  const v = valueOf(card);
  return (
    <Tag
      className={[...cls, 'scard-face', 'suit-' + SUITS[c]].join(' ')}
      {...btn}
      data-testid={testId}
      data-card={card}
      aria-label={`${v} ${t('surpass.c.' + c)}`}
    >
      <span className="scard-v tl">
        {v}
        <SuitIcon c={c} size={12} />
      </span>
      <span className="scard-mid">
        <span className="scard-big">{v}</span>
        <span className="scard-suit">
          <SuitIcon c={c} size={40} />
        </span>
      </span>
      {size === 'xs' && (
        <span className="scard-xs-suit">
          <SuitIcon c={c} size={10} />
        </span>
      )}
      <span className="scard-v br">
        {v}
        <SuitIcon c={c} size={12} />
      </span>
    </Tag>
  );
}

export function SurpassCover() {
  const cards = [COMET_BASE, 6, 19, 32, 45];
  return (
    <div className="cover-surpass" aria-hidden>
      {cards.map((c, i) => (
        <div key={i} className="cover-scard" style={{ ['--i' as any]: i }}>
          <SCard card={c} size="sm" />
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- helpers */

/** Space between the cards of a row so that the whole row always fits its box, however long the row and narrow the phone. */
function useFan(box: RefObject<HTMLDivElement | null>, row: string, count: number, most: number | 'overlap') {
  const [fan, setFan] = useState({ gap: 0, tight: false });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const line = el.querySelector<HTMLElement>(row);
      const card = line?.querySelector<HTMLElement>('.scard');
      if (!line || !card) return;
      const w = card.offsetWidth;
      const css = getComputedStyle(el);
      const inner = getComputedStyle(line);
      const pad = [css.paddingLeft, css.paddingRight, inner.paddingLeft, inner.paddingRight].reduce((a, x) => a + parseFloat(x), 0);
      const widest = most === 'overlap' ? w * -0.2 : most;
      const gap = count < 2 ? 0 : Math.min(widest, (el.clientWidth - pad - w * count) / (count - 1));
      setFan((f) => (f.gap === gap ? f : { gap, tight: gap < w * -0.35 }));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box, row, count, most]);
  return fan;
}

function useShapeName() {
  const { t } = useI18n();
  return (shape: Shape, cards: number[]) => {
    const v = String(shape.top);
    if (shape.kind === 'single') return t('surpass.shape.single', { v });
    if (shape.kind === 'group') return t('surpass.shape.group' + shape.size, { v });
    if (shape.kind === 'eclipse') return shape.top === 13 ? t('surpass.shape.comet') : t('surpass.shape.eclipse', { n: String(shape.size), v });
    if (shape.pure) {
      const c = cards.find((x) => !isComet(x));
      return t('surpass.shape.climbPure', { n: String(shape.size), v, colour: t('surpass.c.' + (c === undefined ? 0 : colourOf(c))) });
    }
    return t('surpass.shape.climb', { n: String(shape.size), v });
  };
}

const signed = (n: number) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');

const VOWS: Vow[] = ['crown', 'rise', 'free'];
const VOW_ICON: Record<Vow, string> = { crown: '🥇', rise: '🕊️', free: '🍃' };
const VOW_PTS: Record<Vow, [string, string]> = { crown: ['5', '−3'], rise: ['2', '−2'], free: ['0', '0'] };

/* ---------------------------------------------------------------- board */

export function SurpassBoard({ snap, send, playerName, playerColor }: BoardProps) {
  const { t } = useI18n();
  const shapeName = useShapeName();
  const v = snap.view as SView;
  const you = snap.you;
  const me = v.players.find((p) => p.id === you);
  const myTurn = v.phase === 'play' && v.turn === you;
  const top = v.top;
  const [sel, setSel] = useState<number[]>([]);
  const [swapMode, setSwapMode] = useState(false);
  const [hintPass, setHintPass] = useState(false);
  const [summary, setSummary] = useState<SView['lastRound']>(null);
  useTvClose(summary, () => setSummary(null), snap.rev);
  const [coach, setCoach] = useState<number>(() => {
    try {
      return localStorage.getItem('tgos.surpass.coach') ? -1 : 0;
    } catch {
      return -1;
    }
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const meRef = useRef<HTMLDivElement>(null);
  const pileRef = useRef<HTMLDivElement>(null);
  // cards sit side by side when there is room, and overlap just enough when there is not
  const { gap } = useFan(meRef, '.sp-hand', v.hand.length, 8);
  const pile = useFan(pileRef, '.sp-pile-cards', top?.cards.length ?? 0, 'overlap');

  // a new deal or a new play: forget the selection
  const handKey = v.hand.join(',');
  useEffect(() => {
    setSel((s) => s.filter((c) => v.hand.includes(c)));
  }, [handKey]);
  useEffect(() => {
    setHintPass(false);
    if (!myTurn) {
      setSel([]);
      setSwapMode(false);
    }
  }, [myTurn]);

  // show each round's result once
  const seenRound = useRef(v.lastRound?.round ?? 0);
  useEffect(() => {
    const r = v.lastRound;
    if (r && r.round > seenRound.current) {
      seenRound.current = r.round;
      sfx('gong', { vol: 0.8 });
      setSummary(r);
      for (const l of r.lines) {
        const seat = rootRef.current?.querySelector(`[data-seat="${l.id}"] .sp-score`);
        if (seat && l.total) flyLabel(signed(l.total), seat, seat, l.total < 0 ? 'fly-label bad' : 'fly-label');
      }
    }
  }, [v.lastRound?.round]);

  // every play flies from its player's seat into the middle
  const seenSeq = useRef(v.seq);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || v.seq === seenSeq.current) return;
    seenSeq.current = v.seq;
    if (v.phase === 'over') return;
    const last = v.log[v.log.length - 1];
    if (!last) return;
    const from = last.by === you ? root.querySelector('[data-zone=hand]') : root.querySelector(`[data-seat="${last.by}"]`);
    if (last.kind === 'play') {
      root.querySelectorAll('[data-zone=pile] .scard').forEach((el, i) => flyTo(from, el, { delay: i * 45, duration: 480 }));
      if (last.shape?.kind === 'eclipse') {
        sfx('eclipse', { wait: 250 });
        root.classList.remove('is-eclipse');
        void root.offsetWidth;
        root.classList.add('is-eclipse');
      }
    } else if (last.kind === 'pass' && from) {
      flyLabel(t('surpass.pass'), from, from, 'fly-label sp-pass-label');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.seq]);

  const plays = useMemo(() => (myTurn ? legalPlays(v.hand, top?.shape ?? null) : []), [myTurn, handKey, top]);
  // a card glows when it can join the current selection in some legal play (cards of one value are alike)
  const glow = useMemo(() => {
    const key = (c: number) => (isComet(c) ? 0 : valueOf(c));
    const bags = plays.map((p) => {
      const m = new Map<number, number>();
      for (const c of p.cards) m.set(key(c), (m.get(key(c)) ?? 0) + 1);
      return m;
    });
    const fits = (cards: number[]) =>
      bags.some((m) => {
        const need = new Map<number, number>();
        for (const c of cards) need.set(key(c), (need.get(key(c)) ?? 0) + 1);
        for (const [k, n] of need) if ((m.get(k) ?? 0) < n) return false;
        return true;
      });
    return new Set(v.hand.filter((c) => !sel.includes(c) && fits([...sel, c])));
  }, [plays, sel]);

  const selShape = sel.length ? shapeFor(sel, top?.shape ?? null) : null;
  const selAny = sel.length ? shapeFor(sel, null) : null;
  const feedback = !sel.length
    ? ''
    : selShape
      ? top
        ? t('surpass.selBeats', { shape: shapeName(selShape, sel) })
        : t('surpass.sel', { shape: shapeName(selShape, sel) })
      : selAny
        ? t('surpass.selLow', { shape: shapeName(selAny, sel) })
        : t('surpass.selBad');

  const act = (a: SAction) => {
    send({ t: 'action', action: a });
    setSel([]);
    setSwapMode(false);
  };
  const tapCard = (c: number) => {
    if (swapMode) return act({ t: 'swap', card: c });
    if (!myTurn) return;
    setSel(sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]);
  };
  const hint = () => {
    const p = suggestPlay(v.hand, top?.shape ?? null);
    if (p) setSel(p.cards);
    else {
      setSel([]);
      setHintPass(true);
    }
  };

  const others = v.players.filter((p) => p.id !== you);
  const byId = new Map(snap.players.map((p) => [p.id, p]));
  const turnBot = !!(v.turn && byId.get(v.turn)?.bot);
  const n = v.players.filter((p) => !p.gone).length;

  let status = '';
  if (v.phase === 'promise') {
    const left = v.players.filter((p) => !p.gone && !p.chose).length;
    status = t('surpass.promise.waiting', { n: String(left) });
  } else if (v.phase === 'court') status = v.monarch === you ? t('surpass.court.title') : t('surpass.court.waiting', { name: playerName(v.monarch ?? '') });
  else if (v.phase === 'play') {
    if (myTurn) status = top ? t('surpass.yourTurnBeat', { shape: shapeName(top.shape, top.cards) }) : t('surpass.yourLead');
    else if (v.turn) status = turnBot ? t('surpass.thinking', { name: playerName(v.turn) }) : t('surpass.theirTurn', { name: playerName(v.turn) });
  }

  const placeLabel = (p: number) => (p === 1 ? t('surpass.place1') : p === 2 ? t('surpass.place2') : p === 3 ? t('surpass.place3') : t('surpass.placeN', { n: String(p) }));

  const Badges = ({ id }: { id: string }) => {
    const p = v.players.find((x) => x.id === id)!;
    return (
      <span className="sp-badges">
        {v.monarch === id && <span className="sp-badge is-monarch" title={t('surpass.monarch')}>👑</span>}
        {v.ally === id && <span className="sp-badge is-ally" title={t('surpass.ally')}>🤝</span>}
        {v.dreamer === id && v.round > 1 && <span className="sp-badge" title={t('surpass.dreamer')}>🌙</span>}
        {p.promise && <span className={'sp-badge vow-' + p.promise} title={t('surpass.promise.' + p.promise)}>{VOW_ICON[p.promise]}</span>}
        {!p.promise && p.chose && v.phase === 'promise' && <span className="sp-badge is-chose" title={t('surpass.promise.chose')}>✓</span>}
      </span>
    );
  };

  const tv = useTv();
  const target = v.target === 'r3' ? t('surpass.rounds', { n: '3' }) : v.target === 'r5' ? t('surpass.rounds', { n: '5' }) : t('surpass.target', { n: String(targetFor(n)) });
  const callable = useMemo(() => (v.phase === 'court' && v.monarch === you ? deckFor(n).filter((c) => !isComet(c)) : []), [v.phase, v.monarch, n]);

  const info = (
      <div className="sp-info">
        <span className="sp-chip">{t('surpass.round', { n: String(v.round) })}</span>
        <span className="sp-chip">{target}</span>
        <span className="sp-chip">☁ {t('surpass.sky', { n: String(v.sky) })}</span>
        {v.called !== null && (
          <span className="sp-chip sp-called">
            👑 <SCard card={v.called} size="xs" />
            {v.ally ? t('surpass.court.ally', { name: playerName(v.ally) }) : v.youAreAlly ? t('surpass.court.youAlly') : ''}
          </span>
        )}
      </div>
  );
  const middle = (
      <div className="sp-table">
        <div key={status} className={'turn-banner' + (myTurn ? ' is-mine' : '')} data-testid="sstatus">
          {status}
        </div>
        <div className="sp-pile" ref={pileRef} data-zone="pile" data-testid="pile">
          {top ? (
            <>
              <div className={'sp-pile-cards' + (pile.tight ? ' is-tight' : '')} style={{ ['--gap' as any]: pile.gap + 'px' }}>
                {top.cards.map((c, i) => (
                  <SCard key={c} card={c} size="lg" state={'is-in'} testId={'pile-' + i} />
                ))}
              </div>
              <div className="sp-pile-by">
                {playerName(top.by)} · {shapeName(top.shape, top.cards)}
              </div>
            </>
          ) : (
            <div className="sp-pile-empty">{v.phase === 'play' ? (myTurn ? t('surpass.yourLead') : '') : ''}</div>
          )}
        </div>
      </div>
  );

  return (
    <div className="sp" ref={rootRef}>
      {tv ? (
        <TvTable
          players={v.players.map((p) => ({
            id: p.id,
            name: playerName(p.id),
            color: playerColor(p.id),
            active: v.turn === p.id || (v.phase === 'promise' && !p.chose) || (v.phase === 'court' && v.monarch === p.id),
            hot: !p.place && p.cards > 0 && p.cards <= 2 && v.phase === 'play',
            away: p.gone,
            beat: p.cards,
            big: p.place ? placeLabel(p.place) : <><MiniCard /> {p.cards}</>,
            small: <span className="sp-score" data-score={p.id}>{t('surpass.pts', { n: String(p.score) })}</span>,
            flag: p.passed && !p.place && t('surpass.passed'),
            under: <Badges id={p.id} />,
          }))}
        >
          <div className="sp-tv">
            {info}
            {middle}
          </div>
        </TvTable>
      ) : (
        <>
          {info}

      {/* ---------- other players ---------- */}
      <div className="sp-seats" data-count={others.length}>
        {others.map((p) => {
          const active = v.turn === p.id || (v.phase === 'promise' && !p.chose) || (v.phase === 'court' && v.monarch === p.id);
          return (
            <div
              key={p.id}
              className={'sp-seat' + (active ? ' is-active' : '') + (p.passed ? ' is-passed' : '') + (p.place ? ' is-out' : '') + (p.gone ? ' is-gone' : '')}
              data-seat={p.id}
              data-testid={'seat-' + p.id}
            >
              <Avatar name={playerName(p.id)} color={playerColor(p.id)} size={30} />
              <div className="sp-seat-body">
                <div className="sp-seat-top">
                  <span className="sp-name">{playerName(p.id)}</span>
                  <Badges id={p.id} />
                </div>
                <div className="sp-seat-bottom">
                  {p.place ? (
                    <span className="sp-place">{placeLabel(p.place)}</span>
                  ) : (
                    <span className="sp-count" title={t('surpass.cards', { n: String(p.cards) })}>
                      <span className="sp-minis">
                        {Array.from({ length: Math.min(p.cards, 6) }, (_, i) => (
                          <i key={i} />
                        ))}
                      </span>
                      {p.cards}
                    </span>
                  )}
                  {p.passed && !p.place && <span className="sp-passed">{t('surpass.passed')}</span>}
                  <span className="sp-score" data-score={p.id}>
                    {p.score}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

          {middle}
        </>
      )}

      {/* ---------- me ---------- */}
      {me && (
        <div className={'sp-me' + (myTurn ? ' is-mine' : '')} data-seat={you} ref={meRef}>
          <div className="sp-me-head">
            <Avatar name={playerName(you)} color={playerColor(you)} size={28} />
            <span className="sp-name">{playerName(you)}</span>
            <Badges id={you} />
            {me.place && <span className="sp-place">{placeLabel(me.place)}</span>}
            <span className="sp-score" data-score={you} data-testid="myscore">
              {me.score}
            </span>
          </div>
          <div className={'sp-feedback' + (selShape ? ' is-ok' : sel.length ? ' is-bad' : '')} data-testid="feedback">
            {swapMode ? t('surpass.swapPick') : hintPass && !sel.length ? t('surpass.hintPass') : v.canSwap && myTurn && !sel.length ? t('surpass.swapHelp') : feedback}
          </div>
          <div className={'sp-hand' + (gap < 0 ? ' is-tight' : '')} data-zone="hand" data-testid="hand" style={{ ['--gap' as any]: gap + 'px' }}>
            {v.hand.map((c) => {
              const on = sel.includes(c);
              const st = on ? 'is-selected' : swapMode ? 'is-swap' : myTurn && glow.has(c) ? 'is-playable' : myTurn ? 'is-dim' : '';
              return <SCard key={c} card={c} state={st} onClick={myTurn || swapMode ? () => tapCard(c) : undefined} testId={'card-' + c} />;
            })}
          </div>
          {myTurn && (
            <div className="sp-actions">
              <button className="btn btn-gold" disabled={!selShape} onClick={() => selShape && act({ t: 'play', cards: sel, as: selShape.kind })} data-testid="splay">
                {t('surpass.play')}
              </button>
              {top && (
                <button className="btn btn-ghost" onClick={() => act({ t: 'pass' })} data-testid="spass">
                  {t('surpass.pass')}
                </button>
              )}
              <button className="btn btn-ghost btn-small" onClick={hint} data-testid="shint">
                💡 {t('surpass.hint')}
              </button>
              {sel.length > 0 && (
                <button className="btn btn-ghost btn-small" onClick={() => setSel([])}>
                  {t('surpass.clear')}
                </button>
              )}
              {v.canSwap && (
                <button className={'btn btn-small ' + (swapMode ? 'btn-gold' : 'btn-ghost')} onClick={() => (setSel([]), setSwapMode(!swapMode))} data-testid="sswap">
                  ☁ {swapMode ? t('surpass.cancel') : t('surpass.swap')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------- the Promise ---------- */}
      {me && v.phase === 'promise' && !me.chose && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-promise" data-testid="promise">
            <h2 className="modal-title">{t('surpass.promise.title')}</h2>
            <p className="muted small">{t('surpass.promise.help')}</p>
            <div className="sp-peek">
              {v.hand.map((c) => (
                <SCard key={c} card={c} size="sm" />
              ))}
            </div>
            <div className="sp-vows">
              {VOWS.map((w) => (
                <button key={w} className={'sp-vow vow-' + w} onClick={() => act({ t: 'promise', p: w })} data-testid={'vow-' + w}>
                  <span className="sp-vow-icon">{VOW_ICON[w]}</span>
                  <span className="sp-vow-text">
                    <b>{t('surpass.promise.' + w)}</b>
                    <span>{t('surpass.promise.' + w + 'D')}</span>
                  </span>
                  <small>{w === 'free' ? '0' : t('surpass.promise.pts', { a: VOW_PTS[w][0], b: VOW_PTS[w][1] })}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- the Monarch names an ally ---------- */}
      {v.phase === 'court' && v.monarch === you && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-court" data-testid="court">
            <h2 className="modal-title">👑 {t('surpass.court.title')}</h2>
            <p className="muted small">{t('surpass.court.help')}</p>
            <div className="sp-peek">
              {v.hand.map((c) => (
                <SCard key={c} card={c} size="xs" />
              ))}
            </div>
            <div className="sp-callgrid">
              {callable
                .slice()
                .sort((a, b) => colourOf(a) - colourOf(b) || valueOf(b) - valueOf(a))
                .map((c) => (
                  <SCard key={c} card={c} size="xs" state={v.hand.includes(c) ? 'is-dim' : ''} onClick={v.hand.includes(c) ? undefined : () => act({ t: 'call', card: c })} testId={'call-' + c} />
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- end of a round ---------- */}
      {summary && v.phase !== 'over' && !(v.phase === 'promise' && me && !me.chose) && (
        <div className="modal-back sp-overlay" onClick={() => setSummary(null)}>
          <div className="modal sp-summary" onClick={(e) => e.stopPropagation()} data-testid="summary">
            <h2 className="modal-title">{t('surpass.round.title', { n: String(summary.round) })}</h2>
            {summary.courtWon !== null && <p className="sp-court-result">{summary.courtWon ? '👑 ' + t('surpass.round.courtWon') : '⚔️ ' + t('surpass.round.rebelsWon')}</p>}
            <table className="sp-table-score">
              <thead>
                <tr>
                  <th />
                  <th>{t('surpass.round.place')}</th>
                  {summary.lines.some((l) => l.promise) && <th>{t('surpass.round.promise')}</th>}
                  {summary.monarch && <th>{t('surpass.round.court')}</th>}
                  <th>{t('surpass.round.total')}</th>
                  <th>{t('surpass.round.score')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.lines.map((l) => (
                  <tr key={l.id} className={l.id === you ? 'is-me' : ''}>
                    <td className="sp-who">
                      <span className="sp-medal">{placeLabel(l.place)}</span> {playerName(l.id)}
                      {summary.monarch === l.id && ' 👑'}
                      {summary.ally === l.id && ' 🤝'}
                    </td>
                    <td>+{l.placePts}</td>
                    {summary.lines.some((x) => x.promise) && (
                      <td>
                        {l.promise ? VOW_ICON[l.promise] : ''} {l.promisePts > 0 ? '+' + l.promisePts : l.promisePts < 0 ? '−' + -l.promisePts : ''}
                      </td>
                    )}
                    {summary.monarch && <td>{l.courtPts ? '+' + l.courtPts : ''}</td>}
                    <td className={'sp-round-pts' + (l.total < 0 ? ' is-neg' : '')}>{signed(l.total)}</td>
                    <td>{v.players.find((p) => p.id === l.id)?.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted small">{t('surpass.round.dreamer', { name: playerName(summary.order[summary.order.length - 1] ?? '') })}</p>
            <button className="btn btn-gold" onClick={() => setSummary(null)} data-testid="summary-ok">
              {t('surpass.round.next')}
            </button>
          </div>
        </div>
      )}

      {/* ---------- first game: four quick tips ---------- */}
      {coach >= 0 && v.phase === 'play' && !summary && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <div className="sp-coach-step">{coach + 1} / 4</div>
            <p className="sp-coach-text">{t('surpass.coach.' + (coach + 1))}</p>
            {coach === 3 && (
              <div className="sp-peek">
                <SCard card={COMET_BASE} size="sm" />
              </div>
            )}
            <button
              className="btn btn-gold"
              onClick={() => {
                if (coach < 3) return setCoach(coach + 1);
                try {
                  localStorage.setItem('tgos.surpass.coach', '1');
                } catch {
                  /* private mode */
                }
                setCoach(-1);
              }}
              data-testid="coach-next"
            >
              {coach < 3 ? t('surpass.coach.next') : t('surpass.coach.go')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
