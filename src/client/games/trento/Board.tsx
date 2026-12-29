import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { BoardProps } from '../registry';
import type { Ev, Gift, Held, TAction, TView } from '../../../games/trento/logic';
import { DICE, GAIN, GOAL, HELD, STEPS, alike, bite, boosts, comboOf, count, power, prizes, skippable, sum } from '../../../games/trento/logic';
import { useI18n } from '../../i18n';
import { Art, Drawn } from '../../ui/Drawn';
import { AVATAR_COLORS } from '../../ui/Avatar';
import { flyLabel } from '../../ui/fly';
import { sfx } from '../../sound/sound';
import { GOLD, boxOf, burst, fountain, jolt, rays, shake, slam, wave } from '../finalo/fx';
import { GOLD_TIER, tierOf } from '../../../shared/dice';
import { Die, TIER_SPARKS, TierDie, useDicePictures } from '../../ui/Die';
import { ExitScene, preloadExit } from './ExitScene';
import { FIRE, HEAL, ICE, fireball, flash } from './fx';
import { Shield } from './Shield';
import '../../finalo.css';
import '../../trento.css';
import { TvTable, useTv, type TvPlayer } from '../../tv/table';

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
/** seen the page about points won and gifts, added later */
const COACH_GIFTS = 'tgos.trento.coach.gifts';
const COACH_STEPS = 4;
/** seen what golden dice win, shown the first time a player gets them */
const COACH_GOLD = 'tgos.trento.coach.gold';
/** Gifts held in the hand, and how they look. */
const ICONS: Record<Gift, string> = { points: '⭐', reroll: '🔁', ice: '🧊', block: '🛡️', mirror: '↩️', double: '⚡', steal: '🧲', storm: '☄️', skip: '⏭️' };
type Hand = Partial<Record<Held, number>> & { safe?: boolean; miss?: boolean };
/** Kinds of gifts shown beside a rival; the others are counted in one more disc. */
const SHOWN = 3;
/** How long a message stays: long enough to read what every gift does. */
const sayMs = (say: { tone: string; text: string }) => (say.tone === 'info' ? 3000 + 900 * say.text.split('\n').length : 1900);
/** How long dice take to land. */
const LAND = 950;

/** The total on its way to 30, and the red zone above it. */
function Gauge({ kept, picked, left, dice, gold }: { kept: number; picked: number; left: number; dice: number[]; gold: boolean }) {
  const { t } = useI18n();
  const pct = (n: number) => `${(Math.min(36, n) / 36) * 100}%`;
  const total = kept + picked;
  const need = GOAL - total;
  // six of a kind or a straight pays whatever the total: say when it is close
  const kinds = new Set(dice).size;
  const combo = left ? null : comboOf(dice);
  // golden dice: what the same numbers bring now, and with one more
  const same = alike(dice);
  const worth = (n: number) => t('trento.set' + n, { n: n === 4 ? GAIN.four : GAIN.jackpot });
  const golden = !gold || same.n < 2 || (!left && same.n < 3) || combo === 'straight' ? null : [same.n > 2 && `${same.n} × ${same.face} : ${worth(same.n)}`, !!left && same.n < DICE && t('trento.oneMore', { v: same.face, what: worth(same.n + 1) })].filter(Boolean).join(' · ');
  const hint = golden
    ? golden
    : combo
    ? t('trento.' + combo, { n: GAIN[combo] })
    : !left || dice.length < 4
      ? null
      : kinds === 1
        ? t('trento.near.six', { d: left, v: dice[0]!, n: GAIN.six })
        : kinds === dice.length
          ? t('trento.near.straight', { v: [1, 2, 3, 4, 5, 6].filter((x) => !dice.includes(x)).join(' + '), n: GAIN.straight })
          : null;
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
          {combo && !golden && need > 0 ? hint : need > 0 ? (left ? t(left === 1 ? 'trento.need1' : 'trento.need', { n: need, d: left }) : t('trento.short', { n: need })) : need === 0 ? t(left ? 'trento.reached' : 'trento.safe') : t('trento.over', { n: -need })}
        </span>
      </div>
      {hint && (golden || !(combo && need > 0)) && <p className="tr-near" data-testid="tr-near"><Art sign="⭐" /> {hint}</p>}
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
  /** gifts in hand, once their box has been opened */
  const handOf = () => new Map<string, Hand>(v.players.map((p) => [p.id, { ...Object.fromEntries(HELD.map((k) => [k, count(p, k)])), safe: !!p.safe, miss: !!p.miss }]));
  const [hands, setHands] = useState(handOf);
  const addGift = (id: string, g: Held, n: number) => setHands((m) => new Map(m).set(id, { ...m.get(id), [g]: Math.max(0, (m.get(id)?.[g] ?? 0) + n) }));
  const [say, setSay] = useState<{ key: number; text: string; tone: string } | null>(null);
  const [exits, setExits] = useState<{ id: string; place: number; face: number; note?: string }[]>([]);
  /** between two heats: who won, and the score */
  const [heat, setHeat] = useState<{ who: string; n: number; decider: boolean } | null>(null);
  const heats = v.rules.rounds;
  const wins = (p: TView['players'][number]) => p.wins ?? 0;
  const [coach, setCoach] = useState(() => {
    try {
      return !localStorage.getItem(COACH) ? 0 : localStorage.getItem(COACH_GIFTS) ? -1 : COACH_STEPS - 1;
    } catch {
      return -1;
    }
  });
  const myTier = tiers.get(you) ?? 0;
  const [goldCoach, setGoldCoach] = useState(false);
  useEffect(() => {
    if (myTier < GOLD_TIER || busy) return;
    try {
      if (!localStorage.getItem(COACH_GOLD)) setGoldCoach(true);
    } catch {
      /* private mode */
    }
  }, [myTier, busy]);
  useEffect(() => {
    const id = setTimeout(preloadExit, 3000);
    return () => clearTimeout(id);
  }, []);
  /** choosing who misses a turn */
  const [skipping, setSkipping] = useState(false);
  useEffect(() => (setPicked([]), setSkipping(false)), [v.seq]);

  /* ---------- show every move: the throw, then what it does ---------- */
  const seen = useRef({ seq: v.seq, rollId: v.rollId });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useLayoutEffect(() => {
    const old = seen.current;
    seen.current = { seq: v.seq, rollId: v.rollId };
    const settleNow = () => {
      setPoints(new Map(v.players.map((p) => [p.id, p.points])));
      setHands(handOf());
    };
    const el = root.current;
    const bump = (id: string, n: number) => setPoints((m) => new Map(m).set(id, Math.max(0, (m.get(id) ?? 0) + n)));
    const hurt = (id: string, n: number) => {
      bump(id, -n);
      flyLabel(`−${n}`, seat(id), el?.querySelector(`[data-seat="${id}"] :is(.tr-name, .tvt-name)`) ?? null, 'fly-label bad');
      if (el) shake(el, 1.2);
      if (id === you) flash('hurt');
    };
    const newDice = () => setTiers(new Map(v.players.map((p) => [p.id, tierOf(p.stars, STEPS)])));
    if (old.seq === v.seq) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setHeat(null);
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
      sfx(v.phase === 'pick' ? (v.roll.length > 1 ? 'dice' : 'die') : v.shown?.kind === 'sum' ? 'die' : (v.shown?.dice.length ?? 6) > 1 ? 'dice' : 'die');
      later(LAND, () => setRolling(false));
    }
    let end = thrown ? LAND : 0;
    /** hits that fall on everybody fall together */
    let rain = -1;
    for (const e of v.ev as Ev[]) {
      const at = end;
      if (e.k === 'under') {
        later(at, () => {
          slam(String(e.total), boxOf(tray), '#5f7f9a', 0, 'thud');
          if (e.saved) return tell(t(e.by === you ? 'trento.say.savedYou' : 'trento.say.saved', { name: name(e.by) }), 'gold');
          tell(t(e.by === you ? 'trento.say.underYou' : 'trento.say.under', { name: name(e.by), n: e.lost }), 'bad');
        });
        if (e.saved) {
          later(at + 500, () => {
            slam('🧊', boxOf(seat(e.by)), '#4aa8d8', 0, 'ice');
            burst(boxOf(seat(e.by)), ICE, 60, 1.6);
          });
          end = at + 1300;
          continue;
        }
        later(at + 650, () => flyLabel(`−${e.lost}`, tray, seat(e.by), 'fly-label bad'));
        later(at + 1450, () => {
          burst(boxOf(seat(e.by)), ICE, 22, 0.8);
          jolt(seat(e.by));
          if (e.by === you) flash('hurt');
          bump(e.by, -e.lost);
        });
        end = at + 1500;
      }
      if (e.k === 'even')
        later(at, () => {
          rays(boxOf(tray));
          slam('30', boxOf(tray), '#c9962a', 0, 'great');
          burst(boxOf(tray), GOLD, 60, 1.4);
          tell(t('trento.say.even'), 'gold');
        });
      if (e.k === 'charge')
        later(at, () => {
          slam(String(e.total), boxOf(tray), '#d63a1e');
          sfx('fire', { wait: 150 });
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
          slam('🛡️', boxOf(seat(e.who)), '#c9962a', 0, 'shield');
          if (e.k === 'block') shake(el, 0.9);
          burst(boxOf(seat(e.who)), TIER_SPARKS[5]!, 50, 1.4);
          tell(t('trento.say.' + e.k + (e.k === 'block' && e.die ? 'Die' : ''), { name: name(e.who) }), 'gold');
        });
        end += 700;
      }
      // points won, flying to the shield
      if (e.k === 'gain') {
        const big = e.why === 'six' || e.why === 'straight' || e.why === 'jackpot';
        const pause = e.why === 'out' ? 700 : big ? 100 : 500;
        if (big)
          later(end + pause, () => {
            rays(boxOf(tray));
            slam(t('trento.slam.' + e.why), boxOf(tray), '#c9962a', 0, 'great');
            burst(boxOf(tray), TIER_SPARKS[5]!, 110, 1.9);
            shake(el, 0.8);
            tell(t(`trento.say.${e.why}`, { name: name(e.who), n: e.n }), 'gold');
          });
        end += pause + (big ? 900 : 0);
        later(end, () => flyLabel(`+${e.n}`, tray, seat(e.who), 'fly-label good'));
        later(end + 700, () => {
          bump(e.who, e.n);
          burst(boxOf(seat(e.who)), HEAL, 36, 1.1);
          wave(boxOf(seat(e.who)), '#6fe0a0', 1.6);
        });
        end += 900;
      }
      if (e.k === 'set') {
        end += v.ev[0] === e ? 0 : 500;
        later(end, () => {
          slam(`${e.n} × ${e.face}`, boxOf(tray), '#c9962a', 0, 'great');
          burst(boxOf(tray), TIER_SPARKS[5]!, 40 * e.n - 60, 1.6);
          if (e.n === 5) rays(boxOf(tray));
        });
        end += 700;
      }
      if (e.k === 'safe') {
        end += 100;
        later(end, () => {
          wave(boxOf(seat(e.who)), '#ffd75a', 2.6);
          fountain(boxOf(seat(e.who)), TIER_SPARKS[5]!, 90);
          sfx('shield');
          setHands((m) => new Map(m).set(e.who, { ...m.get(e.who), safe: true }));
          tell(t(e.who === you ? 'trento.say.safeYou' : 'trento.say.safe', { name: name(e.who) }), 'gold');
        });
        end += 1200;
      }
      if (e.k === 'skip') {
        later(end, () => (addGift(e.by, 'skip', -1), flyLabel('⏭️', seat(e.by), seat(e.who), 'fly-label good')));
        end += 750;
        later(end, () => {
          slam('⏭️', boxOf(seat(e.who)), '#3f86d8', 0, 'ice');
          wave(boxOf(seat(e.who)), '#8fc4ff', 2);
          jolt(seat(e.who));
          setHands((m) => new Map(m).set(e.who, { ...m.get(e.who), miss: true }));
          tell(t(e.who === you ? 'trento.say.skipYou' : 'trento.say.skip', { name: name(e.who) }), e.who === you ? 'bad' : 'gold');
        });
        end += 1000;
      }
      if (e.k === 'missed') {
        end += 500;
        later(end, () => {
          slam('💤', boxOf(seat(e.who)), '#5f7f9a', 0, 'thud');
          setHands((m) => new Map(m).set(e.who, { ...m.get(e.who), miss: false }));
          tell(t(e.who === you ? 'trento.say.missedYou' : 'trento.say.missed', { name: name(e.who) }));
        });
        end += 850;
      }
      if (e.k === 'bounce') {
        end += 900;
        later(end, () => {
          slam('🫧', boxOf(seat(e.who)), '#c9962a', 0, 'shield');
          wave(boxOf(seat(e.who)), '#ffd75a', 2.4);
          tell(t('trento.say.bounce', { name: name(e.who) }), 'gold');
        });
        end += 800;
      }
      if (e.k === 'mirror') {
        end += 150;
        const nth = e.nth ?? 1;
        later(end, () => {
          slam('↩️', boxOf(seat(e.who)), '#3f86d8', 0, 'shield');
          // back and forth: how many times
          if (nth > 1) slam('×' + nth, boxOf(tray), '#3f86d8');
          if (nth > 1) wave(boxOf(seat(e.who)), '#8fc4ff', 1.6 + nth * 0.4);
          addGift(e.who, 'mirror', -1);
          tell(t(nth > 1 ? 'trento.say.mirrorAgain' : 'trento.say.mirror', { name: name(e.who) }), 'gold');
          fireball(seat(e.who), seat(e.by), String(e.dealt), 550);
        });
        end += 1070;
        if (!e.open) {
          later(end, () => hurt(e.by, e.dealt));
          end += 600;
        }
      }
      if (e.k === 'hurt') {
        later(end, () => hurt(e.who, e.dealt));
        end += 600;
      }
      if (e.k === 'heat') {
        // whoever fell leaves the table first
        end += v.ev.some((x) => x.k === 'out' && !v.players.find((p) => p.id === x.who)?.left) ? 5600 : 600;
        later(end, () => {
          setHeat(e);
          sfx('great');
          fountain(boxOf(tray), GOLD, 80);
        });
        end += 3600;
        later(end, () => (setHeat(null), settleNow()));
      }
      if (e.k === 'gift') {
        end += 500;
        later(end, () => {
          const b = boxOf(seat(e.who));
          slam(e.what === 'points' ? '🎁' : ICONS[e.what], b, '#c9962a', 0, 'gift');
          fountain(b, ['#e0463a', '#ffd75a', '#6fe0a0', '#6cc6ff'], 60);
          tell(t(`trento.gift.${e.who === you ? 'you' : 'they'}.${e.what}`, { name: name(e.who), n: e.n }), 'gold');
        });
        const kept = e.what;
        if (kept !== 'points') later(end + 700, () => addGift(e.who, kept, 1));
        if (e.what === 'points') later(end + 700, () => (flyLabel(`+${e.n}`, tray, seat(e.who), 'fly-label good'), bump(e.who, e.n)));
        end += 1300;
      }
      if (e.k === 'use') {
        later(end, () => {
          addGift(e.by, e.what, -1);
          flyLabel(ICONS[e.what], seat(e.by), tray, 'fly-label good');
          sfx('gift');
        });
        end += 600;
        later(end, () => {
          slam(e.what === 'double' ? '×2' : ICONS[e.what], boxOf(tray), '#d63a1e', 0, 'fire');
          wave(boxOf(tray), '#ff7a35', 2.2);
          burst(boxOf(tray), FIRE, 70, 1.6);
          tell(t('trento.say.use.' + e.what, { name: name(e.by) }), 'war');
        });
        end += 250;
      }
      if (e.k === 'reroll') later(0, () => tell(t('trento.say.reroll'), 'gold'));
      if (e.k === 'fury') {
        end += 700;
        later(end, () => {
          slam('×' + e.n, boxOf(tray), '#d63a1e', 0, 'fury');
          wave(boxOf(tray), '#ff7a35', 2.4);
          burst(boxOf(tray), FIRE, 90, 1.8);
          shake(el, 1.2);
          tell(t('trento.say.fury' + Math.min(e.n, 4), { n: e.n }), 'war');
        });
        end += 900;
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
        const first = !e.all || rain < 0;
        if (first) rain = end;
        const at = rain;
        if (!e.hits) later(at, () => (jolt(tray), tell(t('trento.say.miss', { n: e.face }))));
        else {
          const gap = 150;
          later(at, () => {
            const from = [...el.querySelectorAll('.tr-tray .tr-die.is-hit')];
            for (let i = 0; i < (e.all ? Math.min(2, e.hits) : e.hits); i++) fireball(from[i] ?? tray, seat(e.who), String(e.face), i * gap);
            if (e.hits > 2) tell(t('trento.say.combo', { n: e.hits }), 'gold');
          });
          const hit = at + 520 + (e.hits - 1) * gap;
          if (e.steal)
            later(hit + 200, () => flyLabel(`+${e.dealt}`, seat(e.who), seat(e.by), 'fly-label good'));
          if (e.steal) later(hit + 900, () => bump(e.by, e.dealt));
          later(hit, () => {
            bump(e.who, -e.dealt);
            if (e.dealt) flyLabel(`−${e.dealt}`, seat(e.who), el.querySelector(`[data-seat="${e.who}"] :is(.tr-name, .tvt-name)`), 'fly-label bad');
            shake(el, Math.min(2, 0.5 + e.hits * 0.4));
            if (e.who === you && e.dealt) flash('hurt');
          });
          end = Math.max(end, hit + (e.steal ? 950 : 250));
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
          setExits((x) => [...x, { id: e.who, place, face: face?.face ?? 0, note: !heats ? undefined : v.ev.some((x) => x.k === 'heat') || (v.heat ?? 1) < heats ? 'back' : 'last' }]);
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
    const id = setTimeout(() => setSay(null), sayMs(say));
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
  const war = !lastDie && (v.phase === 'attack' || (v.phase === 'block' && v.ask!.what !== 'loss') || (busy && !!strike));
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
  /** the next heat is already dealt, but the table still shows the end of the last one */
  const closing = busy && v.ev.some((e) => e.k === 'heat');
  const toggle = (i: number) => (sfx('pick'), setPicked((x) => (x.includes(i) ? x.filter((k) => k !== i) : [...x, i])));
  const all = v.phase === 'attack' && !!v.attack!.all;
  const choosing = mine && !busy && v.phase === 'attack' && !v.attack!.who && !all;
  const might = power(v);
  const canSkip = mine && !busy && v.phase === 'start' && me && count(me, 'skip') ? skippable(v).map((p) => p.id) : [];
  const canHit = new Set(choosing ? v.targets : skipping ? canSkip : []);
  const face = v.attack?.face ?? strike?.face ?? 0;
  const foe = v.attack?.who ?? null;
  const prize = v.phase === 'prize' && !busy && !over ? v.prize! : null;
  const bites = v.attack ? bite(v) : face * might;
  const over30 = sum(v.kept) - GOAL;
  const choose = (pick: Gift | 'go') => (sfx('pick'), act({ t: 'prize', pick }));
  const ask = v.phase === 'block' && !busy ? v.ask! : null;
  const myBlock = ask?.who === you && !over;
  /** my own loss under 30: use ice, or take it */
  const myLoss = myBlock && ask!.what === 'loss';
  /** hits somebody sent back to me: only another mirror stops them */
  const back = ask?.what === 'back';
  const mirror = myBlock && (back || ask!.what === 'hit') && count(me!, 'mirror') > 0;
  const mayUse = mine && !busy ? boosts(v) : [];
  const isBot = !!snap.players.find((p) => p.id === v.turnId)?.bot;
  // not while the last move is still being shown
  const called = (mine && !busy && v.phase === 'start') || (myBlock && !busy);
  useEffect(() => void (called && sfx('turn')), [called]);

  const status = over || lastDie
    ? ' '
    : ask
      ? myBlock
        ? t(myLoss ? 'trento.askLoss' : ask.what === 'die' ? 'trento.askDie' : back ? 'trento.askBack' : mirror ? 'trento.askHits' : 'trento.askHit', { name: name(back && you === v.turnId ? foe! : v.turnId), n: myLoss ? ask.hits : ask.hits * bites })
        : t(ask.what === 'loss' ? 'trento.askIce' : back ? 'trento.askBackThem' : 'trento.askThem', { name: name(ask.who) })
    : busy && strike && v.phase !== 'attack'
      ? t('trento.striking', { name: name(strike.by), n: strike.face })
      : busy && v.phase === 'start'
        ? ' '
        : v.phase === 'attack'
          ? mine
            ? t(all ? 'trento.yourStorm' : foe ? 'trento.yourAttack' : 'trento.yourAim', { n: face, name: foe ? name(foe) : '' })
            : t('trento.striking', { name: name(v.turnId), n: face })
          : v.phase === 'prize'
            ? mine
              ? t('trento.yourPrize', { n: v.prize!.n })
              : t('trento.theirPrize', { name: name(v.turnId) })
          : mine
            ? t(skipping ? 'trento.skipWho' : v.phase === 'start' ? 'trento.yourTurn' : 'trento.yourPick')
            : t(isBot ? 'trento.thinking' : 'trento.theirTurn', { name: name(v.turnId) });

  const whatIs = (k: Held) => t('trento.prizeIs.' + k).replace(/^./, (c) => c.toLowerCase());
  /** what somebody's gifts do, on the table */
  const explain = (id: string) => {
    // a second tap closes it
    if (say?.tone === 'info') return setSay(null);
    const hand = hands.get(id);
    const lines = [hand?.miss && `💤 ${t('trento.miss')}`, hand?.safe && `🫧 ${t('trento.safe1')}`, ...HELD.map((k) => hand?.[k] && `${ICONS[k]}${hand[k]! > 1 ? ' ×' + hand[k] : ''} ${t('trento.prize.' + k)}${lang === 'fr' ? '\u00a0' : ''}: ${whatIs(k)}`)];
    setSay({ key: Date.now(), tone: 'info', text: lines.filter(Boolean).join('\n') });
  };
  const gift = (k: Held, n: number) => {
    const label = (n > 1 ? `${n} × ` : '') + t('trento.' + k);
    return (
      <span key={k + n} className="tr-block" title={label} role="img" aria-label={label}>
        <Art sign={ICONS[k]} />
        {n > 1 && <b>{n}</b>}
      </span>
    );
  };
  const bag = me && !me.out ? HELD.filter((k) => hands.get(you)?.[k]) : [];

  const tv = useTv();
  const about = (p: TView['players'][number], big = false) => {
    const can = canHit.has(p.id);
    const hand = hands.get(p.id);
    const cards = HELD.filter((k) => hand?.[k]);
    const total = cards.reduce((n, k) => n + hand![k]!, 0);
    // my own gifts have a row of their own
    const most = tv ? SHOWN + 1 : SHOWN;
    const row = big ? [] : cards.length > most ? cards.slice(0, most - 1) : cards;
    const rest = big ? 0 : total - row.reduce((n, k) => n + hand![k]!, 0);
    const gone = (!!p.out || closing) && !(points.get(p.id) ?? 0);
    /** how wide the row is, in icons: on the TV they are as large as the plate allows */
    const wide = 1.14 * (row.length + (hand?.miss ? 1 : 0) + (hand?.safe ? 1 : 0)) + row.reduce((n, k) => n + (hand![k]! > 1 ? 0.45 + 0.36 * String(hand![k]).length : 0), 0) + (rest ? 0.5 + 0.36 * String(rest).length : 0);
    const gifts = !gone && (row.length > 0 || hand?.safe || hand?.miss) && (
      <span className="tr-hand" data-testid="tr-hand" style={{ '--u': wide } as CSSProperties} onClick={can ? undefined : () => explain(p.id)}>
        {hand?.miss && (
          <span className="tr-block is-miss" title={t('trento.miss')} role="img" aria-label={t('trento.miss')}>
            <Art sign="💤" />
          </span>
        )}
        {hand?.safe && row.length + (rest ? 1 : 0) < most && (
          <span className="tr-block" title={t('trento.safe1')} role="img" aria-label={t('trento.safe1')}>
            <Art sign="🫧" />
          </span>
        )}
        {row.map((k) => gift(k, hand![k]!))}
        {rest > 0 && <span className="tr-block is-rest">+{rest}</span>}
      </span>
    );
    const marks = (
      <>
        <Shield points={points.get(p.id) ?? p.points} max={v.rules.start} color={color(p.id)} out={gone} />
        {!gone && <TierDie tier={tiers.get(p.id) ?? 0} label={t('dice.' + (tiers.get(p.id) ?? 0))} />}
        {!tv && gifts}
      </>
    );
    const active = (ask ? ask.who : v.turnId) === p.id && !over && !busy;
    const state = (can ? ' is-target' : '') + (hand?.miss && !gone ? ' is-missing' : '') + ((foe === p.id || (all && v.targets.includes(p.id))) && war ? ' is-foe' : '') + (hand?.safe && !gone ? ' is-safe' : '') + (gone ? ' is-out' : '');
    return { can, gone, marks, gifts, active, state };
  };
  const tvSeat = (p: TView['players'][number]): TvPlayer => {
    const { gone, marks, gifts, active, state } = about(p);
    const cups = !!heats && wins(p) > 0 && <span className="tr-cups" data-testid="tr-wins"><Art sign="🏆" />{wins(p)}</span>;
    return {
      id: p.id,
      name: name(p.id),
      mark: cups,
      color: playerColor(p.id),
      active,
      away: gone,
      className: 'tr-tv' + state,
      beside: marks,
      under: gone ? t(p.left ? 'trento.gone' : p.sit ? 'trento.sit' : 'trento.out') : gifts,
    };
  };
  const seatOf = (p: TView['players'][number], big = false) => {
    const { can, gone, marks, active, state } = about(p, big);
    const Tag = (can ? 'button' : 'div') as 'button';
    return (
      <Tag
        key={p.id}
        {...(can ? { type: 'button' as const, onClick: () => act({ t: skipping ? 'skip' : 'strike', who: p.id }), 'data-testid': 'tr-target' } : {})}
        className={'tr-seat' + (active ? ' is-active' : '') + state + (big ? ' is-me' : '')}
        data-seat={p.id}
      >
        {marks}
        <span className="tr-name">
          {!!heats && wins(p) > 0 && (
            <span className="tr-wins" role="img" title={t('trento.wins', { n: wins(p) })} aria-label={t('trento.wins', { n: wins(p) })} data-testid="tr-wins">
              <Art sign="🏆" />
              {wins(p)}
            </span>
          )}
          {name(p.id)}
        </span>
        {gone && <small>{t(p.left ? 'trento.gone' : p.sit ? 'trento.sit' : 'trento.out')}</small>}
      </Tag>
    );
  };

  const arena = (
      <div className="tr-arena">
        {heats > 0 && !closing && (
          <span className="tr-round" data-testid="tr-heat">
            {(v.heat ?? 1) > heats ? t('trento.decider') : t('trento.heat', { n: v.heat ?? 1, of: heats })}
          </span>
        )}
        {might > 1 && !(busy && v.ev.some((e) => e.k === 'fury')) && (
          <span className="tr-round is-fury" data-testid="tr-fury">
            🔥 {t('trento.fury', { n: might })}
          </span>
        )}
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
            <div key={'say' + say.key} className={'tr-say is-' + (say.tone || 'plain')} style={{ animationDuration: sayMs(say) + 'ms' }} data-testid="tr-say">
              <Drawn>{say.text}</Drawn>
            </div>
          )}
        </div>
        {war ? (
          <p className="tr-warline">
            {t('trento.warline', { n: face, d: bites })}
            {(v.attack?.double || v.attack?.steal || all) && <span className="tr-boost"> {v.attack!.double && <Art sign="⚡" />}{v.attack!.steal && <Art sign="🧲" />}{all && <Art sign="☄️" />}</span>}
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
            <Gauge {...gauge} picked={pickSum} gold={(tiers.get(v.phase === 'start' && v.shown ? v.shown.by : v.turnId) ?? 0) === GOLD_TIER} dice={done ? (lastDie ? done.slice(0, -1) : done) : [...v.kept, ...picked.map((i) => v.roll[i]!)]} />
          </>
        )}
      </div>
  );

  return (
    <div className={'tr' + (war ? ' is-war' : '')} ref={root}>
      {tv ? (
        <TvTable players={v.players.map(tvSeat)}>{arena}</TvTable>
      ) : (
        <>
      <div className="tr-seats" data-count={others.length}>
        {others.map((p) => seatOf(p))}
      </div>

          {arena}
        </>
      )}

      {me && (
        <div className={'tr-me' + ((mine && !busy && !ask) || myBlock ? ' is-mine' : '')}>
          {seatOf(me, true)}
          <div className="tr-actions">
            {mine && !busy && v.phase === 'start' && !skipping && (
              <button className="btn btn-gold btn-big" onClick={() => act({ t: 'roll' })} data-testid="tr-roll">
                🎲 {t('trento.roll')}
              </button>
            )}
            {canSkip.length > 0 && (
              <button className="btn btn-ghost" onClick={() => (canSkip.length === 1 ? act({ t: 'skip', who: canSkip[0]! }) : setSkipping(!skipping))} data-testid="tr-skip">
                {!skipping && <Art sign="⏭️" />} {skipping ? t('trento.skipNo') : canSkip.length === 1 ? t('trento.skipOne', { name: name(canSkip[0]!) }) : t('trento.skipUse')}
              </button>
            )}
            {mine && !busy && v.phase === 'pick' &&
              (picked.length ? (
                <button className="btn btn-gold btn-big" onClick={() => act({ t: 'roll', keep: picked })} data-testid="tr-keep">
                  {left ? t(left === 1 ? 'trento.keep1' : 'trento.keep', { n: pickSum, d: left }) : t('trento.stop', { n: sum(v.kept) + pickSum })}
                </button>
              ) : (
                <>
                  <p className="tr-aim tr-tip">{t('trento.tap')}</p>
                  <button className="btn btn-gold btn-big" onClick={() => setPicked(best())} data-testid="tr-best">
                    <Art sign="⭐" /> {t('trento.best')}
                  </button>
                </>
              ))}
            {mine && v.phase === 'pick' && !busy && picked.length < v.roll.length && (
              <button className="btn btn-ghost btn-small" onClick={() => setPicked(v.roll.map((_, i) => i))} data-testid="tr-all">
                {t('trento.all')}
              </button>
            )}
            {mine && v.phase === 'pick' && !busy && count(me, 'reroll') > 0 && (
              <button className="btn btn-ghost btn-small" onClick={() => act({ t: 'reroll' })} data-testid="tr-reroll">
                <Art sign="🔁" /> {t('trento.rerollUse')}
              </button>
            )}
            {mayUse.map((g) => (
              <button key={g} className="btn btn-ghost btn-small tr-use" onClick={() => (sfx('pick'), act({ t: 'use', what: g }))} title={t('trento.' + g)} data-testid={'tr-use-' + g}>
                <Art sign={ICONS[g]} /> {t('trento.prize.' + g)}
              </button>
            ))}
            {mine && !busy && v.phase === 'attack' && foe && (
              <button className="btn btn-big tr-attack" onClick={() => act({ t: 'strike' })} data-testid="tr-strike">
                <Art sign="⚔️" /> {t(v.attack!.hits ? 'trento.again' : 'trento.attack', { n: v.attack!.dice, name: name(foe) })}
              </button>
            )}
            {mine && all && !busy && (
              <button className="btn btn-big tr-attack" onClick={() => act({ t: 'strike' })} data-testid="tr-strike">
                <Art sign="☄️" /> {t('trento.stormGo', { n: v.attack!.dice })}
              </button>
            )}
            {mine && prize?.n === 4 && (
              <>
                <button className="btn btn-gold btn-big" onClick={() => choose('points')} data-testid="tr-prize-points">
                  <Art sign="⭐" /> {t('trento.take', { n: GAIN.four })}
                </button>
                <button className="btn btn-ghost" onClick={() => choose('go')} data-testid="tr-prize-go">
                  {over30 > 0 ? t('trento.goWar', { n: over30 }) : over30 === 0 ? t('trento.goEven', { n: GAIN.even }) : t(count(me, 'ice') ? 'trento.goIce' : 'trento.goUnder', { n: -over30 })}
                </button>
              </>
            )}
            {myBlock && (
              <>
                {!back && (ask!.what !== 'hit' || count(me, 'block') > 0) && (
                  <button className="btn btn-gold btn-big" onClick={() => act({ t: 'block', use: true })} data-testid="tr-block">
                    <Art sign={myLoss ? '🧊' : '🛡️'} /> {t(myLoss ? 'trento.iceUse' : 'trento.blockUse')}
                  </button>
                )}
                {mirror && (
                  <button className="btn btn-gold btn-big" onClick={() => act({ t: 'block', use: 'mirror' })} data-testid="tr-mirror">
                    <Art sign="↩️" /> {t(back ? 'trento.mirrorAgain' : 'trento.mirrorUse')}
                  </button>
                )}
                <button className="btn btn-ghost" onClick={() => act({ t: 'block', use: false })} data-testid="tr-noblock">
                  {t(myLoss ? 'trento.iceKeep' : back ? 'trento.backTake' : 'trento.blockKeep', { n: ask!.hits * (back ? bites : 1) })}
                </button>
              </>
            )}
            {choosing && <p className="tr-aim">{t('trento.aim')}</p>}
            {!mine && !over && me.out > 0 && !busy && <p className="tr-aim">{t(me.sit ? 'trento.watchSit' : heats && (v.heat ?? 1) < heats ? 'trento.watchHeat' : 'trento.watch')}</p>}
          </div>
          {bag.length > 0 && (
            <button type="button" className={'tr-bag' + (bag.length > 5 ? ' is-full' : '')} onClick={() => explain(you)} title={t('trento.bagHelp')} data-nopad data-testid="tr-bag">
              <span>{t('trento.bag')}</span>
              {bag.map((k) => gift(k, hands.get(you)![k]!))}
            </button>
          )}
        </div>
      )}

      {mine && prize?.n === 5 && (
        <div className="tr-heat" data-testid="tr-prize">
          <div className="tr-heat-card tr-prize">
            <div className="tr-prize-dice">
              {v.shown?.dice.map((d, i) => <Die className="tr-die" key={i} value={d} seed={i} tier={GOLD_TIER} state={d === prize.face ? '' : 'dim'} />)}
            </div>
            <h3>{t('trento.prizeTitle')}</h3>
            <div className="tr-prize-list">
              {prizes(v).map((g) => (
                <button key={g} type="button" onClick={() => choose(g)} data-testid={'tr-prize-' + g}>
                  <i><Art sign={ICONS[g as Gift]} /></i>
                  <b>{t('trento.prize.' + g, { n: GAIN.five })}</b>
                  <small>{t('trento.prizeIs.' + g)}</small>
                </button>
              ))}
            </div>
            <p>{t(over30 > 0 ? 'trento.prizeWar' : 'trento.prizeSafe', { n: over30 })}</p>
          </div>
        </div>
      )}
      {heat && (
        <div className="tr-heat" data-testid="tr-heat-card" role="status">
          <div className="tr-heat-card">
            <span className="tr-heat-cup"><Art sign="🏆" /></span>
            <h3>{t(heat.who === you ? 'trento.heatYou' : 'trento.heatWon', { name: name(heat.who) })}</h3>
            <ol>
              {v.players
                .filter((p) => !p.left)
                .sort((a, b) => wins(b) - wins(a))
                .map((p) => (
                  <li key={p.id} className={p.id === heat.who ? 'is-won' : ''}>
                    <i style={{ background: color(p.id) }} />
                    <span>{name(p.id)}</span>
                    <b>{wins(p)}</b>
                  </li>
                ))}
            </ol>
            <p>{heat.decider ? t('trento.heatTie') : t('trento.heatNext', { n: heat.n, of: heats })}</p>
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
          note={exits[0].note ? t('trento.exit.' + exits[0].note) : t('trento.exit.place', { n: exits[0].place + (lang === 'fr' ? 'e' : (['', '', 'nd', 'rd'][exits[0].place] ?? 'th')) })}
          onDone={() => setExits((x) => x.slice(1))}
        />
      )}

      {goldCoach && coach < 0 && me && !me.out && !over && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <h3 className="tr-gold-title">{t('trento.gold.title')}</h3>
            <ul className="tr-gold">
              {[3, 4, 5, 6].map((n) => (
                <li key={n}>
                  <span>{Array.from({ length: n }, (_, i) => <Die className="tr-die" key={i} value={6} seed={i + n} tier={GOLD_TIER} />)}</span>
                  <b>{t('trento.gold.' + n, { n: n === 4 ? GAIN.four : GAIN.jackpot })}</b>
                </li>
              ))}
            </ul>
            <button
              className="btn btn-gold"
              onClick={() => {
                try {
                  localStorage.setItem(COACH_GOLD, '1');
                } catch {
                  /* private mode */
                }
                setGoldCoach(false);
              }}
              data-testid="coach-next"
            >
              {t('trento.coach.go')}
            </button>
          </div>
        </div>
      )}
      {coach >= 0 && me && !over && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <div className="sp-coach-step">{coach + 1} / {COACH_STEPS}</div>
            <div className="tr-peek">
              {coach === 0 && [6, 5, 6].map((d, i) => <Die className="tr-die" key={i} value={d} seed={i} state={i === 1 ? '' : 'picked'} />)}
              {coach === 1 && <Shield points={26} max={30} color={color(you)} />}
              {coach === 3 && <span className="tr-peek-gifts"><Art sign="🎁" /> <b>+{GAIN.even}</b> <Art sign="🔁" /> <Art sign="🧊" /></span>}
              {coach === 2 && [4, 4, 1].map((d, i) => <Die className="tr-die" key={i} value={d} seed={i} state={d === 4 ? 'hit' : 'dim'} />)}
            </div>
            <p className="sp-coach-text">{t('trento.coach.' + (coach + 1), { a: GAIN.even, b: GAIN.six, c: GAIN.out })}</p>
            <button
              className="btn btn-gold"
              onClick={() => {
                if (coach < COACH_STEPS - 1) return setCoach(coach + 1);
                try {
                  localStorage.setItem(COACH, '1');
                  localStorage.setItem(COACH_GIFTS, '1');
                } catch {
                  /* private mode */
                }
                setCoach(-1);
              }}
              data-testid="coach-next"
            >
              {t(coach < COACH_STEPS - 1 ? 'trento.coach.next' : 'trento.coach.go')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
