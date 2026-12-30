import { sfx } from '../../sound/sound';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { Card, LAction, LView, Stage, Win } from '../../../games/loto/logic';
import { LAST, PACE, SHOW_MS, missing, numbersOf } from '../../../games/loto/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { SpeechButton } from '../../ui/Brag';
import { speak } from '../../ui/speech';
import { GOLD, boxOf, burst, fountain, rays, shake, wave } from '../finalo/fx';
import '../../finalo.css';
import '../../loto.css';

/** Upside down these read as another number: the old barrels underline them. */
const UNDERLINED = new Set([6, 9, 66, 68, 86, 89]);
const GLASS = ['#d8283c', '#2a5fe0', '#189a4a'];
const COACH = 'tgos.loto.coach';
/** The barrel rolls out of the bag before its number can be read. */
const ROLL_MS = 750;
/** A number you forgot blinks once so many others have come out. */
const FORGOT = 3;

/** A wooden barrel with its number burnt into the top. */
export function Keg({ n, className = '' }: { n: number; className?: string }) {
  return (
    <span className={'lo-keg ' + className}>
      <b className={UNDERLINED.has(n) ? 'is-under' : ''}>{n}</b>
    </span>
  );
}

export function LotoCover() {
  return (
    <div className="cover-loto" aria-hidden>
      <span className="lo-bagpic" />
      {[7, 90, 22].map((n, i) => (
        <span key={n} className="cover-keg" style={{ ['--i' as any]: i }}>
          <Keg n={n} />
        </span>
      ))}
    </div>
  );
}

/** The live checks play faster than people do. */
const testPace = () => {
  try {
    return Number(localStorage.getItem('tgos.lotoms')) || 0;
  } catch {
    return 0;
  }
};

/** The host's device draws the numbers at the pace chosen; when the bag goes round, it only closes a won prize. */
function useCaller(v: LView, snap: BoardProps['snap'], send: BoardProps['send']) {
  const mine = v.caller === snap.you && v.phase === 'play' && snap.status === 'playing';
  const won = v.claims.length > 0;
  // robots get to look at their cards before the next number
  const busy = snap.activePlayers.some((id) => id !== v.caller && snap.players.find((p) => p.id === id)?.bot);
  const since = useRef({ key: '', at: 0 });
  const key = `${v.round}.${v.drawn.length}.${won}`;
  if (since.current.key !== key) since.current = { key, at: performance.now() };
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
    if (!mine || v.paused || busy) return;
    const pace = testPace() || (PACE[v.pace] ?? 5.5) * 1000;
    const full = won ? SHOW_MS : v.drawn.length ? pace : 2200;
    const id = setTimeout(
      () => {
        if (v.turns && !won) setOpen(true);
        else send({ t: 'action', action: { t: 'draw', n: v.drawn.length } });
      },
      Math.max(won ? 2500 : 900, full - (performance.now() - since.current.at)),
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mine, v.paused, busy]);
  return open;
}

/** One card. `has` = numbers covered; without `onTap` it is only a picture. */
function CardGrid({ card, has, tone, lit, blink, bad, onTap, label }: { card: Card; has: (n: number) => boolean; tone: number; lit?: number[]; blink?: (n: number) => boolean; bad?: number | null; onTap?(n: number, el: HTMLElement): void; label?: string }) {
  return (
    <div className={'lo-grid is-t' + tone} role="group" aria-label={label}>
      {card.map((row, r) =>
        row.map((n, c) => {
          const cls = 'lo-cell' + (lit?.includes(r) ? ' is-lit' : '');
          if (!n) return <span key={r + '-' + c} className={cls + ' is-blank'} aria-hidden />;
          const on = has(n);
          const inside = (
            <>
              {on && <i className="lo-token" />}
              <b>{n}</b>
            </>
          );
          return onTap ? (
            <button key={r + '-' + c} type="button" className={cls + (on ? ' is-on' : '') + (blink?.(n) ? ' is-blink' : '') + (bad === n ? ' is-bad' : '')} aria-pressed={on} onClick={(e) => onTap(n, e.currentTarget)} data-n={n}>
              {inside}
            </button>
          ) : (
            <span key={r + '-' + c} className={cls + (on ? ' is-on' : '')}>
              {inside}
            </span>
          );
        }),
      )}
    </div>
  );
}

function AllNumbers({ drawn }: { drawn: number[] }) {
  const out = new Set(drawn);
  const last = drawn.at(-1);
  return (
    <div className="lo-all">
      {Array.from({ length: LAST }, (_, i) => i + 1).map((n) => (
        <span key={n} className={(out.has(n) ? 'is-out' : '') + (n === last ? ' is-last' : '')}>
          {n}
        </span>
      ))}
    </div>
  );
}

export function LotoBoard({ snap, send, playerName: fullName, playerColor }: BoardProps) {
  const { t, lang } = useI18n();
  const playerName = (id: string) => fullName(id).replace(/^🤖\s*/, '');
  const v = snap.view as LView;
  const you = snap.you;
  const me = v.players.find((p) => p.id === you);
  const over = snap.status === 'ended';
  const act = (a: LAction) => send({ t: 'action', action: a });
  const mayDraw = useCaller(v, snap, send);
  const marks = useMemo(() => new Set(v.marks), [v.marks]);
  const has = (n: number) => marks.has(n);
  const stage = v.stages[v.at]!;
  const last = v.drawn.at(-1);
  const playing = v.phase === 'play' && !over;
  const others = v.players.filter((p) => p.id !== you);
  const rootRef = useRef<HTMLDivElement>(null);

  const [bad, setBad] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [coach, setCoach] = useState(() => {
    try {
      return localStorage.getItem(COACH) ? -1 : 0;
    } catch {
      return -1;
    }
  });

  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => (setNote(''), setBad(null)), 2200);
    return () => clearTimeout(id);
  }, [note, bad]);

  // the barrel rolls first, then its number is seen and heard
  const [shown, setShown] = useState(v.drawn.length);
  useEffect(() => {
    if (shown === v.drawn.length) return;
    if (v.drawn.length < shown) return setShown(v.drawn.length);
    sfx('barrel');
    const id = setTimeout(() => {
      setShown(v.drawn.length);
      const n = v.drawn.at(-1)!;
      speak(`${n}. ${t('loto.call.' + n)}`, lang, true, 1);
    }, ROLL_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.drawn.length]);
  const rolling = v.drawn.length > shown;

  /* ---------- a prize is won: light and paper for the whole table ---------- */
  const seen = useRef(v.seq);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const old = seen.current;
    seen.current = v.seq;
    if (!root || v.seq !== old + 1) return;
    for (const e of v.ev) {
      if (e.k !== 'win') continue;
      const mine = e.win.id === you;
      const box = boxOf(mine ? root.querySelector('.lo-stage') : root.querySelector(`[data-seat="${e.win.id}"]`));
      sfx('great');
      rays(box);
      wave(box, '#f6dc86', 1.4, 100);
      burst(box, GOLD, 60, 1.3, 120);
      if (mine || e.win.stage === 3) fountain({ x: innerWidth / 2, y: innerHeight * 0.8, w: 10, h: 10 }, [...GOLD, ...GLASS, '#ffffff'], e.win.stage === 3 ? 170 : 100);
      if (e.win.stage === 3) shake(root, 0.7, 150);
      if (v.claims[0] === e.win.id) speak(t('loto.shout.' + e.win.stage), lang, true, 1.1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.seq]);

  const tap = (n: number, el: HTMLElement) => {
    if (!playing || marks.has(n)) return;
    // the number is still rolling: nobody can have read it
    if (!v.drawn.slice(0, shown).includes(n)) {
      sfx('no', { mine: true });
      setBad(n);
      setNote(t('loto.notCalled', { n }));
      navigator.vibrate?.(40);
      return;
    }
    burst(boxOf(el), ['#fff6da', '#ffffff', '#f6dc86'], 9, 0.45);
    sfx('token', { mine: true });
    act({ t: 'mark', n });
  };

  const forgot = useMemo(() => new Set(v.drawn.slice(0, Math.max(0, v.drawn.length - FORGOT)).filter((n) => !v.marks.includes(n))), [v.drawn, v.marks]);
  /** the last number needed, when one is enough */
  const wanted = useMemo(() => {
    const set = new Set<number>();
    if (me?.left !== 1) return [];
    for (const c of v.cards)
      for (const n of numbersOf(c)) if (!marks.has(n) && missing(c, (x) => x === n || marks.has(x), stage) === 0) set.add(n);
    return [...set].sort((a, b) => a - b);
  }, [me?.left, v.cards, marks, stage]);

  const wins = v.wins.filter((w) => v.claims.includes(w.id) && w.stage === stage);
  const waiting = v.players.filter((p) => !p.ready);
  const mineToDraw = v.turns && v.caller === you && playing && !wins.length;

  return (
    <div className={'lo lo-n' + v.cards.length + (v.phase === 'ready' ? ' is-ready' : '')} ref={rootRef}>
      {/* ---------- other players ---------- */}
      <div className="lo-seats" data-count={others.length}>
        {others.map((p) => (
          <div key={p.id} className={'lo-seat' + (playing && p.left === 1 && !p.claimed ? ' is-hot' : '') + (p.claimed ? ' is-win' : '') + (v.turns && playing && v.caller === p.id ? ' is-active' : '')} data-seat={p.id}>
            <Avatar name={fullName(p.id)} color={playerColor(p.id)} size={32} />
            <span className="lo-seat-body">
              <span className="lo-name">{playerName(p.id)}</span>
              <small className="lo-long">{v.phase === 'ready' ? (p.ready ? '✓ ' + t('loto.isReady') : '…') : p.claimed ? t('loto.shout.' + stage) : p.left === 1 ? t('loto.needOne') : t('loto.missing', { n: p.left })}</small>
              <small className="lo-short" aria-hidden>
                {v.phase === 'ready' ? (p.ready ? '✓' : '…') : p.claimed ? '★' : p.left}
                {playing && !p.claimed && <i className="lo-token" />}
              </small>
            </span>
            <b className="lo-score" key={p.score}>
              {p.score}
            </b>
          </div>
        ))}
      </div>

      {/* ---------- bag, number, prizes ---------- */}
      <div className="lo-top">
        <aside className="lo-side lo-side-all">
          <h3>{t('loto.called', { n: v.drawn.length })}</h3>
          <AllNumbers drawn={v.drawn.slice(0, shown)} />
        </aside>

        <section className={'lo-stage' + (wins.length ? ' is-won' : '')}>
          {wins.length > 0 ? (
            <WinShow wins={wins} you={you} name={playerName} full={fullName} color={playerColor} />
          ) : (
            <>
              <button type="button" className={'lo-bag' + (mineToDraw && mayDraw ? ' is-on' : '')} key={'bag' + v.drawn.length} disabled={!mineToDraw || !mayDraw} onClick={() => act({ t: 'draw', n: v.drawn.length })} aria-label={t('loto.drawIt')} data-testid="lbag">
                <span className="lo-bagpic" />
              </button>
              <div className="lo-now">
                <div className="lo-spot">
                  {rolling && <span className="lo-roll" key={'r' + v.drawn.length} aria-hidden />}
                  {!rolling && last !== undefined && <Keg key={last} n={last} className="is-big" />}
                </div>
                <div className="lo-say" role="status" aria-live="polite" data-testid="lsay" data-last={rolling ? '' : last}>
                  {v.phase === 'ready' ? (
                    <strong>{t(me ? 'loto.choose' : 'loto.choosing')}</strong>
                  ) : last === undefined ? (
                    <em>{t(mineToDraw ? 'loto.youDraw' : 'loto.begins')}</em>
                  ) : rolling ? (
                    <em>…</em>
                  ) : (
                    <em key={last}>{t('loto.call.' + last)}</em>
                  )}
                  {v.phase === 'ready' && me && <span>{t('loto.chooseHelp')}</span>}
                  {playing && v.turns && !rolling && last !== undefined && <span>{v.caller === you ? t('loto.youDraw') : t('loto.theyDraw', { name: playerName(v.caller) })}</span>}
                </div>
                {playing && !v.turns && !v.paused && last !== undefined && <i className="lo-time" key={'t' + v.drawn.length} style={{ animationDuration: (PACE[v.pace] ?? 5.5) + 's' }} aria-hidden />}
              </div>
              {v.drawn.length > 1 && (
                <div className="lo-rail" aria-hidden>
                  {v.drawn
                    .slice(0, rolling ? shown : -1)
                    .slice(-6)
                    .reverse()
                    .map((n) => (
                      <Keg key={n} n={n} />
                    ))}
                </div>
              )}
            </>
          )}
        </section>

        <aside className="lo-side lo-prizes">
          {v.rounds > 1 && <h3>{t('loto.round', { n: v.round, of: v.rounds })}</h3>}
          <ol>
            {v.stages.map((s, i) => {
              const by = v.wins.filter((w) => w.stage === s);
              return (
                <li key={s} className={(i === v.at && playing ? 'is-now ' : '') + (by.length ? 'is-done' : '')}>
                  <PrizeMark stage={s} />
                  <span>
                    <b>{t('loto.stage.' + s)}</b>
                    <small>{t('loto.points', { n: s === 1 ? 10 : s === 2 ? 20 : 40 })}</small>
                  </span>
                  <span className="lo-by">
                    {by.slice(0, 3).map((w) => (
                      <Avatar key={w.id} name={fullName(w.id)} color={playerColor(w.id)} size={26} />
                    ))}
                  </span>
                </li>
              );
            })}
          </ol>
        </aside>
      </div>

      {/* ---------- my cards ---------- */}
      {me && (
        <div className="lo-cards" data-testid="cards">
          {v.cards.map((c, i) => {
            const k = missing(c, has, stage);
            return (
              <div key={v.round + '-' + c.flat().join('.')} className={'lo-card is-t' + i + (playing && k <= 1 ? ' is-hot' : '')} data-testid={'card-' + i}>
                <header>
                  <span className="lo-cardname">{t('loto.card', { n: i + 1 })}</span>
                  {v.phase === 'ready' ? (
                    !me.ready && (
                      <button type="button" className="lo-swap" onClick={() => act({ t: 'swap', card: i })} aria-label={t('loto.swapCard', { n: i + 1 })} data-testid={'swap-' + i}>
                        ⟳ {t('loto.swap')}
                      </button>
                    )
                  ) : (
                    <span className="lo-pips" aria-hidden>
                      {c.map((r, y) => (
                        <i key={y}>
                          {r.filter(Boolean).map((n) => (
                            <u key={n} className={has(n) ? 'is-on' : ''} />
                          ))}
                        </i>
                      ))}
                    </span>
                  )}
                </header>
                <CardGrid card={c} has={has} tone={i} label={t('loto.card', { n: i + 1 })} blink={(n) => playing && forgot.has(n)} bad={bad} onTap={tap} />
              </div>
            );
          })}
        </div>
      )}

      {/* ---------- what I can do ---------- */}
      {me && !over && (
        <div className="lo-bar">
          {v.phase === 'ready' ? (
            me.ready ? (
              <p className="lo-status">
                <span className="pulse" /> {waiting.length === 1 ? t('loto.waiting', { name: playerName(waiting[0]!.id) }) : t('loto.waitingN', { n: waiting.length })}
              </p>
            ) : (
              <button className="btn btn-gold btn-big" onClick={() => act({ t: 'ready' })} data-testid="lready">
                {t('loto.ready')}
              </button>
            )
          ) : v.can ? (
            <button className="lo-shout" onClick={() => act({ t: 'shout' })} data-testid="lshout">
              {t('loto.shout.' + stage)}
            </button>
          ) : (
            <p className={'lo-status' + (note ? ' is-bad' : me.left === 1 && !me.claimed ? ' is-hot' : '')} role="status" data-testid="lstatus">
              {note || (me.claimed ? t('loto.shout.' + stage) : me.left === 1 ? (wanted.length === 1 ? t('loto.need', { n: wanted[0]! }) : t('loto.left1.' + stage)) : t('loto.left.' + stage, { n: me.left }))}
            </p>
          )}
          {playing && (
            <div className="lo-tools">
              <span className="lo-myscore">{t('loto.points', { n: me.score })}</span>
              <button className="btn btn-ghost btn-small lo-allbtn" onClick={() => setShowAll(true)} data-testid="lall" aria-label={t('loto.board')} title={t('loto.board')}>
                1–90
              </button>
              <SpeechButton className="lo-speech" />
              <button className="btn btn-ghost btn-small" onClick={() => act({ t: 'pause', on: true })} disabled={v.paused} data-testid="lpause" aria-label={t('loto.pause')} title={t('loto.pause')}>
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                  <path fill="currentColor" d="M6 4h4v16H6zM14 4h4v16h-4z" />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}

      {v.paused && !over && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="paused">
            <h2 className="modal-title">{t('loto.paused')}</h2>
            <button className="btn btn-gold btn-big" onClick={() => act({ t: 'pause', on: false })} data-testid="lresume">
              ▶ {t('loto.resume')}
            </button>
          </div>
        </div>
      )}

      {showAll && (
        <div className="modal-back sp-overlay" onClick={() => setShowAll(false)}>
          <div className="modal lo-allmodal" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">{t('loto.called', { n: v.drawn.length })}</h2>
            <AllNumbers drawn={v.drawn.slice(0, shown)} />
            <button className="btn btn-gold" onClick={() => setShowAll(false)} data-testid="lall-ok">
              {t('common.ok')}
            </button>
          </div>
        </div>
      )}

      {/* ---------- first game: three quick tips ---------- */}
      {coach >= 0 && me && v.phase === 'ready' && !me.ready && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <div className="sp-coach-step">{coach + 1} / 3</div>
            <CoachPicture step={coach} label={t('loto.shout.1')} />
            <p className="sp-coach-text">{t('loto.coach.' + (coach + 1))}</p>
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
              {t(coach < 2 ? 'loto.coach.next' : 'loto.coach.go')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** One, two or three full rows. */
function PrizeMark({ stage }: { stage: Stage }) {
  return (
    <span className="lo-mark" aria-hidden>
      {[1, 2, 3].map((r) => (
        <i key={r} className={r <= stage ? 'is-on' : ''} />
      ))}
    </span>
  );
}

/** The winning card is shown to everyone, as at a real table. */
function WinShow({ wins, you, name, full, color }: { wins: Win[]; you: string; name(id: string): string; full(id: string): string; color(id: string): number }) {
  const { t } = useI18n();
  const first = wins[0]!;
  // on your own win you look at your own card
  const main = wins.find((w) => w.id === you) ?? first;
  const rows = new Set(main.rows);
  const covered = new Set(main.card.filter((_, r) => rows.has(r)).flat());
  const rest = wins.filter((w) => w !== main);
  return (
    <div className="lo-win" data-testid="lwin">
      <div className="lo-win-head">
        <Avatar name={full(main.id)} color={color(main.id)} size={54} />
        <div>
          <strong>{t('loto.shout.' + main.stage)}</strong>
          <span>{main === first ? (main.id === you ? t('loto.winYou') : t('loto.winLine', { name: name(main.id) })) : t('loto.winTooYou')}</span>
        </div>
        <b className="lo-plus">+{main.points}</b>
      </div>
      <CardGrid card={main.card} has={(n) => covered.has(n)} lit={main.rows} tone={3} />
      {rest.length > 0 && (
        <p className="lo-too">
          {rest.slice(0, 5).map((w) => (
            <Avatar key={w.id} name={full(w.id)} color={color(w.id)} size={26} />
          ))}
          {t(rest.length === 1 && rest[0]!.id === you ? 'loto.winTooYou' : 'loto.winToo', { name: rest.map((w) => name(w.id)).join(', ') })}
        </p>
      )}
    </div>
  );
}

const SAMPLE: Card = [[4, 0, 22, 0, 41, 0, 63, 0, 85], [0, 13, 27, 38, 0, 50, 0, 74, 0], [9, 0, 0, 35, 46, 0, 68, 0, 90]];
function CoachPicture({ step, label }: { step: number; label: string }) {
  if (step === 0)
    return (
      <div className="lo-peek">
        <span className="lo-bagpic" />
        <Keg n={22} className="is-mid" />
        <span className="lo-one is-t0">
          <i className="lo-token" />
          <b>22</b>
        </span>
      </div>
    );
  const row = new Set(SAMPLE[1]);
  return (
    <div className="lo-peek is-col">
      <CardGrid card={SAMPLE} has={(n) => row.has(n)} lit={[1]} tone={0} />
      {step === 2 && <span className="lo-shout">{label}</span>}
    </div>
  );
}
