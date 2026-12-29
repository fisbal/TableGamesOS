import { sfx } from '../../sound/sound';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flyTo } from '../../ui/fly';
import type { BoardProps } from '../registry';
import type { CView, Source, CAction } from '../../../games/cascade/logic';
import { STAR } from '../../../games/cascade/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { TvTable, useTv } from '../../tv/table';

/* ------------------------------------------------------------- card art */

const band = (v: number) => (v === STAR ? 'star' : v <= 4 ? 'b1' : v <= 8 ? 'b2' : 'b3');

export function Card({
  value,
  size = 'md',
  state,
  onClick,
  label,
  testId,
  padStart,
}: {
  value: number | null | 'back';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  state?: 'selected' | 'target' | 'playable' | 'pop' | 'dim';
  onClick?: () => void;
  label?: string;
  testId?: string;
  /** the gamepad goes here once a card is taken */
  padStart?: boolean;
}) {
  const { t } = useI18n();
  const cls = ['card', `card-${size}`, state ? `is-${state}` : '', onClick ? 'is-clickable' : ''];
  // Inert cards are plain divs: a disabled <button> would swallow clicks meant
  // for the pile around it (e.g. an empty discard pile).
  const Tag = (onClick ? 'button' : 'div') as 'button';
  const btn = onClick ? { type: 'button' as const, onClick, 'data-pad-start': padStart || undefined } : {};
  if (value === null) {
    return (
      <Tag className={[...cls, 'card-empty'].join(' ')} {...btn} data-testid={testId} aria-label={label}>
        {label && <span className="card-empty-label">{label}</span>}
      </Tag>
    );
  }
  if (value === 'back') {
    return (
      <div className={[...cls, 'card-back'].join(' ')} data-testid={testId}>
        <span className="card-back-mark">TG</span>
      </div>
    );
  }
  const b = band(value);
  const txt = value === STAR ? '★' : String(value);
  return (
    <Tag
      className={[...cls, 'card-face', `card-${b}`].join(' ')}
      {...btn}
      data-testid={testId}
      data-value={value}
      aria-label={value === STAR ? t('cascade.star') : txt}
    >
      <span className="card-corner tl">{txt}</span>
      <span className="card-pip">{txt}</span>
      {value === STAR && size !== 'xs' && <span className="card-wild">{t('cascade.wild')}</span>}
      <span className="card-corner br">{txt}</span>
    </Tag>
  );
}

/** Small cover art for the catalogue. */
export function CascadeCover() {
  return (
    <div className="cover-cascade" aria-hidden>
      {[3, 7, STAR, 12].map((v, i) => (
        <div key={i} className="cover-card" style={{ ['--i' as any]: i }}>
          <Card value={v} size="sm" />
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- board */

const fits = (card: number, next: number) => card === STAR || card === next;
const sameSrc = (a: Source | null, b: Source) => !!a && JSON.stringify(a) === JSON.stringify(b);

export function CascadeBoard({ snap, send, playerName, playerColor }: BoardProps) {
  const { t } = useI18n();
  const v = snap.view as CView;
  const me = v.players.find((p) => p.id === snap.you);
  const myTurn = v.turnPlayer === snap.you && !v.winner;
  const hand = v.me?.hand ?? [];
  const [sel, setSel] = useState<Source | null>(null);
  const [flash, setFlash] = useState<{ ladder: number; key: number } | null>(null);

  // Forget the selection whenever the table changes under us.
  useEffect(() => setSel(null), [snap.rev]);

  useEffect(() => {
    const m = v.lastMove;
    if (m?.kind === 'play' && m.cleared && m.ladder !== undefined) {
      setFlash({ ladder: m.ladder, key: snap.rev });
      sfx('card');
      sfx('clear2', { wait: 120 });
      const id = setTimeout(() => setFlash(null), 1600);
      return () => clearTimeout(id);
    }
  }, [snap.rev]);

  // Every move flies from where it came from to where it lands, for every player.
  const rootRef = useRef<HTMLDivElement>(null);
  const seenRev = useRef(snap.rev);
  useLayoutEffect(() => {
    const m = v.lastMove;
    const root = rootRef.current;
    if (seenRev.current === snap.rev || !m || !root) {
      seenRev.current = snap.rev;
      return;
    }
    seenRev.current = snap.rev;
    const q = (sel: string) => root.querySelector(sel);
    const mine = m.playerId === snap.you;
    const oppSel = (x: string) => `:is([data-opp="${m.playerId}"], [data-seat="${m.playerId}"]) ${x}`;
    let from: Element | null = null;
    if (m.from === 'stock') from = mine ? q('[data-zone=stock]') : q(oppSel('[data-part=stock]'));
    else if (m.from === 'discard') from = mine ? q(`[data-testid=discard-${m.pile}]`) : q(oppSel(`[data-part=discard-${m.pile}]`));
    else from = mine ? q('[data-zone=hand]') : q(oppSel(':is(.opp-head, .tvt-face)'));
    if (m.kind === 'play' && !m.cleared) flyTo(from, q(`[data-testid=ladder-${m.ladder}]`));
    if (m.kind === 'discard') {
      const target = mine ? q(`[data-testid=discard-${m.pile}] .fan:last-child .card`) : q(oppSel(`[data-part=discard-${m.pile}] .card`));
      flyTo(mine ? q('[data-zone=hand]') : q(oppSel(':is(.opp-head, .tvt-face)')), target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.rev]);

  const cardOf = (s: Source | null): number | undefined => {
    if (!s || !me) return undefined;
    if (s.kind === 'hand') return hand[s.index];
    if (s.kind === 'stock') return me.stockTop ?? undefined;
    const d = me.discards[s.pile];
    return d[d.length - 1];
  };
  const selCard = cardOf(sel);

  const playableNow = useMemo(() => {
    const set = new Set<number>();
    v.ladders.forEach((l) => set.add(l.next));
    return (c: number | undefined) => myTurn && c !== undefined && (c === STAR || set.has(c));
  }, [v, myTurn]);

  const act = (a: CAction) => {
    send({ t: 'action', action: a });
    setSel(null);
  };
  const pick = (s: Source) => {
    if (!myTurn) return;
    setSel(sameSrc(sel, s) ? null : s);
  };
  const onLadder = (i: number) => {
    if (!myTurn || !sel || selCard === undefined) return;
    act({ type: 'play', from: sel, ladder: i });
  };
  const onDiscard = (pile: number) => {
    if (!myTurn || !me) return;
    if (sel?.kind === 'hand') return act({ type: 'discard', index: sel.index, pile });
    if (me.discards[pile].length) pick({ kind: 'discard', pile });
  };

  const turnName = playerName(v.turnPlayer);
  const others = v.players.filter((p) => p.id !== snap.you);
  const hint = !myTurn
    ? ''
    : hand.length === 0 && !sel
      ? t('cascade.hintPass')
      : sel?.kind === 'hand'
        ? t('cascade.hintHand')
        : sel
          ? t('cascade.hintOther')
          : t('cascade.hintIdle');

  const tv = useTv();
  const centre = (
      <div className="centre">
        <div className={'turn-banner' + (myTurn ? ' is-mine' : '')} role="status" data-testid="turn-banner" key={v.turnPlayer}>
          {v.winner ? '' : myTurn ? t('cascade.yourTurn') : t('cascade.theirTurn', { name: turnName })}
        </div>
        <div className="ladders">
          <div className="pile draw">
            <Card value={v.drawCount ? 'back' : null} size="md" />
            <span className="pile-label">
              <span className="lbl-long">{t('cascade.draw')} · </span>
              {v.drawCount}
            </span>
          </div>
          {v.ladders.map((l, i) => {
            const isTarget = selCard !== undefined && fits(selCard, l.next);
            const moved = v.lastMove?.kind === 'play' && v.lastMove.ladder === i && !v.lastMove.cleared;
            return (
              <div key={i} className="pile ladder" data-pad-field>
                <Card
                  value={l.top}
                  size="md"
                  label={l.count === 0 ? '1' : undefined}
                  state={isTarget ? 'target' : moved ? 'pop' : undefined}
                  onClick={isTarget ? () => onLadder(i) : undefined}
                  padStart={isTarget}
                  testId={`ladder-${i}`}
                  key={moved ? `m${snap.rev}` : 'still'}
                />
                {l.top === STAR && <span className="ladder-as">= {l.count}</span>}
                <span className="pile-label">
                  <span className="lbl-long">{t('cascade.nextLabel')} </span>
                  <span className="next-n">{l.next}</span>
                </span>
                {flash?.ladder === i && (
                  <span className="cleared" key={flash.key}>
                    {t('cascade.cleared')}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="hint" aria-live="polite">
          {hint}
          {myTurn && hand.length === 0 && (
            <button className="btn btn-small" onClick={() => act({ type: 'pass' })}>
              {t('cascade.pass')}
            </button>
          )}
        </p>
      </div>
  );

  return (
    <div className="cascade" ref={rootRef}>
      {tv ? (
        <TvTable
          players={v.players.map((p) => ({
            id: p.id,
            name: playerName(p.id),
            color: playerColor(p.id),
            active: p.id === v.turnPlayer && !v.winner,
            hot: p.stockCount <= 3,
            beside: (
              <span className="opp-stock" data-part="stock">
                <Card value={p.stockTop} size="md" />
                <span className="badge" key={p.stockCount}>
                  {p.stockCount}
                </span>
              </span>
            ),
            under: (
              <>
                {p.discards.map((d, i) => (
                  <span key={i} data-part={`discard-${i}`}>
                    <Card value={d.length ? d[d.length - 1] : null} size="xs" />
                  </span>
                ))}
              </>
            ),
          }))}
        >
          {centre}
        </TvTable>
      ) : (
        <>
      {/* ---------- other players ---------- */}
      <div className="opps" data-count={others.length}>
        {others.map((p) => {
          const active = p.id === v.turnPlayer && !v.winner;
          return (
            <div key={p.id} className={'opp' + (active ? ' is-active' : '')} data-testid={`opp-${p.id}`} data-opp={p.id}>
              <div className="opp-head">
                <Avatar name={playerName(p.id)} color={playerColor(p.id)} size={26} />
                <span className="opp-name">{playerName(p.id)}</span>
                <span className="opp-hand" title={t('cascade.cards', { n: p.handCount })}>
                  ✋ {p.handCount}
                </span>
              </div>
              <div className="opp-row">
                <div className="opp-stock" data-part="stock">
                  <Card value={p.stockTop} size="sm" />
                  <span className="badge" key={p.stockCount}>
                    {p.stockCount}
                  </span>
                </div>
                <div className="opp-discards">
                  {p.discards.map((d, i) => (
                    <span key={i} data-part={`discard-${i}`}>
                      <Card value={d.length ? d[d.length - 1] : null} size="xs" />
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

          {centre}
        </>
      )}

      {/* ---------- me ---------- */}
      {me && (
        <div className={'mine' + (myTurn ? ' is-active' : '')}>
          <div className="my-stock" data-zone="stock">
            <span className="zone-label">{t('cascade.stock')}</span>
            <div className="stock-stack" data-depth={Math.min(4, me.stockCount)}>
              <Card
                value={me.stockTop}
                size="lg"
                state={sameSrc(sel, { kind: 'stock' }) ? 'selected' : playableNow(me.stockTop ?? undefined) ? 'playable' : undefined}
                onClick={myTurn && me.stockTop !== null ? () => pick({ kind: 'stock' }) : undefined}
                testId="my-stock"
              />
            </div>
            <span className="stock-count" data-testid="stock-count" key={me.stockCount}>
              {t('cascade.stockLeft', { n: me.stockCount })}
            </span>
          </div>

          <div className="my-discards">
            <span className="zone-label">{t('cascade.discards')}</span>
            <div className="discard-row">
              {me.discards.map((d, i) => {
                const top = d.length ? d[d.length - 1] : null;
                const target = sel?.kind === 'hand';
                const selected = sameSrc(sel, { kind: 'discard', pile: i });
                const shown = d.slice(-6);
                return (
                  <div
                    key={i}
                    className={'discard-col' + (target ? ' is-target' : '')}
                    onClick={() => onDiscard(i)}
                    data-testid={`discard-${i}`}
                    role={myTurn ? 'button' : undefined}
                    data-pad-start={target || undefined}
                    tabIndex={myTurn ? 0 : -1}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onDiscard(i)}
                  >
                    {shown.length === 0 && <Card value={null} size="md" state={target ? 'target' : undefined} />}
                    {shown.map((c, k) => {
                      const isTop = k === shown.length - 1;
                      return (
                        <div key={k} className="fan" style={{ ['--k' as any]: k }}>
                          <Card
                            value={c}
                            size="md"
                            state={isTop ? (selected ? 'selected' : target ? 'target' : playableNow(top ?? undefined) ? 'playable' : undefined) : 'dim'}
                          />
                        </div>
                      );
                    })}
                    {d.length > 6 && <span className="badge">{d.length}</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="my-hand">
            <span className="zone-label">{t('cascade.hand')}</span>
            <div className="hand-row" data-zone="hand">
              {hand.map((c, i) => (
                <div key={`${c}-${i}`} className="hand-slot" style={{ ['--i' as any]: i, ['--n' as any]: hand.length }}>
                  <Card
                    value={c}
                    size="lg"
                    state={sameSrc(sel, { kind: 'hand', index: i }) ? 'selected' : playableNow(c) ? 'playable' : undefined}
                    onClick={myTurn ? () => pick({ kind: 'hand', index: i }) : undefined}
                    testId={`hand-${i}`}
                  />
                </div>
              ))}
              {hand.length === 0 && <div className="hand-empty">—</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
