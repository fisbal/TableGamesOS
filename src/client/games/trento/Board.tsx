import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { Ev, TAction, TView } from '../../../games/trento/logic';
import { DICE, GOAL, STEPS, sum } from '../../../games/trento/logic';
import { useI18n } from '../../i18n';
import { AVATAR_COLORS } from '../../ui/Avatar';
import { flyLabel } from '../../ui/fly';
import { GOLD, boxOf, burst, fountain, jolt, rays, shake, slam, wave } from '../finalo/fx';
import { tierOf } from '../../../shared/dice';
import { Die, TIER_SPARKS, TierDie, useDicePictures } from '../../ui/Die';
import { ExitScene, preloadExit } from './ExitScene';
import { FIRE, ICE, fireball, flash } from './fx';
import { Shield } from './Shield';
import '../../finalo.css';
import '../../trento.css';

export function TrentoCover() {
  return (
    <div className="cover-trento" aria-hidden>
      {[6, 5, 6].map((v, i) => (
        <span key={i} style={{ ['--i' as any]: i }}>
          <Die className="tr-die" value={v} seed={i + 3} skin={(['ice', 'gold', 'fire'] as const)[i]} />
        </span>
      ))}
      <b>30</b>
    </div>
  );
}

const COACH = 'tgos.trento.coach';
/** How long dice take to land. */
const LAND = 950;

/** The total on its way to 30, and the red zone above it. */
function Gauge({ kept, picked, left }: { kept: number; picked: number; left: number }) {
  const { t } = useI18n();
  const pct = (n: number) => `${(Math.min(36, n) / 36) * 100}%`;
  const total = kept + picked;
  const need = GOAL - total;
  return (
    <div className={'tr-gauge' + (total > GOAL ? ' is-over' : total === GOAL && !left ? ' is-even' : '')} data-testid="tr-gauge">
      <div className="tr-bar">
        <span className="tr-bar-kept" style={{ width: pct(kept) }} />
        {picked > 0 && <span className="tr-bar-picked" style={{ left: pct(kept), width: `calc(${pct(total)} - ${pct(kept)})` }} />}
        <span className="tr-bar-war" />
        <span className="tr-bar-goal">
          <b>30</b>
        </span>
      </div>
      <div className="tr-sum">
        <strong key={total} data-testid="tr-total">
          {total}
        </strong>
        <span>
          {need > 0 ? (left ? t(left === 1 ? 'trento.need1' : 'trento.need', { n: need, d: left }) : t('trento.short', { n: need })) : need === 0 ? t(left ? 'trento.reached' : 'trento.safe') : t('trento.over', { n: -need })}
        </span>
      </div>
    </div>
  );
}

export function TrentoBoard({ snap, send, playerName: fullName, playerColor }: BoardProps) {
  const { t, lang } = useI18n();
  useDicePictures();
  const v = snap.view as TView;
  const you = snap.you;
  const name = (id: string) => fullName(id).replace(/^🤖\s*/, '');
  const color = (id: string) => AVATAR_COLORS[playerColor(id) % AVATAR_COLORS.length]!;
  const over = snap.status === 'ended';
  const mine = v.turnId === you && !over;
  const root = useRef<HTMLDivElement>(null);

  const [picked, setPicked] = useState<number[]>([]);
  /** while dice are in the air and hits on their way, the table still shows the move being played */
  const [busy, setBusy] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [points, setPoints] = useState(() => new Map(v.players.map((p) => [p.id, p.points])));
  const [tiers, setTiers] = useState(() => new Map(v.players.map((p) => [p.id, tierOf(p.stars, STEPS)])));
  const [say, setSay] = useState<{ key: number; text: string; tone: string } | null>(null);
  const [exits, setExits] = useState<{ id: string; place: number; face: number }[]>([]);
  const [coach, setCoach] = useState(() => {
    try {
      return localStorage.getItem(COACH) ? -1 : 0;
    } catch {
      return -1;
    }
  });
  useEffect(() => {
    const id = setTimeout(preloadExit, 3000);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => setPicked([]), [v.seq]);

  /* ---------- show every move: the throw, then what it does ---------- */
  const seen = useRef({ seq: v.seq, rollId: v.rollId });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useLayoutEffect(() => {
    const old = seen.current;
    seen.current = { seq: v.seq, rollId: v.rollId };
    const settleNow = () => setPoints(new Map(v.players.map((p) => [p.id, p.points])));
    const newDice = () => setTiers(new Map(v.players.map((p) => [p.id, tierOf(p.stars, STEPS)])));
    const el = root.current;
    if (old.seq === v.seq) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (!el || v.seq !== old.seq + 1) {
      setBusy(false);
      setRolling(false);
      settleNow();
      newDice();
      return;
    }
    const later = (ms: number, f: () => void) => timers.current.push(setTimeout(f, ms));
    const seat = (id: string) => el.querySelector(`[data-seat="${id}"] .tr-shield`);
    const tray = el.querySelector('.tr-tray');
    const tell = (text: string, tone = '') => setSay({ key: v.seq, text, tone });
    const thrown = v.rollId !== old.rollId;
    if (thrown) {
      setRolling(true);
      later(LAND, () => setRolling(false));
    }
    let end = thrown ? LAND : 0;
    for (const e of v.ev as Ev[]) {
      const at = end;
      if (e.k === 'under') {
        later(at, () => {
          slam(String(e.total), boxOf(tray), '#5f7f9a');
          tell(t(e.by === you ? 'trento.say.underYou' : 'trento.say.under', { name: name(e.by), n: e.lost }), 'bad');
        });
        later(at + 650, () => flyLabel(`−${e.lost}`, tray, seat(e.by), 'fly-label bad'));
        later(at + 1450, () => {
          burst(boxOf(seat(e.by)), ICE, 22, 0.8);
          jolt(seat(e.by));
          if (e.by === you) flash('hurt');
          settleNow();
        });
        end = at + 1500;
      }
      if (e.k === 'even')
        later(at, () => {
          rays(boxOf(tray));
          slam('30', boxOf(tray), '#c9962a');
          burst(boxOf(tray), GOLD, 60, 1.4);
          tell(t('trento.say.even'), 'gold');
        });
      if (e.k === 'charge')
        later(at, () => {
          slam(String(e.total), boxOf(tray), '#d63a1e');
          wave(boxOf(tray), '#ff7a35', 2.2, 200);
          burst(boxOf(tray), FIRE, 80, 1.6, 200);
          shake(el, 1.3, 230);
          flash('war', 180);
          tell(t('trento.say.charge', { name: name(e.by), n: e.face }), 'war');
        });
      if (e.k === 'extra') {
        end += 1000;
        later(end, () => {
          fountain(boxOf(tray), TIER_SPARKS[5]!, 60);
          tell(t('trento.say.extra'), 'gold');
        });
        end += 700;
      }
      if (e.k === 'guard' || e.k === 'block') {
        end += e.k === 'guard' || e.die ? 1000 : 150;
        later(end, () => {
          wave(boxOf(seat(e.who)), '#ffd75a', 2, 0);
          slam('🛡️', boxOf(seat(e.who)), '#c9962a');
          if (e.k === 'block') shake(el, 0.9);
          burst(boxOf(seat(e.who)), TIER_SPARKS[5]!, 50, 1.4);
          tell(t('trento.say.' + e.k + (e.k === 'block' && e.die ? 'Die' : ''), { name: name(e.who) }), 'gold');
        });
        end += 700;
      }
      // better dice: they change under everybody's eyes
      if (e.k === 'dice') {
        end += 900;
        later(end, () => {
          const b = boxOf(e.who === you || others.length < 9 ? tray : seat(e.who));
          rays(b);
          wave(b, TIER_SPARKS[e.tier]![1]!, 2.2);
          burst(b, TIER_SPARKS[e.tier]!, 90, 1.8);
          newDice();
          tell(t(`dice.${e.who === you ? 'you' : 'they'}.${e.tier}`, { name: name(e.who) }), 'gold');
        });
        end += 800;
      }
      if (e.k === 'strike') {
        if (!e.hits) later(at, () => (jolt(tray), tell(t('trento.say.miss', { n: e.face }))));
        else {
          const gap = 150;
          later(at, () => {
            const from = [...el.querySelectorAll('.tr-tray .tr-die.is-hit')];
            for (let i = 0; i < e.hits; i++) fireball(from[i] ?? tray, seat(e.who), String(e.face), i * gap);
            if (e.hits > 2) tell(t('trento.say.combo', { n: e.hits }), 'gold');
          });
          end = at + 520 + (e.hits - 1) * gap;
          later(end, () => {
            settleNow();
            if (e.dealt) flyLabel(`−${e.dealt}`, seat(e.who), el.querySelector(`[data-seat="${e.who}"] .tr-name`), 'fly-label bad');
            shake(el, Math.min(2, 0.5 + e.hits * 0.4));
            if (e.who === you && e.dealt) flash('hurt');
          });
          end += 250;
        }
      }
      if (e.k === 'out' && !v.players.find((p) => p.id === e.who)?.left) {
        const p = v.players.find((x) => x.id === e.who)!;
        const place = v.players.filter((x) => !x.left).length - v.players.filter((x) => !x.left && x.out && x.out < p.out).length;
        const face = (v.ev as Ev[]).find((x) => x.k === 'strike') as { face: number } | undefined;
        later(end, () => {
          const b = boxOf(seat(e.who));
          burst(b, [...FIRE, '#fff'], 90, 2);
          wave(b, '#ff5a2a', 2.6);
          fountain(b, ['#d8ae3c', '#8a5f14', color(e.who)], 46);
          setExits((x) => [...x, { id: e.who, place, face: face?.face ?? 0 }]);
        });
        end += 300;
      }
    }
    if (end) {
      setBusy(true);
      later(end + (v.ev.length > 1 || (v.ev[0] && v.ev[0].k !== 'roll') ? 350 : 0), () => (setBusy(false), settleNow()));
    } else settleNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.seq]);
  useEffect(() => {
    if (!say) return;
    const id = setTimeout(() => setSay(null), 1900);
    return () => clearTimeout(id);
  }, [say]);

  const act = (a: TAction) => send({ t: 'action', action: a });
  const others = useMemo(() => {
    const i = v.players.findIndex((p) => p.id === you);
    const n = v.players.length;
    // in turn order, starting after you
    return v.players
      .map((p, k) => ({ p, k: i < 0 ? k : (k - i + n) % n }))
      .filter((x) => x.p.id !== you)
      .sort((a, b) => a.k - b.k)
      .map((x) => x.p);
  }, [v.players, you]);
  const me = v.players.find((p) => p.id === you);

  const strike = v.shown?.kind === 'strike' ? v.shown : null;
  /** the last die of a total is still in the air: do not give the result away */
  const lastDie = rolling && v.shown?.kind === 'sum';
  const war = !lastDie && (v.phase === 'attack' || v.phase === 'block' || (busy && !!strike));
  /** a finished throw stays on the table until the next one */
  const table = v.phase === 'pick' ? v.roll : (v.shown?.dice ?? []);
  const asleep = !busy && v.phase === 'start' && !!v.shown;
  const pickSum = sum(picked.map((i) => v.roll[i] ?? 0));
  const left = v.phase === 'pick' ? v.roll.length - picked.length : 0;
  const done = v.phase !== 'pick' && v.shown?.kind === 'sum' ? v.shown.dice : null;
  const gauge = done ? { kept: sum(lastDie ? done.slice(0, -1) : done), left: lastDie ? 1 : 0 } : { kept: sum(v.kept), left: v.phase === 'pick' ? left : DICE };
  /** the best dice of a roll: every 5 and 6, or else the highest one */
  const best = () => {
    const good = v.roll.flatMap((d, i) => (d >= 5 ? [i] : []));
    return good.length ? good : [v.roll.indexOf(Math.max(...v.roll))];
  };
  /** with a number of rounds, the most points wins: a crown shows who is ahead */
  const now = v.players.filter((p) => !p.out).map((p) => points.get(p.id) ?? p.points);
  const lead = v.rules.rounds && Math.min(...now) < Math.max(...now) ? Math.max(...now) : 0;
  const toggle = (i: number) => setPicked((x) => (x.includes(i) ? x.filter((k) => k !== i) : [...x, i]));
  const choosing = mine && !busy && v.phase === 'attack' && !v.attack!.who;
  const canHit = new Set(choosing ? v.targets : []);
  const face = v.attack?.face ?? strike?.face ?? 0;
  const foe = v.attack?.who ?? null;
  const ask = v.phase === 'block' && !busy ? v.ask! : null;
  const myBlock = ask?.who === you && !over;
  const isBot = !!snap.players.find((p) => p.id === v.turnId)?.bot;

  const status = over || lastDie
    ? ' '
    : ask
      ? myBlock
        ? t(ask.what === 'hit' ? 'trento.askHit' : 'trento.askDie', { name: name(v.turnId), n: ask.hits * face })
        : t('trento.askThem', { name: name(ask.who) })
    : busy && strike && v.phase !== 'attack'
      ? t('trento.striking', { name: name(strike.by), n: strike.face })
      : busy && v.phase === 'start'
        ? ' '
        : v.phase === 'attack'
          ? mine
            ? t(foe ? 'trento.yourAttack' : 'trento.yourAim', { n: face, name: foe ? name(foe) : '' })
            : t('trento.striking', { name: name(v.turnId), n: face })
          : mine
            ? t(v.phase === 'start' ? 'trento.yourTurn' : 'trento.yourPick')
            : t(isBot ? 'trento.thinking' : 'trento.theirTurn', { name: name(v.turnId) });

  const seatOf = (p: TView['players'][number], big = false) => {
    const can = canHit.has(p.id);
    const Tag = (can ? 'button' : 'div') as 'button';
    const gone = !!p.out && !(points.get(p.id) ?? 0);
    return (
      <Tag
        key={p.id}
        {...(can ? { type: 'button' as const, onClick: () => act({ t: 'strike', who: p.id }), 'data-testid': 'tr-target' } : {})}
        className={'tr-seat' + ((ask ? ask.who : v.turnId) === p.id && !over && !busy ? ' is-active' : '') + (can ? ' is-target' : '') + (foe === p.id && war ? ' is-foe' : '') + (gone ? ' is-out' : '') + (big ? ' is-me' : '')}
        data-seat={p.id}
      >
        <Shield points={points.get(p.id) ?? p.points} max={v.rules.start} color={color(p.id)} out={gone} />
        {!gone && <TierDie tier={tiers.get(p.id) ?? 0} label={t('dice.' + (tiers.get(p.id) ?? 0))} />}
        {!gone && p.block && <span className="tr-block" title={t('trento.block')} role="img" aria-label={t('trento.block')}>🛡️</span>}
        <span className="tr-name">
          {!!lead && !gone && points.get(p.id) === lead && (
            <span className="tr-lead" role="img" title={t('trento.lead')} aria-label={t('trento.lead')} data-testid="tr-lead">
              👑
            </span>
          )}
          {name(p.id)}
        </span>
        {gone && <small>{t(p.left ? 'trento.gone' : 'trento.out')}</small>}
      </Tag>
    );
  };

  return (
    <div className={'tr' + (war ? ' is-war' : '')} ref={root}>
      <div className="tr-seats" data-count={others.length}>
        {others.map((p) => seatOf(p))}
      </div>

      <div className="tr-arena">
        {v.rules.rounds > 0 && <span className="tr-round">{t('trento.round', { n: v.round, of: v.rules.rounds })}</span>}
        <div key={status} className={'turn-banner tr-status' + (mine && !busy ? ' is-mine' : '')} data-testid="tr-status" role="status">
          {status}
        </div>
        <div className={'tr-tray' + (asleep ? ' is-asleep' : '')} data-testid="tr-tray">
          <div className="tr-dice" key={'dice' + v.rollId}>
            {table.length === 0 && Array.from({ length: DICE }, (_, i) => <span key={i} className="tr-ghost" />)}
            {table.map((d, i) => {
              const hit = !!strike && v.phase !== 'pick' && d === strike.face;
              // the last die of a total is thrown alone: the others were already on the table
              const fresh = v.shown?.kind !== 'sum' || i === table.length - 1;
              return (
                <Die
                  className="tr-die"
                  key={i}
                  value={d}
                  seed={v.rollId * 10 + i}
                  index={i}
                  tier={tiers.get(v.phase === 'pick' ? v.turnId : (v.shown?.by ?? v.turnId))}
                  rolling={rolling && fresh}
                  state={rolling ? '' : v.phase === 'pick' ? (picked.includes(i) ? 'picked' : '') : strike ? (hit ? 'hit' : 'dim') : ''}
                  onClick={mine && v.phase === 'pick' ? () => toggle(i) : undefined}
                  testId={'tr-die-' + i}
                />
              );
            })}
          </div>
          {say && (
            <div key={'say' + say.key} className={'tr-say is-' + (say.tone || 'plain')} data-testid="tr-say">
              {say.text}
            </div>
          )}
        </div>
        {war ? (
          <p className="tr-warline">
            {t('trento.warline', { n: face })}
            {!!v.attack?.dealt && <b> · −{v.attack.dealt}</b>}
          </p>
        ) : (
          <>
            {v.kept.length > 0 && (
              <div className="tr-kept" aria-label={t('trento.kept')}>
                {v.kept.map((d, i) => (
                  <Die className="tr-die" key={i} value={d} seed={i} index={i} tier={tiers.get(v.turnId)} />
                ))}
              </div>
            )}
            <Gauge {...gauge} picked={pickSum} />
          </>
        )}
      </div>

      {me && (
        <div className={'tr-me' + ((mine && !busy && !ask) || myBlock ? ' is-mine' : '')}>
          {seatOf(me, true)}
          <div className="tr-actions">
            {mine && !busy && v.phase === 'start' && (
              <button className="btn btn-gold btn-big" onClick={() => act({ t: 'roll' })} data-testid="tr-roll">
                🎲 {t('trento.roll')}
              </button>
            )}
            {mine && !busy && v.phase === 'pick' &&
              (picked.length ? (
                <button className="btn btn-gold btn-big" onClick={() => act({ t: 'roll', keep: picked })} data-testid="tr-keep">
                  {left ? t(left === 1 ? 'trento.keep1' : 'trento.keep', { n: pickSum, d: left }) : t('trento.stop', { n: sum(v.kept) + pickSum })}
                </button>
              ) : (
                <>
                  <p className="tr-aim">{t('trento.tap')}</p>
                  <button className="btn btn-gold btn-big" onClick={() => setPicked(best())} data-testid="tr-best">
                    ⭐ {t('trento.best')}
                  </button>
                </>
              ))}
            {mine && v.phase === 'pick' && !busy && picked.length < v.roll.length && (
              <button className="btn btn-ghost btn-small" onClick={() => setPicked(v.roll.map((_, i) => i))} data-testid="tr-all">
                {t('trento.all')}
              </button>
            )}
            {mine && !busy && v.phase === 'attack' && foe && (
              <button className="btn btn-big tr-attack" onClick={() => act({ t: 'strike' })} data-testid="tr-strike">
                ⚔️ {t(v.attack!.hits ? 'trento.again' : 'trento.attack', { n: v.attack!.dice, name: name(foe) })}
              </button>
            )}
            {myBlock && (
              <>
                <button className="btn btn-gold btn-big" onClick={() => act({ t: 'block', use: true })} data-testid="tr-block">
                  🛡️ {t('trento.blockUse')}
                </button>
                <button className="btn btn-ghost" onClick={() => act({ t: 'block', use: false })} data-testid="tr-noblock">
                  {t('trento.blockKeep')}
                </button>
              </>
            )}
            {choosing && <p className="tr-aim">{t('trento.aim')}</p>}
            {!mine && !over && me.out > 0 && !busy && <p className="tr-aim">{t('trento.watch')}</p>}
          </div>
        </div>
      )}

      {exits[0] && (
        <ExitScene
          key={exits[0].id}
          color={color(exits[0].id)}
          avatar={snap.players.find((p) => p.id === exits[0]!.id)?.avatar}
          face={exits[0].face}
          title={exits[0].id === you ? t('trento.exit.you') : t('trento.exit', { name: name(exits[0].id) })}
          note={t('trento.exit.place', { n: exits[0].place + (lang === 'fr' ? 'e' : (['', '', 'nd', 'rd'][exits[0].place] ?? 'th')) })}
          onDone={() => setExits((x) => x.slice(1))}
        />
      )}

      {coach >= 0 && me && !over && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <div className="sp-coach-step">{coach + 1} / 3</div>
            <div className="tr-peek">
              {coach === 0 && [6, 5, 6].map((d, i) => <Die className="tr-die" key={i} value={d} seed={i} state={i === 1 ? '' : 'picked'} />)}
              {coach === 1 && <Shield points={26} max={30} color={color(you)} />}
              {coach === 2 && [4, 4, 1].map((d, i) => <Die className="tr-die" key={i} value={d} seed={i} state={d === 4 ? 'hit' : 'dim'} />)}
            </div>
            <p className="sp-coach-text">{t('trento.coach.' + (coach + 1))}</p>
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
              {t(coach < 2 ? 'trento.coach.next' : 'trento.coach.go')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
