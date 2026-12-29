import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { countUp, flyLabel } from '../../ui/fly';
import { sfx } from '../../sound/sound';
import type { BoardProps } from '../registry';
import type { GView, Variant } from '../../../games/greedy/logic';
import { scoreDice, stepsFor } from '../../../games/greedy/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { tierOf } from '../../../shared/dice';
import { boxOf, burst, rays, wave } from '../finalo/fx';
import { Die, TIER_SPARKS, TierDie, useDicePictures } from '../../ui/Die';
import { TvTable, useTv } from '../../tv/table';

const fmt = (n: number, lang: string) => n.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA');

/** A number that counts up (or down) to its new value. */
function Num({ value, lang, className, testId }: { value: number; lang: string; className?: string; testId?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useEffect(() => {
    countUp(ref.current, prev.current, value, (n) => fmt(n, lang));
    prev.current = value;
  }, [value, lang]);
  return (
    <span ref={ref} className={className} data-testid={testId}>
      {fmt(value, lang)}
    </span>
  );
}

export function GreedyCover() {
  return (
    <div className="cover-greedy" aria-hidden>
      {[5, 1, 1, 1, 3].map((v, i) => (
        <div key={i} className="cover-die" style={{ ['--i' as any]: i }}>
          <Die value={v} className="die-md" index={i} skin={(['white', 'ice', 'gold', 'fire', 'light'] as const)[i]} seed={i * 3 + 1} />
        </div>
      ))}
    </div>
  );
}

function Guide({ variant }: { variant: Variant }) {
  const { t, lang } = useI18n();
  const rows: [string, string][] = [
    ['g.1', '100'],
    ['g.5', '50'],
    ['g.111', fmt(1000, lang)],
    ['g.nnn', t('greedy.g.nnnVal')],
  ];
  if (variant === 'modern') {
    rows.push(['g.4k', fmt(1000, lang)], ['g.5k', fmt(2000, lang)], ['g.6k', fmt(3000, lang)], ['g.straight', fmt(1500, lang)], ['g.pairs', fmt(1500, lang)], ['g.4p', fmt(1500, lang)], ['g.2t', fmt(2500, lang)]);
  } else if (variant === 'classic') {
    rows.push(['g.more', t('greedy.g.moreVal')], ['g.straight', fmt(1500, lang)], ['g.pairs', '750']);
  } else {
    rows.push(['g.more', t('greedy.g.moreVal')], ['g.small', '500'], ['g.big', '750']);
  }
  return (
    <details className="guide">
      <summary>{t('greedy.guide')}</summary>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{t(`greedy.${k}`)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="guide-bust">{t('greedy.g.bust')}</p>
    </details>
  );
}

export function GreedyBoard({ snap, send, playerName, playerColor }: BoardProps) {
  const { t, lang } = useI18n();
  useDicePictures();
  const v = snap.view as GView;
  const myTurn = v.turnPlayer === snap.you && !v.winner;
  const me = v.players.find((p) => p.id === snap.you);
  const [sel, setSel] = useState<number[]>([]);
  const [rolling, setRolling] = useState(false);
  const [flash, setFlash] = useState<{ text: string; tone: 'bad' | 'good' | 'gold'; key: number } | null>(null);

  useEffect(() => setSel([]), [snap.rev]);
  const threw = useRef(v.rollId);
  useEffect(() => {
    if (threw.current !== v.rollId) sfx(v.roll.length === 1 ? 'die' : 'dice', { wait: 60 });
    threw.current = v.rollId;
    setRolling(true);
    const id = setTimeout(() => setRolling(false), 1050);
    return () => clearTimeout(id);
  }, [v.rollId]);

  const rootRef = useRef<HTMLDivElement>(null);
  const tier = (id: string) => tierOf(v.players.find((p) => p.id === id)?.stars, stepsFor(v.rules.target));
  // better dice, or one more golden die: said after the news of the move itself
  const tiers = useRef(new Map(v.players.map((p) => [p.id, tier(p.id)])));
  const extra = v.phase === 'start' && !v.winner && v.diceLeft > v.rules.dice;
  useEffect(() => {
    const old = tiers.current;
    tiers.current = new Map(v.players.map((p) => [p.id, tier(p.id)]));
    const up = v.players.find((p) => tier(p.id) > (old.get(p.id) ?? tier(p.id)));
    if (!up && !extra) return;
    const id = setTimeout(() => {
      const at = boxOf(rootRef.current?.querySelector('[data-testid=tray]'));
      const n = up ? tier(up.id) : 5;
      rays(at);
      wave(at, TIER_SPARKS[n]![1]!, 2.2);
      burst(at, TIER_SPARKS[n]!, 80, 1.7);
      setFlash({ text: up ? t(`dice.${up.id === snap.you ? 'you' : 'they'}.${n}`, { name: playerName(up.id) }) : t('greedy.extra'), tone: 'gold', key: snap.rev + 0.5 });
    }, 1000);
    const off = setTimeout(() => setFlash(null), 3300);
    return () => (clearTimeout(id), clearTimeout(off));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.rev]);
  useLayoutEffect(() => {
    const e = v.lastEvent;
    const root = rootRef.current;
    if (!e || !root) return;
    const tray = root.querySelector('[data-testid=tray]');
    if (e.kind === 'bank') flyLabel(`+${fmt(e.points, lang)}`, tray, root.querySelector(`:is([data-score-row="${e.playerId}"], [data-seat="${e.playerId}"]) .score-pts`));
    if (e.kind === 'bust' && e.lost > 0) flyLabel(`−${fmt(e.lost, lang)}`, root.querySelector('.turn-score'), tray, 'fly-label bad');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.rev]);

  useEffect(() => {
    const e = v.lastEvent;
    if (!e) return;
    let f: typeof flash = null;
    if (e.kind === 'bust')
      f = { text: e.playerId === snap.you ? t('greedy.bustMe', { pts: fmt(e.lost, lang) }) : t('greedy.bust', { name: playerName(e.playerId), pts: fmt(e.lost, lang) }), tone: 'bad', key: snap.rev };
    if (e.kind === 'hot') sfx('great');
    if (e.kind === 'hot') f = { text: t('greedy.hot', { n: v.rules.dice }), tone: 'gold', key: snap.rev };
    if (e.kind === 'final') f = { text: t('greedy.final', { name: playerName(e.playerId), target: fmt(v.rules.target, lang) }), tone: 'gold', key: snap.rev };
    if (e.kind === 'bank') f = { text: t('greedy.banked', { name: playerName(e.playerId), pts: fmt(e.points, lang) }), tone: 'good', key: snap.rev };
    setFlash(f);
    const id = setTimeout(() => setFlash(null), e.kind === 'bust' ? 2600 : 1900);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.rev]);

  const selPts = useMemo(() => (sel.length ? scoreDice(sel.map((i) => v.roll[i]), v.rules.variant) : 0), [sel, v]);
  const bustRoll = v.phase === 'start' && v.lastEvent?.kind === 'bust' ? v.lastEvent.roll : null;
  const tray = bustRoll ?? v.roll;
  const toggle = (i: number) => (sfx('pick'), setSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i])));
  const leader = Math.max(...v.players.map((p) => p.score));
  const left = v.diceLeft - sel.length;
  const remaining = v.phase === 'choose' ? (left > 0 ? left : v.rules.hotDice ? v.rules.dice : 0) : v.diceLeft;
  const pending = v.turnScore + selPts;
  const needEntry = !!me && !me.onBoard && pending < v.rules.entry;

  let rollLabel = t('greedy.rollAll');
  if (v.phase === 'kept') rollLabel = t('greedy.roll', { n: v.diceLeft });
  if (v.phase === 'choose') rollLabel = sel.length ? t('greedy.rollKeep', { pts: fmt(selPts, lang), n: remaining }) : t('greedy.tapDice');
  const canRoll = myTurn && (v.phase === 'start' || v.phase === 'kept' || (v.phase === 'choose' && selPts > 0 && remaining > 0)) && !(v.phase === 'kept' && v.diceLeft === 0);
  const canBank = myTurn && v.phase !== 'start' && (v.phase === 'kept' || selPts > 0) && !needEntry;

  const tv = useTv();
  const table = (
      <section className="dice-table">
        <div className={'turn-banner' + (myTurn ? ' is-mine' : '')} data-testid="turn-banner" key={v.turnPlayer}>
          {v.winner ? '' : myTurn ? t('greedy.yourTurn') : t('greedy.theirTurn', { name: playerName(v.turnPlayer) })}
        </div>

        <div className="turn-score">
          <span className="turn-score-label">{t('greedy.turnScore')}</span>
          <Num className="turn-score-val" value={v.turnScore} lang={lang} />
          {sel.length > 0 && (
            <span className={'turn-sel' + (selPts ? '' : ' is-bad')}>
              {selPts ? `+${fmt(selPts, lang)}` : t('greedy.noScore')}
            </span>
          )}
        </div>

        <div className={'tray' + (bustRoll ? ' is-bust' : '')} data-testid="tray">
          {tray.length === 0 && Array.from({ length: v.diceLeft || v.rules.dice }, (_, i) => <span key={i} className="die-ghost" />)}
          {tray.map((d, i) => (
            <Die
              key={`${v.rollId}-${i}`}
              value={d}
              className="die-lg"
              index={i}
              tier={bustRoll ? tier(v.lastEvent!.playerId) : tier(v.turnPlayer)}
              seed={v.rollId * 7 + i}
              rolling={rolling && !bustRoll}
              state={bustRoll ? 'dim' : sel.includes(i) ? 'picked' : undefined}
              onClick={myTurn && v.phase === 'choose' ? () => toggle(i) : undefined}
              testId={`die-${i}`}
            />
          ))}
          {flash && (
            <div className={`dice-flash tone-${flash.tone}`} key={flash.key}>
              {flash.text}
            </div>
          )}
        </div>

        {v.kept.length > 0 && (
          <div className="kept">
            <span className="zone-label">{t('greedy.setAside')}</span>
            <div className="kept-row">
              {v.kept.map((g, gi) => (
                <div key={gi} className="kept-group">
                  {g.map((d, i) => (
                    <Die key={i} value={d} className="die-sm" index={gi * 2 + i} tier={tier(v.turnPlayer)} seed={gi * 5 + i} />
                  ))}
                  <span className="kept-pts">+{fmt(scoreDice(g, v.rules.variant), lang)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {myTurn && (
          <div className="dice-actions">
            <button className="btn btn-big btn-roll" disabled={!canRoll} onClick={() => send({ t: 'action', action: { type: 'roll', keep: sel } })} data-testid="roll">
              🎲 {rollLabel}
            </button>
            <button
              className="btn btn-gold btn-big"
              disabled={!canBank}
              onClick={() => send({ t: 'action', action: { type: 'bank', keep: sel } })}
              data-testid="bank"
            >
              {t(sel.length ? 'greedy.bankKeep' : 'greedy.bank', { pts: fmt(pending, lang) })}
            </button>
          </div>
        )}
        {myTurn && needEntry && v.phase !== 'start' && <p className="hint">{t('greedy.notOnBoard', { n: fmt(v.rules.entry, lang) })}</p>}
      </section>
  );
  if (tv)
    return (
      <div className="greedy" ref={rootRef}>
        <TvTable
          players={v.players.map((p) => {
            const active = p.id === v.turnPlayer && !v.winner;
            const pct = Math.min(100, (p.score / v.rules.target) * 100);
            return {
              id: p.id,
              name: playerName(p.id),
              color: playerColor(p.id),
              active,
              beside: <TierDie tier={tier(p.id)} label={t('dice.' + tier(p.id))} />,
              big: <Num className="score-pts" value={p.score} lang={lang} />,
              under: (
                <span className="score-bar">
                  <span style={{ width: `${pct}%` }} />
                  {active && v.turnScore > 0 && <span className="score-bar-turn" style={{ left: `${pct}%`, width: `${Math.min(100 - pct, (v.turnScore / v.rules.target) * 100)}%` }} />}
                </span>
              ),
              flag: p.score === leader && leader > 0 && '👑',
            };
          })}
        >
          {table}
        </TvTable>
      </div>
    );

  return (
    <div className="greedy" ref={rootRef}>
      <aside className="scores" data-testid="scores">
        <div className="scores-head">
          <span>{t('greedy.target', { n: fmt(v.rules.target, lang) })}</span>
          {v.finalFrom !== null && <span className="tag tag-gold">{t('greedy.finalBadge')}</span>}
        </div>
        <ol className="score-list">
          {v.players.map((p) => {
            const active = p.id === v.turnPlayer && !v.winner;
            const pct = Math.min(100, (p.score / v.rules.target) * 100);
            return (
              <li key={p.id} data-score-row={p.id} className={'score-row' + (active ? ' is-active' : '') + (p.score === leader && leader > 0 ? ' is-leader' : '')}>
                <Avatar name={playerName(p.id)} color={playerColor(p.id)} size={30} />
                <div className="score-main">
                  <div className="score-line">
                    <span className="score-name">
                      {playerName(p.id)}
                      <TierDie tier={tier(p.id)} label={t('dice.' + tier(p.id))} />
                      {p.id === snap.you && <span className="tag">{t('room.you')}</span>}
                    </span>
                    <Num className="score-pts" value={p.score} lang={lang} />
                  </div>
                  <div className="score-bar">
                    <span style={{ width: `${pct}%` }} />
                    {active && v.turnScore > 0 && <span className="score-bar-turn" style={{ left: `${pct}%`, width: `${Math.min(100 - pct, (v.turnScore / v.rules.target) * 100)}%` }} />}
                  </div>
                  {!p.onBoard && <span className="score-note">{t('greedy.notOnBoard', { n: fmt(v.rules.entry, lang) })}</span>}
                </div>
              </li>
            );
          })}
        </ol>
        <Guide variant={v.rules.variant} />
      </aside>

      {table}
    </div>
  );
}
