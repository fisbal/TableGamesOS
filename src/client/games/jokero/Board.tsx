import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { MAction, MView, Meld, Part } from '../../../games/jokero/logic';
import { decide, endsFor, extend, faceOf, isJoker, isWild, missionById, rankOf, readSet, solve, sortHand, suitOf } from '../../../games/jokero/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { flyLabel, flyTo } from '../../ui/fly';
import { CardFace, Suit } from '../solo/PlayingCard';
import '../../jokero.css';
import { MiniCard, TvTable, useTv, useTvClose } from '../../tv/table';

/* ------------------------------------------------------------- card art */

/** Our own Joker mark: a compass star, no jester. */
function Star({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} aria-hidden>
      <path d="M30 2l6.2 17.6L51 9 40.4 23.8 58 30l-17.6 6.2L51 51 36.2 40.4 30 58l-6.2-17.6L9 51l10.6-14.8L2 30l17.6-6.2L9 9l14.8 10.6z" fill="currentColor" />
      <circle cx="30" cy="30" r="6" fill="#fff6da" />
    </svg>
  );
}

const useRank = () => {
  const { lang } = useI18n();
  return (r: number) => (r === 1 ? 'A' : r > 10 ? (lang === 'fr' ? 'VDR' : 'JQK')[r - 11]! : String(r));
};
const SYMBOL = ['♠', '♥', '♣', '♦'];

/** Full-size card, for the hand and the piles. */
function Card({ c, state = '', onClick, testId }: { c: number; state?: string; onClick?: () => void; testId?: string }) {
  const { t } = useI18n();
  const rank = useRank();
  const Tag = (onClick ? 'button' : 'div') as 'button';
  const btn = onClick ? { type: 'button' as const, onClick } : {};
  return (
    <Tag className={`jk-card ${state}`} {...btn} data-card={c} data-testid={testId} aria-label={isJoker(c) ? t('jokero.joker') : rank(rankOf(c)) + ' ' + SYMBOL[suitOf(c)]}>
      {isJoker(c) ? (
        <span className="jk-joker">
          <Star />
          <small>{t('jokero.joker')}</small>
        </span>
      ) : (
        <CardFace v={faceOf(c)} />
      )}
      {!isJoker(c) && isWild(c) && <Star className="jk-wildmark" />}
    </Tag>
  );
}

/** Small card for the table and the mission: number over suit. `as` = what a wild card stands for. */
function Mini({ c, as, ghost, mark }: { c: number | null; as?: number; ghost?: { rank?: number; suit?: number; tint?: number }; mark?: boolean }) {
  const rank = useRank();
  if (c === null)
    return (
      <span className={'jk-mini is-empty' + (ghost?.tint === 1 || (ghost?.suit ?? 0) % 2 ? ' is-red' : '')}>
        <b>{ghost?.rank ? rank(ghost.rank) : ''}</b>
        {ghost?.suit !== undefined && ghost.suit >= 0 && <Suit s={ghost.suit} />}
      </span>
    );
  if (isWild(c))
    return (
      <span className="jk-mini is-wild" data-card={c}>
        {as ? <b>{rank(as)}</b> : null}
        <Star />
      </span>
    );
  return (
    <span className={'jk-mini' + (suitOf(c) % 2 ? ' is-red' : '') + (mark ? ' is-new' : '')} data-card={c}>
      <b>{rank(rankOf(c))}</b>
      <Suit s={suitOf(c)} />
    </span>
  );
}

const runKind = (k: Part['k']) => k === 'run' || k === 'tint' || k === 'line';
const rankAt = (pos: number) => (pos === 14 ? 1 : pos);

export function JokeroCover() {
  const cards = [4, 13 + 5, 52, 39 + 7, 26 + 8];
  return (
    <div className="cover-jokero" aria-hidden>
      {cards.map((c, i) => (
        <span key={i} style={{ ['--i' as any]: i }}>
          <Card c={c} />
        </span>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- board */

const COACH = 'tgos.jokero.coach';

export function JokeroBoard({ snap, send, playerName, playerColor }: BoardProps) {
  const { t } = useI18n();
  const rank = useRank();
  const v = snap.view as MView;
  const you = snap.you;
  const me = v.players.find((p) => p.id === you);
  const over = snap.status === 'ended';
  const myTurn = v.turn === you && !over;
  const drawing = myTurn && v.step === 'draw';
  const playing = myTurn && v.step === 'play';
  const mission = v.mission ? missionById(v.mission) : null;

  const [sel, setSel] = useState<number[]>([]);
  const [tip, setTip] = useState<{ text: string; zone?: 'stock' | 'pile' } | null>(null);
  const [by, setBy] = useState<'rank' | 'suit'>(() => (mission?.parts.some((p) => p.k === 'suit' || p.k === 'line') ? 'suit' : 'rank'));
  const [summary, setSummary] = useState<MView['lastRound']>(null);
  useTvClose(summary, () => setSummary(null), snap.rev);
  const [coach, setCoach] = useState(() => {
    try {
      return localStorage.getItem(COACH) ? -1 : 0;
    } catch {
      return -1;
    }
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const seatsRef = useRef<HTMLDivElement>(null);
  const meldsRef = useRef<HTMLDivElement>(null);

  const handKey = v.hand.join();
  const hand = useMemo(() => sortHand(v.hand, by), [handKey, by]);
  const plan = useMemo(() => (mission && !me?.laid ? solve(v.hand, mission.parts) : null), [handKey, v.mission, me?.laid]);
  const inPlan = useMemo(() => new Set(plan?.groups.flatMap((g) => g.cards) ?? []), [plan]);
  const ready = playing && plan?.need === 0;

  useEffect(() => setSel((s) => s.filter((c) => v.hand.includes(c))), [handKey]);
  useEffect(() => {
    setTip(null);
    if (!playing) setSel([]);
  }, [v.seq, playing]);

  // the result of each round, once
  const seenRound = useRef(v.lastRound?.round ?? 0);
  useEffect(() => {
    if (v.lastRound && v.lastRound.round > seenRound.current) {
      seenRound.current = v.lastRound.round;
      setSummary(v.lastRound);
    }
  }, [v.lastRound?.round]);

  // at a big table the seats scroll: keep the player whose turn it is in sight
  useEffect(() => {
    const box = seatsRef.current;
    const seat = v.turn && box?.querySelector<HTMLElement>(`[data-seat="${v.turn}"]`);
    if (box && seat && box.scrollWidth > box.clientWidth) box.scrollTo({ left: seat.offsetLeft - (box.clientWidth - seat.offsetWidth) / 2, behavior: 'smooth' });
  }, [v.turn]);

  // every move is shown: where the card comes from and where it goes
  const seenSeq = useRef(v.seq);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const jump = v.seq !== seenSeq.current + 1;
    const same = v.seq === seenSeq.current;
    seenSeq.current = v.seq;
    const a = v.last;
    if (!root || same || !a) return;
    const zone = (z: string) => root.querySelector(`[data-zone=${z}]`);
    const seat = a.by === you ? zone('hand') : root.querySelector(`[data-seat="${a.by}"]`);
    if (a.kind === 'lay' || a.kind === 'add') {
      const ids = a.kind === 'lay' ? a.melds : [a.meld];
      const box = meldsRef.current;
      const first = box?.querySelector<HTMLElement>(`[data-meld="${ids[0]}"]`);
      if (box && first) box.scrollTop = first.offsetTop - box.clientHeight / 3;
      if (jump) return;
      let i = 0;
      for (const id of ids)
        root.querySelectorAll(`[data-meld="${id}"] .jk-mini`).forEach((el) => {
          if (a.kind === 'add' && !a.cards.includes(Number((el as HTMLElement).dataset.card))) return;
          flyTo(seat, el, { delay: i++ * 40, duration: 460 });
        });
      if (a.kind === 'lay' && v.players.find((p) => p.id === a.by)?.laid && ids.length && seat) flyLabel('★', seat, seat);
      return;
    }
    if (jump) return;
    if (a.kind === 'draw') {
      if (a.by === you && v.drawn) flyTo(zone(a.from), root.querySelector(`[data-zone=hand] [data-card="${v.drawn.card}"]`), { duration: 420 });
      else if (a.card !== undefined) flyLabel(isJoker(a.card) ? '★' : rank(rankOf(a.card)) + SYMBOL[suitOf(a.card)], zone('pile'), seat, 'jk-fly' + (suitOf(a.card) % 2 ? ' is-red' : ''));
      else flyLabel('', zone('stock'), seat, 'jk-fly is-back');
    } else if (a.kind === 'discard') flyTo(seat, root.querySelector('[data-zone=pile] .jk-card'), { duration: 440 });
    else if (a.kind === 'trade' && seat) flyLabel(t('jokero.log.trade'), seat, seat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.seq]);

  const act = (a: MAction) => {
    send({ t: 'action', action: a });
    setSel([]);
    setTip(null);
  };
  const toggle = (c: number) => {
    if (!playing) return;
    setTip(null);
    // before the mission is down only one card can go (the discard), so a tap moves the choice
    setSel(sel.includes(c) ? sel.filter((x) => x !== c) : me?.laid ? [...sel, c] : [c]);
  };
  const locked = v.drawn?.from === 'pile' && v.hand.length > 1 ? v.drawn.card : null;
  const canDiscard = playing && sel.length === 1 && sel[0] !== locked;
  const discard = () => canDiscard && act({ t: 'discard', card: sel[0]! });
  const targets = useMemo(() => new Set(playing && me?.laid && sel.length ? v.melds.filter((m) => extend(m, sel)).map((m) => m.id) : []), [playing, me?.laid, sel, v.melds]);
  const isSet = playing && !!me?.laid && readSet(sel) !== null;
  // if every place for the chosen card is out of sight, bring one into view
  useEffect(() => {
    if (!targets.size) return;
    const hot = [...(rootRef.current?.querySelectorAll('.jk-meld.is-hot') ?? [])];
    const box = meldsRef.current!.getBoundingClientRect();
    const seen = hot.some((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= Math.max(64, box.top) && r.bottom <= Math.min(innerHeight, box.bottom);
    });
    if (!seen) hot[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [targets]);
  // cards that fit somewhere right now
  const useful = useMemo(() => new Set(playing && me?.laid ? v.hand.filter((c) => v.melds.some((m) => endsFor(m, c).length)) : []), [playing, me?.laid, handKey, v.melds]);

  const hint = () => {
    if (!mission || !me) return;
    const a = decide({ hand: v.hand, parts: mission.parts, laid: me.laid, melds: v.melds, pileTop: v.pileTop, drawn: v.drawn, step: v.step, canTrade: v.canTrade });
    setSel(a.t === 'discard' ? [a.card] : a.t === 'add' || a.t === 'set' ? a.cards : []);
    setTip({ text: t('jokero.hint.' + (a.t === 'draw' ? a.from : a.t)), zone: a.t === 'draw' ? a.from : undefined });
  };
  const addTo = (m: Meld, e: React.MouseEvent<HTMLElement>) => {
    if (!targets.has(m.id)) return;
    // a wild card can go at either end of a run: the half that was tapped decides
    const box = e.currentTarget.getBoundingClientRect();
    const end = e.detail > 0 && e.clientX < box.left + box.width / 2 ? 'lo' : 'hi';
    act({ t: 'add', meld: m.id, cards: sel, end });
  };

  const others = v.players.filter((p) => p.id !== you);
  // the seats read in turn order, starting after you
  const at = v.players.findIndex((p) => p.id === you);
  if (at >= 0) others.sort((a, b) => ((v.players.indexOf(a) - at + v.players.length) % v.players.length) - ((v.players.indexOf(b) - at + v.players.length) % v.players.length));
  const isBot = !!snap.players.find((p) => p.id === v.turn)?.bot;
  const status = over
    ? ''
    : drawing
      ? t('jokero.yourDraw')
      : playing
        ? ready
          ? t('jokero.ready')
          : t(me?.laid ? 'jokero.yourPlayLaid' : 'jokero.yourPlay')
        : v.turn
          ? t(isBot ? 'jokero.thinking' : 'jokero.theirTurn', { name: playerName(v.turn) })
          : '';

  const partText = (p: Part) => t('jokero.part.' + p.k, { n: String(p.n) });
  const Steps = ({ n }: { n: number }) => (
    <span className="jk-steps" aria-label={`${n} / ${v.goal}`}>
      {Array.from({ length: v.goal }, (_, i) => (
        <i key={i} className={i < n ? 'is-on' : ''} />
      ))}
    </span>
  );
  const owners = [...new Set(v.melds.map((m) => m.owner))];

  let feedback = tip?.text ?? '';
  if (!feedback && playing && sel.length) {
    if (sel.length === 1 && sel[0] === locked && !targets.size) feedback = t('jokero.err.sameCard');
    else if (me?.laid) feedback = targets.size ? t('jokero.tapMeld') : isSet ? '' : sel.length === 1 ? t('jokero.selNoFit') : t('jokero.selMany');
  }

  const tv = useTv();
  const banner = (
      <div key={status} className={'turn-banner jk-status' + (myTurn ? ' is-mine' : '')} data-testid="jstatus">
        {status}
      </div>
  );
  const table = (
      <div className={'jk-melds' + (v.melds.length ? '' : ' is-empty')} ref={meldsRef} data-testid="melds">
        {!v.melds.length && <p>{t('jokero.empty')}</p>}
        {owners.map((o) => (
          <section key={o} className="jk-owner">
            <h3>
              <Avatar name={playerName(o)} color={playerColor(o)} size={18} />
              {playerName(o)}
            </h3>
            <div className="jk-row">
              {v.melds
                .filter((m) => m.owner === o)
                .map((m) => {
                  const hot = targets.has(m.id);
                  const Tag = (hot ? 'button' : 'div') as 'button';
                  return (
                    <Tag key={m.id} className={'jk-meld' + (hot ? ' is-hot' : '')} {...(hot ? { type: 'button' as const, onClick: (e: React.MouseEvent<HTMLElement>) => addTo(m, e) } : {})} data-meld={m.id} data-testid={'meld-' + m.id}>
                      {m.cards.map((c, i) => (
                        <Mini key={c} c={c} as={runKind(m.k) ? rankAt(m.start + i) : m.k === 'set' ? m.start : undefined} />
                      ))}
                    </Tag>
                  );
                })}
            </div>
          </section>
        ))}
      </div>
  );
  const piles = (
      <div className={'jk-mid' + (me?.laid ? ' is-laid' : '')}>
        <div className="jk-piles">
          <button type="button" className={'jk-pile' + (drawing ? ' is-hot' : '') + (tip?.zone === 'stock' ? ' is-tip' : '')} disabled={!drawing} onClick={() => act({ t: 'draw', from: 'stock' })} data-testid="stock">
            <span className="jk-card jk-back" data-zone="stock">
              <Star />
            </span>
            <small>
              {t('jokero.stock')} · {v.stock}
            </small>
          </button>
          <button
            type="button"
            className={'jk-pile' + ((drawing && v.pileTop !== null) || canDiscard ? ' is-hot' : '') + (tip?.zone === 'pile' ? ' is-tip' : '')}
            disabled={!(drawing && v.pileTop !== null) && !canDiscard}
            onClick={() => (drawing ? act({ t: 'draw', from: 'pile' }) : discard())}
            data-testid="pile"
          >
            <span className="jk-pile-cards" data-zone="pile">
              {v.pileUnder !== null && (
                <span className="jk-under">
                  <Card c={v.pileUnder} />
                </span>
              )}
              {v.pileTop !== null ? <Card key={v.pileTop} c={v.pileTop} /> : <span className="jk-card jk-hole" />}
            </span>
            <small>{t('jokero.pile')}</small>
          </button>
        </div>

        {mission && me && (
          <div className={'jk-mission' + (me.laid ? ' is-done' : ready ? ' is-ready' : '')} data-testid="mission">
            <div className="jk-mission-head">
              <span>
                <small>{me.laid ? t('jokero.missionN', { n: String(me.done.length), goal: String(v.goal) }) : t('jokero.mission')}</small>
                <b>{t('jokero.m.' + mission.id)}</b>
              </span>
              {plan && <span className={'jk-need' + (plan.need === 0 ? ' is-ok' : '')}>{plan.need === 0 ? '✓' : t(plan.need === 1 ? 'jokero.need1' : 'jokero.needN', { n: String(plan.need) })}</span>}
            </div>
            {me.laid ? (
              <p className="jk-done">
                <b>★ {t('jokero.done')}</b> {t('jokero.doneHelp')}
              </p>
            ) : (
              mission.parts.map((p, i) => {
                const g = plan!.groups[i]!;
                return (
                  <div key={i} className="jk-part">
                    <span>{partText(p)}</span>
                    <div className="jk-slots">
                      {g.cards.map((c, k) => {
                        const pos = runKind(p.k) ? rankAt(g.start + k) : p.k === 'set' ? g.start : undefined;
                        return <Mini key={k} c={c} as={pos} mark={c !== null && v.drawn?.card === c} ghost={{ rank: pos, suit: p.k === 'line' || p.k === 'suit' ? g.tone : undefined, tint: p.k === 'tint' ? g.tone : undefined }} />;
                      })}
                    </div>
                  </div>
                );
              })
            )}
            {v.canTrade && (
              <button className="btn btn-ghost btn-small jk-trade" onClick={() => act({ t: 'trade' })} data-testid="jtrade">
                ↻ {t('jokero.trade')}
              </button>
            )}
          </div>
        )}
      </div>
  );

  return (
    <div className="jk" ref={rootRef}>
      {tv ? (
        <TvTable
          players={v.players.map((p) => ({
            id: p.id,
            name: playerName(p.id),
            color: playerColor(p.id),
            active: v.turn === p.id && !over,
            hot: p.cards <= 2,
            away: p.gone,
            beat: p.cards,
            big: <><MiniCard /> {p.cards}</>,
            under: <Steps n={p.done.length} />,
            flag: p.laid && '✓',
          }))}
        >
          <div className="jk-tv">
            {banner}
            {table}
            {piles}
          </div>
        </TvTable>
      ) : (
        <>
      {/* ---------- other players ---------- */}
      <div className={'jk-seats' + (others.length > 4 ? ' is-many' : '')} ref={seatsRef} data-count={others.length}>
        {others.map((p) => (
          <div key={p.id} className={'jk-seat' + (v.turn === p.id ? ' is-active' : '') + (p.laid ? ' is-laid' : '') + (p.gone ? ' is-gone' : '')} data-seat={p.id}>
            <Avatar name={playerName(p.id)} color={playerColor(p.id)} size={30} />
            <div className="jk-seat-body">
              <span className="jk-seat-top">
                <span className="jk-name">{playerName(p.id)}</span>
                <span className="jk-count" title={t('jokero.cards', { n: String(p.cards) })}>
                  <i />
                  {p.cards}
                </span>
              </span>
              <span className="jk-seat-top">
                <Steps n={p.done.length} />
                {p.laid && <span className="jk-ok">✓</span>}
              </span>
            </div>
          </div>
        ))}
      </div>

          {banner}
          {table}
          {piles}
        </>
      )}

      {/* ---------- me ---------- */}
      {me && (
        <div className={'jk-me' + (myTurn ? ' is-mine' : '')} data-seat={you}>
          <div className="jk-me-head">
            <Avatar name={playerName(you)} color={playerColor(you)} size={26} />
            <span className="jk-name">{playerName(you)}</span>
            <Steps n={me.done.length} />
            <button className="jk-sort" onClick={() => setBy(by === 'rank' ? 'suit' : 'rank')} data-testid="jsort">
              ⇅ {t(by === 'rank' ? 'jokero.sortRank' : 'jokero.sortSuit')}
            </button>
          </div>
          <div className="jk-hand" data-zone="hand" data-testid="hand">
            {hand.map((c) => (
              <Card
                key={c}
                c={c}
                state={(sel.includes(c) ? 'is-sel ' : '') + (v.drawn?.card === c ? 'is-drawn ' : '') + (inPlan.has(c) ? 'is-plan ' : '') + (useful.has(c) ? 'is-useful' : '')}
                onClick={() => toggle(c)}
                testId={'card-' + c}
              />
            ))}
          </div>
          <div className="jk-feedback" data-testid="feedback">
            {feedback}
          </div>
          <div className="jk-actions">
            {ready && (
              <button className="btn btn-gold jk-lay" onClick={() => act({ t: 'lay' })} data-testid="jlay">
                ★ {t('jokero.lay')}
              </button>
            )}
            {isSet && (
              <button className="btn btn-gold" onClick={() => act({ t: 'set', cards: sel })} data-testid="jset">
                {t('jokero.newSet')}
              </button>
            )}
            {playing && (
              <button className={'btn ' + (ready || isSet ? 'btn-ghost' : 'btn-gold')} disabled={!canDiscard} onClick={discard} data-testid="jdiscard">
                {t('jokero.discard')}
              </button>
            )}
            {myTurn && (
              <button className="btn btn-ghost btn-small" onClick={hint} data-testid="jhint">
                💡 {t('jokero.hint')}
              </button>
            )}
            {sel.length > 1 && (
              <button className="btn btn-ghost btn-small" onClick={() => setSel([])}>
                {t('jokero.clear')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ---------- end of a round ---------- */}
      {summary && !over && (
        <div className="modal-back sp-overlay" onClick={() => setSummary(null)}>
          <div className="modal sp-summary" onClick={(e) => e.stopPropagation()} data-testid="summary">
            <h2 className="modal-title">{t('jokero.round.title', { n: String(summary.round) })}</h2>
            <p className="jk-why">{summary.why === 'out' ? (summary.out === you ? t('jokero.round.youOut') : t('jokero.round.out', { name: playerName(summary.out ?? '') })) : t('jokero.round.' + summary.why)}</p>
            <ul className="jk-lines">
              {summary.lines
                .slice()
                .sort((a, b) => b.done - a.done)
                .map((l) => (
                  <li key={l.id} className={(l.id === you ? 'is-me ' : '') + (l.ok ? 'is-ok' : '')}>
                    <Avatar name={playerName(l.id)} color={playerColor(l.id)} size={26} />
                    <span className="jk-line-text">
                      <b>{playerName(l.id)}</b>
                      <small>{l.ok ? `${t('jokero.m.' + l.mission)} · ${t('jokero.round.ok')}` : t('jokero.round.no')}</small>
                    </span>
                    <Steps n={l.done} />
                  </li>
                ))}
            </ul>
            <button className="btn btn-gold" onClick={() => setSummary(null)} data-testid="summary-ok">
              {t('jokero.round.next')}
            </button>
          </div>
        </div>
      )}

      {/* ---------- first game: four quick tips ---------- */}
      {coach >= 0 && me && !over && !summary && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <div className="sp-coach-step">{coach + 1} / 4</div>
            <p className="sp-coach-text">{t('jokero.coach.' + (coach + 1))}</p>
            {coach === 2 && (
              <div className="jk-peek">
                <Card c={52} />
                <Card c={14} />
              </div>
            )}
            <button
              className="btn btn-gold"
              onClick={() => {
                if (coach < 3) return setCoach(coach + 1);
                try {
                  localStorage.setItem(COACH, '1');
                } catch {
                  /* private mode */
                }
                setCoach(-1);
              }}
              data-testid="coach-next"
            >
              {coach < 3 ? t('jokero.coach.next') : t('jokero.coach.go')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
