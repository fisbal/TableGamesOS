import { sfx } from '../../sound/sound';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { Ev, OAction, OView } from '../../../games/finalo/logic';
import { FOUR, PRISM, TWO, cardOf, colourOf, isPrism, kindOf } from '../../../games/finalo/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { flyLabel, flyTo } from '../../ui/fly';
import { MiniCard, TvTable, useTv, useTvClose } from '../../tv/table';
import { FCard, Mark } from './Card';
import { GOLD, boxOf, burst, fountain, jolt, paint, rays, shake, sign, slam, wave } from './fx';
import '../../finalo.css';

export function FinaloCover() {
  const cards = [cardOf(2, 7), cardOf(1, 11), cardOf(0, PRISM), cardOf(3, 4), cardOf(0, 12)];
  return (
    <div className="cover-finalo" aria-hidden>
      {cards.map((c, i) => (
        <span key={c} style={{ ['--i' as any]: i }}>
          <FCard c={c} />
        </span>
      ))}
    </div>
  );
}

const COACH = 'tgos.finalo.coach';
const order = (c: number) => (isPrism(c) ? 1000 + kindOf(c) : colourOf(c) * 100 + kindOf(c)) * 1000 + c;
/** A fixed small tilt per card, so the pile looks thrown but never jumps. */
const tilt = (c: number) => ((c * 47) % 25) - 12;

/** Cards per line of the hand, from the room there is. */
function useRoom() {
  const [w, setW] = useState(innerWidth);
  useEffect(() => {
    const f = () => setW(innerWidth);
    addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  return w < 600 ? 8 : w < 1000 ? 12 : 16;
}

/** The way play goes round. Everything lies on one ellipse, written once: the line, the eight dashes that light up one after the other, and
 *  the two arrows (in per cent of the same box, so that they cannot leave the line whatever its size). Only `opacity` moves: a dash that runs
 *  along the line would have the whole table painted again sixty times a second, too much for a TV stick. */
const OVAL = { cx: 50, cy: 50, rx: 49.4, ry: 48.6 };
const onOval = (deg: number) => [OVAL.cx + OVAL.rx * Math.cos((deg * Math.PI) / 180), OVAL.cy + OVAL.ry * Math.sin((deg * Math.PI) / 180)] as const;
const DASHES = Array.from({ length: 8 }, (_, i) => {
  const at = i * 45 + 22.5, [x1, y1] = onOval(at - 14), [x2, y2] = onOval(at + 14);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${OVAL.rx} ${OVAL.ry} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
});
function Ring({ back }: { back: boolean }) {
  return (
    <span className={'fo-ring' + (back ? ' is-back' : '')} aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <ellipse {...OVAL} className="fo-ring-line" />
        {DASHES.map((d, i) => (
          <path key={i} d={d} className="fo-ring-run" style={{ ['--i' as any]: i }} />
        ))}
      </svg>
      {[-90, 90].map((deg) => (
        <i key={deg} style={{ left: onOval(deg)[0] + '%', top: onOval(deg)[1] + '%', ['--turn' as any]: deg < 0 ? '0deg' : '180deg' }}>
          <svg viewBox="0 0 24 24">
            <path d="M5 4.5 20.5 12 5 19.5 8.5 12Z" />
          </svg>
        </i>
      ))}
    </span>
  );
}

export function FinaloBoard({ snap, send, playerName: fullName, playerColor }: BoardProps) {
  const { t } = useI18n();
  // robots already have a robot face: no need for the emoji as well
  const playerName = (id: string) => fullName(id).replace(/^🤖\s*/, '');
  const cardsText = (n: number) => t(n === 1 ? 'finalo.card1' : 'finalo.cards', { n });
  const isBotId = (id: string) => !!snap.players.find((p) => p.id === id)?.bot;
  const face = (id: string) => (isBotId(id) ? '🤖' : fullName(id));
  const v = snap.view as OView;
  const you = snap.you;
  const me = v.players.find((p) => p.id === you);
  const over = snap.status === 'ended';
  const myTurn = v.turn === you && !over;
  const can = useMemo(() => new Set(v.can), [v.can]);
  const perRow = useRoom();

  const [ask, setAsk] = useState<{ card: number; what: 'colour' | 'target' } | null>(null);
  const [armed, setArmed] = useState(false);
  const [note, setNote] = useState<{ card: number; text: string } | null>(null);
  const [say, setSay] = useState<{ key: number; text: string; tone: string } | null>(null);
  const [summary, setSummary] = useState<OView['lastRound']>(null);
  const [coach, setCoach] = useState(() => {
    try {
      return localStorage.getItem(COACH) ? -1 : 0;
    } catch {
      return -1;
    }
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const tv = useTv();

  const hand = useMemo(() => v.hand.slice().sort((a, b) => order(a) - order(b)), [v.hand.join()]);
  const rows = useMemo(() => {
    const n = Math.max(1, Math.ceil(hand.length / perRow));
    const size = Math.ceil(hand.length / n);
    return Array.from({ length: n }, (_, i) => hand.slice(i * size, (i + 1) * size));
  }, [hand, perRow]);

  useEffect(() => {
    setNote(null);
    setAsk((a) => (a && can.has(a.card) ? a : null));
    if (!myTurn || v.hand.length !== 2) setArmed(false);
  }, [v.seq]);

  // while the round result is open the table stays quiet behind it
  const reading = useRef(false);
  const seenRound = useRef(v.lastRound?.round ?? 0);
  useEffect(() => {
    if (v.lastRound && v.lastRound.round > seenRound.current) {
      seenRound.current = v.lastRound.round;
      reading.current = true;
      setSay(null);
      setSummary(v.lastRound);
    }
  }, [v.lastRound?.round]);
  const closeSummary = () => {
    reading.current = false;
    setSummary(null);
  };
  useTvClose(summary, closeSummary, snap.rev);

  /* ---------- show every move: where it comes from, where it goes, what it does ---------- */
  const seen = useRef({ seq: v.seq, hand: v.hand });
  useLayoutEffect(() => {
    const root = rootRef.current;
    const old = seen.current;
    seen.current = { seq: v.seq, hand: v.hand };
    if (!root || v.seq !== old.seq + 1 || reading.current) return;
    const seat = (id: string) => (id === you ? root.querySelector('[data-zone=hand]') : root.querySelector(`[data-seat="${id}"]`));
    const deck = root.querySelector('[data-zone=deck]');
    const newRound = v.ev.some((e) => e.k === 'round') && !v.winner;
    let wait = 0;
    let line: { text: string; tone: string } | null = null;
    const tell = (text: string, tone = '') => (line = { text, tone });
    for (const e of v.ev as Ev[]) {
      switch (e.k) {
        case 'play':
          if (!newRound) flyTo(seat(e.by), root.querySelector(`[data-zone=pile] [data-card="${e.card}"]`), { duration: 460 });
          wait = 300;
          {
            const k = kindOf(e.card);
            const pile = boxOf(root.querySelector('[data-zone=pile]'));
            const main = paint(e.colour)[0]!;
            const heavy = k === FOUR ? 2 : k === TWO || k === PRISM ? 1 : 0;
            burst(pile, paint(isPrism(e.card) ? -1 : e.colour), [16, 40, 80][heavy], [0.8, 1.15, 1.7][heavy], 380);
            wave(pile, main, 1 + heavy * 0.8, 380);
            if (isPrism(e.card)) [0, 1, 2, 3].forEach((c) => wave(pile, paint(c)[0]!, 2.8, 430 + c * 90));
            if (k === TWO || k === FOUR) {
              slam(k === FOUR ? '+4' : '+2', boxOf(root.querySelector('.fo-table')), main, 380);
              shake(root, k === FOUR ? 1.5 : 0.7, 620);
              wait = 900;
            }
          }
          if (isPrism(e.card)) tell(t('finalo.say.colour', { c: t('finalo.c.' + e.colour) }), 'c' + e.colour);
          break;
        case 'draw':
          if (newRound) break;
          if (e.by === you) {
            const fresh = v.hand.filter((c) => !old.hand.includes(c));
            fresh.forEach((c, i) => flyTo(deck, root.querySelector(`[data-zone=hand] [data-card="${c}"]`), { delay: wait + i * 90, duration: 440 }));
          } else for (let i = 0; i < Math.min(e.n, 6); i++) setTimeout(() => flyLabel('', deck, seat(e.by), 'fo-fly'), wait + i * 110);
          if (e.n > 1) for (let i = 0; i < Math.min(e.n, 6); i++) jolt(e.by === you ? root.querySelector('.fo-me') : seat(e.by), wait + 420 + i * 110);
          if (e.n > 1 && !line) tell(t('finalo.say.draw', { name: playerName(e.by), n: e.n }), 'bad');
          break;
        case 'pause':
          sign('pause', boxOf(e.who === you ? root.querySelector('.fo-hand') : seat(e.who)), 1, 380);
          tell(t('finalo.say.pause', { name: playerName(e.who) }));
          break;
        case 'turn':
          sign('turn', boxOf(root.querySelector('.fo-table')), v.dir, 330);
          tell(t('finalo.say.turn'));
          break;
        case 'call': {
          const b = boxOf(e.by === you ? root.querySelector('.fo-me-head') : seat(e.by));
          rays(b);
          sfx('great', { vol: 0.8 });
          burst(b, GOLD, 70, 1.5, 120);
          tell(t('finalo.say.call', { name: playerName(e.by) }), 'gold');
          break;
        }
        case 'caught':
          sfx('bad', { wait: 120 });
          shake(root, 0.8);
          burst(boxOf(e.who === you ? root.querySelector('.fo-me-head') : seat(e.who)), ['#ff8d7d', '#ffd9d2'], 40, 1.2);
          tell(t('finalo.say.caught', { name: playerName(e.who) }), 'bad');
          break;
        case 'doubt':
          sfx('slam');
          shake(root, 1.2);
          burst(boxOf(root.querySelector('.fo-table')), e.ok ? ['#ff8d7d', '#ffd9d2', '#fff'] : GOLD, 60, 1.6);
          wait = 500;
          tell(t(e.ok ? 'finalo.say.doubt.ok' : 'finalo.say.doubt.no', { name: playerName(e.ok ? e.who : e.by), n: e.n }), 'bad');
          break;
        case 'swap': {
          tell(t('finalo.say.swap', { a: playerName(e.by), b: playerName(e.who) }), 'gold');
          const [a, b] = [seat(e.by), seat(e.who)];
          for (let i = 0; i < 3; i++) setTimeout(() => (flyLabel('', a, b, 'fo-fly'), flyLabel('', b, a, 'fo-fly')), wait + i * 90);
          break;
        }
        case 'round':
          fountain({ x: innerWidth / 2, y: innerHeight * 0.75, w: 10, h: 10 }, [...paint(-1), ...GOLD], 150);
          break;
        case 'rotate':
          sign('turn', boxOf(root.querySelector('.fo-table')), v.dir, 330);
          tell(t('finalo.say.rotate'), 'gold');
          v.players.forEach((p, i) => setTimeout(() => flyLabel('', seat(p.id), seat(v.players[(i + v.dir + v.players.length) % v.players.length]!.id), 'fo-fly'), wait));
          break;
      }
    }
    if (line && !newRound) setSay({ key: v.seq, ...(line as { text: string; tone: string }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.seq]);
  // the deal: cards fly out to your hand and to every seat
  const dealt = useRef(v.seq > 1 ? v.round : 0);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || dealt.current === v.round || reading.current || coach >= 0 || over) return;
    dealt.current = v.round;
    const deck = root.querySelector('[data-zone=deck]');
    root.querySelectorAll('[data-zone=hand] .fo-card').forEach((el, i) => flyTo(deck, el, { delay: i * 75, duration: 480, spin: 200 }));
    sfx('deal');
    const seats = [...root.querySelectorAll('[data-seat]')];
    for (let i = 0; i < 3; i++) seats.forEach((el, k) => setTimeout(() => flyLabel('', deck, el, 'fo-fly'), i * 180 + k * 45));
  }, [v.round, summary, coach]);
  useEffect(() => {
    if (!say) return;
    const id = setTimeout(() => setSay(null), 1900);
    return () => clearTimeout(id);
  }, [say]);

  const act = (a: OAction) => {
    send({ t: 'action', action: a });
    setAsk(null);
  };
  const others = v.players.filter((p) => p.id !== you);
  const mine = v.players.findIndex((p) => p.id === you);
  const n = v.players.length;
  // seats read in turn order, starting after you
  if (mine >= 0) others.sort((a, b) => ((v.players.indexOf(a) - mine + n) % n) - ((v.players.indexOf(b) - mine + n) % n));

  const play = (card: number, extra: { colour?: number; target?: string } = {}) => {
    if (!myTurn) return;
    if (!can.has(card)) {
      setNote({ card, text: t(v.step === 'answer' ? 'finalo.err.answer' : v.step === 'drawn' ? 'finalo.err.drawn' : 'finalo.err.match') });
      return;
    }
    if (isPrism(card) && extra.colour === undefined) return setAsk({ card, what: 'colour' });
    if (v.rules.seven && kindOf(card) === 7 && v.hand.length > 1 && !extra.target) {
      if (others.length === 1) extra = { target: others[0]!.id };
      else return setAsk({ card, what: 'target' });
    }
    act({ t: 'play', card, ...extra, call: armed || undefined });
    setArmed(false);
  };

  const isBot = isBotId(v.turn);
  const status = over
    ? ''
    : !myTurn
      ? t(isBot ? 'finalo.thinking' : 'finalo.theirTurn', { name: playerName(v.turn) })
      : v.step === 'drawn'
        ? t('finalo.yourDrawn')
        : v.step === 'answer'
          ? t('finalo.yourAnswer', { name: playerName(v.pending!.by), n: v.pending!.n })
          : t('finalo.yourTurn');
  const help = note
    ? note.text
    : !myTurn
      ? ''
      : v.step === 'answer'
        ? v.can.length
          ? t('finalo.stackHelp')
          : v.pending!.canDoubt
            ? t('finalo.doubtHelp', { n: v.pending!.n + 2 })
            : ''
        : v.step === 'play'
          ? t(v.can.length ? 'finalo.tapGlow' : 'finalo.noMatch')
          : '';

  const top = v.pile[v.pile.length - 1]!;
  const canDraw = myTurn && v.step === 'play';
  // the call button: ahead of the second-to-last card, or in the short moment after it
  const late = v.open === you;
  const early = myTurn && v.hand.length === 2 && v.can.length > 0;
  const forgot = v.open && v.open !== you && me ? v.open : null;

  const arena = (
    <div className="fo-arena">
      <div key={status} className={'turn-banner fo-status' + (myTurn ? ' is-mine' : '')} data-testid="fstatus" role="status">
        {status}
      </div>
      <div className="fo-table">
        <Ring back={v.dir === -1} />
        <button type="button" className={'fo-deck' + (canDraw ? ' is-on' : '') + (canDraw && !v.can.length ? ' is-hot' : '')} disabled={!canDraw} onClick={() => act({ t: 'draw' })} data-testid="fdraw">
          <span data-zone="deck">
            <FCard c="back" />
          </span>
          <small>
            {t('finalo.deck')} · {v.deck}
          </small>
        </button>
        <div className="fo-pilebox">
          <div className="fo-pile" data-zone="pile" data-testid="fpile" data-top={top}>
            {v.pile.map((c, i) => (
              <span key={c} style={{ transform: `rotate(${i === v.pile.length - 1 ? tilt(c) / 3 : tilt(c)}deg)` }}>
                <FCard c={c} />
              </span>
            ))}
          </div>
          <span className="fo-colour" key={v.colour} data-testid="fcolour" data-colour={v.colour}>
            <Mark c={v.colour} />
            {t('finalo.c.' + v.colour)}
          </span>
        </div>
        {say && (
          <div key={say.key} className={'fo-say is-' + (say.tone || 'plain')} data-testid="fsay">
            {say.text}
          </div>
        )}
      </div>
      {forgot && !over && (
        <button className="btn fo-catch" onClick={() => act({ t: 'catch' })} data-testid="fcatch">
          {t('finalo.catch', { name: playerName(forgot) })}
        </button>
      )}
    </div>
  );

  return (
    <div className={'fo fo-now' + v.colour} ref={rootRef}>
      {/* ---------- other players ---------- */}
      {tv ? (
        <TvTable
          players={v.players.map((p) => ({
            id: p.id,
            name: playerName(p.id),
            color: playerColor(p.id),
            active: v.turn === p.id && !over,
            hot: p.cards === 1,
            beat: p.cards,
            big: <><MiniCard /> {p.cards}</>,
            small: v.goal > 0 && t('finalo.points', { n: p.score }),
            flag: p.called && t('finalo.call'),
          }))}
        >
          {arena}
        </TvTable>
      ) : (
        <div className="fo-seats" data-count={others.length}>
          {others.map((p) => (
            <div key={p.id} className={'fo-seat' + (v.turn === p.id && !over ? ' is-active' : '') + (p.cards === 1 ? ' is-last' : '')} data-seat={p.id}>
              <Avatar name={face(p.id)} color={playerColor(p.id)} size={34} />
              <div className="fo-seat-body">
                <span className="fo-name">{playerName(p.id)}</span>
                <span className="fo-seat-line">
                  <span className="fo-minis" aria-hidden>
                    {Array.from({ length: Math.min(p.cards, 7) }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                  <b key={p.cards} title={cardsText(p.cards)}>
                    {p.cards}
                  </b>
                  {v.goal > 0 && <small>{t('finalo.points', { n: p.score })}</small>}
                </span>
              </div>
              {p.called && <span className="fo-called">{t('finalo.call')}</span>}
            </div>
          ))}
        </div>
      )}
      {!tv && arena}

      {/* ---------- me ---------- */}
      {me && (
        <div className={'fo-me' + (myTurn ? ' is-mine' : '')}>
          <div className="fo-me-head">
            <Avatar name={face(you)} color={playerColor(you)} size={28} />
            <span className="fo-name">{playerName(you)}</span>
            <small>
              {cardsText(me.cards)}
              {v.goal > 0 && ` · ${t('finalo.points', { n: me.score })} / ${v.goal}`}
            </small>
            {me.called && <span className="fo-called">{t('finalo.call')}</span>}
          </div>
          <div className="fo-hand" data-zone="hand" data-testid="hand">
            {rows.map((r, k) => (
              <div key={k} className="fo-row" style={{ ['--k' as any]: Math.max(2, r.length) }}>
                {r.map((c) => (
                  <FCard
                    key={c}
                    c={c}
                    state={(myTurn ? (can.has(c) ? 'is-can ' : 'is-no ') : '') + (note?.card === c ? 'is-shake ' : '') + (ask?.card === c ? 'is-asked' : '')}
                    onClick={() => play(c)}
                    testId={'card-' + c}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="fo-help" data-testid="fhelp">
            {help}
          </div>
          <div className="fo-actions">
            {(early || late) && (
              <button className={'fo-callbtn' + (late ? ' is-late' : '') + (armed ? ' is-armed' : '')} onClick={() => (late ? act({ t: 'call' }) : setArmed(!armed))} aria-pressed={armed} data-testid="fcall">
                {armed && !late ? '✓ ' : ''}
                {t('finalo.call')}
              </button>
            )}
            {myTurn && v.step === 'drawn' && (
              <>
                <button className="btn btn-gold" onClick={() => play(v.drawn!)} data-testid="fplaydrawn">
                  ▶ {t('finalo.playIt')}
                </button>
                <button className="btn btn-ghost" onClick={() => act({ t: 'keep' })} data-testid="fkeep">
                  {t('finalo.keep')}
                </button>
              </>
            )}
            {myTurn && v.step === 'answer' && (
              <>
                <button className="btn btn-gold" onClick={() => act({ t: 'take' })} data-testid="ftake">
                  {t('finalo.take', { n: v.pending!.n })}
                </button>
                {v.pending!.canDoubt && (
                  <button className="btn fo-doubt" onClick={() => act({ t: 'doubt' })} data-testid="fdoubt">
                    {t('finalo.doubt')}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------- a colour, or someone to swap with ---------- */}
      {ask && (
        <div className="modal-back sp-overlay" onClick={() => setAsk(null)}>
          <div className="modal fo-ask" role="dialog" aria-modal onClick={(e) => e.stopPropagation()} data-testid="fask">
            <h2 className="modal-title">{t(ask.what === 'colour' ? 'finalo.pick' : 'finalo.swap')}</h2>
            {ask.what === 'colour' ? (
              <div className="fo-colours">
                {[0, 1, 2, 3].map((c) => (
                  <button key={c} type="button" className={'fo-pick fo-c' + c} onClick={() => play(ask.card, { colour: c })} data-testid={'pick-' + c}>
                    <Mark c={c} />
                    <span>{t('finalo.c.' + c)}</span>
                    <small>{v.hand.filter((x) => colourOf(x) === c).length || '–'}</small>
                  </button>
                ))}
              </div>
            ) : (
              <div className="fo-targets">
                {others.map((p) => (
                  <button key={p.id} type="button" className="btn" onClick={() => play(ask.card, { target: p.id })} data-testid="swap-with">
                    <Avatar name={face(p.id)} color={playerColor(p.id)} size={28} />
                    <span>{playerName(p.id)}</span>
                    <small>{cardsText(p.cards)}</small>
                  </button>
                ))}
              </div>
            )}
            <button className="btn btn-ghost btn-small" onClick={() => setAsk(null)}>
              {t('finalo.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* ---------- end of a round ---------- */}
      {summary && !over && (
        <div className="modal-back sp-overlay" onClick={closeSummary}>
          <div className="modal sp-summary" onClick={(e) => e.stopPropagation()} data-testid="summary">
            <h2 className="modal-title">{t('finalo.sum.title', { n: summary.round })}</h2>
            <p className="fo-why">{summary.winner === you ? t('finalo.sum.you', { n: summary.points }) : t('finalo.sum.they', { name: playerName(summary.winner), n: summary.points })}</p>
            <ul className="fo-lines">
              {summary.lines
                .slice()
                .sort((a, b) => b.score - a.score)
                .map((l) => (
                  <li key={l.id} className={(l.id === you ? 'is-me ' : '') + (l.id === summary.winner ? 'is-win' : '')}>
                    <Avatar name={face(l.id)} color={playerColor(l.id)} size={26} />
                    <span className="fo-line-body">
                      <b>{playerName(l.id)}</b>
                      <span className="fo-left">
                        {l.left.length === 0 && <small>{t('finalo.sum.out')}</small>}
                        {l.left.slice(0, 10).map((c) => (
                          <FCard key={c} c={c} />
                        ))}
                        {l.left.length > 10 && <small>+{l.left.length - 10}</small>}
                      </span>
                    </span>
                    <strong>{l.score}</strong>
                  </li>
                ))}
            </ul>
            <p className="muted small">{t('finalo.sum.goal', { n: v.goal })}</p>
            <button className="btn btn-gold" onClick={closeSummary} data-testid="summary-ok">
              {t('finalo.sum.next')}
            </button>
          </div>
        </div>
      )}

      {/* ---------- first game: three quick tips ---------- */}
      {coach >= 0 && me && !over && !summary && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <div className="sp-coach-step">{coach + 1} / 3</div>
            <div className="fo-peek">
              {(coach === 0 ? [cardOf(2, 5), cardOf(2, 8), cardOf(0, 5)] : coach === 1 ? ['back' as const, cardOf(0, PRISM), cardOf(0, FOUR)] : [cardOf(3, 1)]).map((c, i) => (
                <FCard key={i} c={c} />
              ))}
              {coach === 2 && <span className="fo-callbtn is-late">{t('finalo.call')}</span>}
            </div>
            <p className="sp-coach-text">{t('finalo.coach.' + (coach + 1))}</p>
            <button
              className="btn btn-gold"
              onClick={() => {
                if (coach < 2) return setCoach(coach + 1);
                try {
                  localStorage.setItem(COACH, '1');
                } catch {
                  /* private mode */
                }
                setCoach(-1);
              }}
              data-testid="coach-next"
            >
              {t(coach < 2 ? 'finalo.coach.next' : 'finalo.coach.go')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
