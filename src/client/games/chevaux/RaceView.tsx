import { usePoint } from '../../pad/point';
import { sfx } from '../../sound/sound';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import { EXIT_MS, HIT_MS, HOME_MS, HOP_MS, ROLL_MS, STABLE, cellOf, hasShelters, homeAt, homeCount, type CAction, type CView, type Move } from '../../../games/chevaux/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { Die, useDicePictures } from '../../ui/Die';
import { onLoss } from '../../three/loss';
import { RaceBoard } from '../../three/race/RaceBoard';
import { GOLD, burst, fountain, rays, shake, wave } from '../finalo/fx';
import { DIE_SKINS, HORSE_COLORS } from './colors';
import '../../finalo.css';

const COACH = 'tgos.chevaux.coach';

export default function RaceView({ snap, send, playerName: fullName, playerColor }: BoardProps) {
  const { t } = useI18n();
  useDicePictures();
  const v = snap.view as CView;
  const you = snap.you;
  const name = (id: string) => fullName(id).replace(/^🤖\s*/, '');
  const color = (id: string) => HORSE_COLORS[playerColor(id) % HORSE_COLORS.length]!;
  const over = snap.status === 'ended';
  const mine = v.turnId === you && !over;
  const me = v.players.find((p) => p.id === you);
  const riders = () => v.players.map((p) => ({ id: p.id, arm: p.arm, color: color(p.id), horses: p.horses }));

  /* ---------- the 3D table, built again for a new set of players ---------- */
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const [board, setBoard] = useState<RaceBoard | null>(null);
  const [failed, setFailed] = useState(false);
  const [built, setBuilt] = useState(0);
  const table = v.players.map((p) => p.id + p.arm + color(p.id) + p.horses.length).join() + v.arms;
  useEffect(() => {
    let b: RaceBoard | null = null, gone = false, calm = () => {};
    // the numbers on the stairs are drawn with the display font
    void document.fonts.load('700 20px Cinzel').catch(() => {}).then(() => {
      if (gone || !host.current) return;
      try {
        b = new RaceBoard(host.current, v.arms, me?.arm ?? 0, riders());
      } catch (e) {
        console.error('3D board unavailable', e);
        return setFailed(true);
      }
      const place = () => {
        for (const el of tags.current?.children ?? []) {
          const p = b!.nameSpot(Number((el as HTMLElement).dataset.arm));
          (el as HTMLElement).style.transform = `translate(-50%, -50%) translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        }
      };
      b.onFrame = place;
      calm = onLoss(host.current.querySelector('canvas')!, () => setBuilt((k) => k + 1));
      setBoard(b);
    });
    return () => {
      gone = true;
      calm();
      b?.dispose();
      setBoard(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, built]);
  const [view, setView] = useState<'3d' | 'top'>('3d');
  const [locked, setLocked] = useState(false);
  useEffect(() => setLocked(!!board?.locked), [board]);
  useEffect(() => board?.setView(view), [board, view]);

  /* ---------- show every move: the throw, the hops, then what they do ---------- */
  const [busy, setBusy] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [thrown, setThrown] = useState<{ by: string; die: number; n: number } | null>(v.die ? { by: v.turnId, die: v.die, n: 0 } : null);
  const [say, setSay] = useState<{ key: number; text: string; tone: string } | null>(null);
  const [homes, setHomes] = useState(() => new Map(v.players.map((p) => [p.id, homeCount(v, p)])));
  const seen = useRef(v.seq);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const settle = () => {
    setBusy(false);
    setRolling(false);
    setHomes(new Map(v.players.map((p) => [p.id, homeCount(v, p)])));
    board?.sync(riders());
  };
  useLayoutEffect(() => {
    const old = seen.current;
    seen.current = v.seq;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    v.players.forEach((p) => p.left && board?.retire(p.id));
    if (!board || v.seq !== old + 1 || document.hidden) {
      setThrown(v.die ? { by: v.turnId, die: v.die, n: v.seq } : null);
      return settle();
    }
    const later = (ms: number, f: () => void) => timers.current.push(setTimeout(f, ms));
    const tell = (text: string, tone = '') => setSay({ key: v.seq + Math.random(), text, tone });
    let at = 0;
    if (v.ev.length) {
      setBusy(true);
      board.setMoves(you, []);
    }
    for (const e of v.ev) {
      if (e.k === 'roll') {
        setThrown({ by: e.by, die: e.die, n: v.seq });
        setRolling(true);
        sfx('die');
        later(ROLL_MS - 60, () => setRolling(false));
        at += ROLL_MS;
      } else if (e.k === 'move') {
        const by = e.by;
        later(at, () => {
          if (e.from === STABLE) sfx('whoosh');
          board.move(by, e.horse, e.from, e.to);
          if (e.from === STABLE && !v.ev.some((x) => x.k === 'hit')) tell(by === you ? t('chevaux.say.outYou') : t('chevaux.say.out', { name: name(by) }));
        });
        at += e.from === STABLE ? EXIT_MS : (e.to - e.from) * HOP_MS + 120;
      } else if (e.k === 'hit') {
        later(at - 60, () => {
          const b = board.horseBox(e.who, e.horse);
          burst(b, [color(e.who), '#fff', '#ffd75a', color(e.who)], 46, 1.3);
          wave(b, color(e.by), 1.5);
          shake(host.current, 0.8);
          board.sendBack(e.who, e.horse);
          tell(e.who === you ? t('chevaux.say.hitYou', { by: name(e.by) }) : e.by === you ? t('chevaux.say.hitMe', { who: name(e.who) }) : t('chevaux.say.hit', { by: name(e.by), who: name(e.who) }), e.who === you ? 'bad' : 'gold');
        });
        at += HIT_MS;
      } else if (e.k === 'home') {
        later(at, () => {
          const b = board.middleBox();
          board.comeHome(e.by, e.horse);
          rays(b);
          fountain(b, [...GOLD, color(e.by), '#fff'], 90);
          setHomes((m) => new Map(m).set(e.by, e.n));
          tell(e.by === you ? t('chevaux.say.homeYou') : t('chevaux.say.home', { name: name(e.by) }), 'gold');
        });
        at += HOME_MS;
      } else if (e.k === 'stuck') {
        if (e.by === you)
          later(at, () => {
            const p = v.players.find((x) => x.id === you)!;
            const waiting = p.horses.every((h) => h === STABLE || h === homeAt(v));
            tell(t(waiting ? (v.rules.pace === 'quick' ? 'chevaux.say.need5' : 'chevaux.say.need6') : 'chevaux.say.stuck'));
          });
        at += 250;
      }
    }
    later(at, settle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.seq, board]);
  useEffect(() => {
    if (!say) return;
    const id = setTimeout(() => setSay(null), 1900);
    return () => clearTimeout(id);
  }, [say]);

  /* ---------- playing ---------- */
  const act = (a: CAction) => send({ t: 'action', action: a });
  const choosing = mine && !busy && v.phase === 'move';
  // on the TV: the horse that a gamepad points at
  const point = usePoint();
  const aim = point && /^ch-move-(\d+)$/.exec(point.items[point.at]?.k ?? '');
  const aimed = aim ? Number(aim[1]) : null;
  const called = mine && !busy && v.phase !== 'move';
  useEffect(() => void (called && sfx('turn')), [called]);
  useEffect(() => board?.setTurn(over || busy ? null : (v.players.find((p) => p.id === v.turnId)?.arm ?? null)), [board, over, busy, v.turnId, v.players]);
  useEffect(() => {
    if (!board) return;
    if (aimed !== null) board.setMoves(v.turnId, busy ? [] : v.moves.filter((m) => m.horse === aimed));
    else board.setMoves(you, choosing ? v.moves : []);
    board.onPick = (horse) => choosing && act({ t: 'move', horse });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, choosing, v.seq, aimed, busy]);
  const label = (m: Move) => {
    const foot = v.lap - 1;
    const cell = me ? cellOf(v, me.arm, m.to) : -1;
    const foe = cell < 0 ? undefined : v.players.find((p) => p.id !== you && p.horses.some((h) => cellOf(v, p.arm, h) === cell));
    if (foe) return ['⚔️', t('chevaux.go.hit', { name: name(foe.id) })];
    if (m.from === STABLE) return ['🚪', t('chevaux.go.exit')];
    if (m.to === homeAt(v)) return ['🏆', t('chevaux.go.home')];
    if (m.to > foot) return ['🪜', t('chevaux.go.climb', { n: m.to - foot })];
    if (m.to === foot) return ['🪜', t('chevaux.go.foot')];
    return ['🐎', t('chevaux.go.run', { n: m.to + 1, of: v.lap })];
  };

  const [coach, setCoach] = useState(() => {
    try {
      return localStorage.getItem(COACH) ? -1 : 0;
    } catch {
      return -1;
    }
  });
  const pages = useMemo(() => {
    const q = v.rules.pace === 'quick' ? 'q' : '';
    return ['1' + q, '2', '3' + q, ...(hasShelters(v.arms) ? ['4'] : [])];
  }, [v.rules.pace, v.arms]);

  const isBot = !!snap.players.find((p) => p.id === v.turnId)?.bot;
  const again = v.ev.some((e) => e.k === 'again');
  const status = over || busy
    ? ' '
    : mine
      ? t(v.phase === 'move' ? 'chevaux.yourMove' : again ? 'chevaux.again' : 'chevaux.yourRoll')
      : t(isBot ? 'chevaux.thinking' : 'chevaux.theirTurn', { name: name(v.turnId) });
  const active = busy && thrown ? thrown.by : v.turnId;

  return (
    <div className="ch" ref={root} data-players={v.players.length}>
      <div className={'board3d ch-board' + (failed ? ' is-failed' : '')} ref={host} data-testid="race">
        <div className="ch-tags" ref={tags} aria-hidden>
          {v.players.map((p) => (
            <span key={p.id} data-arm={p.arm} className={'ch-tag' + (active === p.id && !over ? ' is-active' : '') + (p.left ? ' is-left' : '')} style={{ ['--c' as any]: color(p.id) }}>
              {name(p.id)}
            </span>
          ))}
        </div>
        <div className="board3d-tools">
          <button className="btn btn-ghost btn-small" onClick={() => (setLocked(false), setView(view === '3d' ? 'top' : '3d'))} aria-label={t(view === '3d' ? 'chevaux.viewTop' : 'chevaux.view3d')} data-testid="view">
            {view === '3d' ? '⬒' : '◈'}<span className="ch-lbl"> {t(view === '3d' ? 'chevaux.viewTop' : 'chevaux.view3d')}</span>
          </button>
          <button
            className={'btn btn-ghost btn-small b3d-lock' + (locked ? ' is-on' : '')}
            onClick={() => {
              board?.setLocked(!locked);
              setLocked(!locked);
            }}
            aria-pressed={locked}
            aria-label={t(locked ? 'board3d.locked' : 'board3d.lock')}
            title={t(locked ? 'board3d.unlockHint' : 'board3d.lockHint')}
            data-testid="lock"
          >
            {locked ? '🔒' : '🔓'}<span className="ch-lbl"> {t(locked ? 'board3d.locked' : 'board3d.lock')}</span>
          </button>
        </div>
        {say && (
          <div key={say.key} className={'ch-say is-' + (say.tone || 'plain')} role="status" data-testid="ch-say">
            {say.text}
          </div>
        )}
      </div>

      <aside className={'ch-side' + (mine && !busy ? ' is-mine' : '')}>
        <div className="ch-play">
          <div className="ch-tray" data-testid="ch-tray">
            {thrown ? (
              <Die key={thrown.n} className="ch-die" value={thrown.die} seed={thrown.n} skin={DIE_SKINS[playerColor(thrown.by) % DIE_SKINS.length]} rolling={rolling} testId="ch-die" />
            ) : (
              <span className="ch-ghost" />
            )}
          </div>
          <div className="ch-act">
            <div key={status} className={'turn-banner ch-status' + (mine && !busy ? ' is-mine' : '')} role="status" data-testid="ch-status">
              {status}
            </div>
            {mine && !busy && v.phase === 'roll' && (
              <button className="btn btn-gold btn-big" onClick={() => act({ t: 'roll' })} data-testid="ch-roll">
                🎲 {t('chevaux.roll')}
              </button>
            )}
          </div>
        </div>
        {choosing && (
          <div className="ch-moves">
            <p className="muted small">{t('chevaux.tap')}</p>
            {v.moves.map((m) => {
              const [icon, text] = label(m);
              return (
                <button key={m.horse} className="btn btn-small" onClick={() => act({ t: 'move', horse: m.horse })} data-testid={'ch-move-' + m.horse}>
                  <span aria-hidden>{icon}</span> {text}
                </button>
              );
            })}
          </div>
        )}
        <ul className="ch-list">
          {v.players.map((p) => (
            <li key={p.id} data-seat={p.id} className={(active === p.id && !over ? 'is-active' : '') + (p.left ? ' is-left' : '')} style={{ ['--c' as any]: color(p.id) }}>
              <Avatar name={name(p.id)} color={playerColor(p.id)} size={30} />
              <b>{name(p.id)}</b>
              {p.left ? (
                <small>{t('chevaux.gone')}</small>
              ) : (
                <span className="ch-homes" role="img" aria-label={t('chevaux.home', { n: homes.get(p.id) ?? 0, of: p.horses.length })}>
                  {p.horses.map((_, i) => (
                    <i key={i} className={i < (homes.get(p.id) ?? 0) ? 'is-home' : ''} />
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      </aside>

      {coach >= 0 && me && !over && (
        <div className="modal-back sp-overlay">
          <div className="modal sp-coach" data-testid="coach">
            <div className="sp-coach-step">{coach + 1} / {pages.length}</div>
            <div className="ch-peek" aria-hidden>
              {pages[coach]!.startsWith('1') && <Die value={6} seed={2} skin="amber" />}
              {pages[coach] === '2' && <span>🐎 💥 🐎</span>}
              {pages[coach]!.startsWith('3') && <span className="ch-stairs">{[1, 2, 3, 4, 5, 6].map((n) => <i key={n} style={{ ['--n' as any]: n }}>{n}</i>)}</span>}
              {pages[coach] === '4' && <span className="ch-shoe" />}
            </div>
            <p className="sp-coach-text">{t('chevaux.coach.' + pages[coach])}</p>
            <button
              className="btn btn-gold"
              onClick={() => {
                if (coach < pages.length - 1) return setCoach(coach + 1);
                try {
                  localStorage.setItem(COACH, '1');
                } catch {
                  /* private mode */
                }
                setCoach(-1);
              }}
              data-testid="coach-next"
            >
              {t(coach < pages.length - 1 ? 'chevaux.coach.next' : 'chevaux.coach.go')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
