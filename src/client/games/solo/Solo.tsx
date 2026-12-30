import { sfx } from '../../sound/sound';
import { EndStage } from '../../ui/Podium';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ClientMsg, RoomSnapshot } from '../../../shared/types';
import { GAMES } from '../../../games/registry';
import { useI18n } from '../../i18n';
import { useTv } from '../../tv/on';
import { usePoint } from '../../pad/point';
import { LevelBars, LevelPicker } from '../../ui/Level';
import { clockOf, mmss, record, saveResult, useClock, type SoloInfo } from './records';

export type SoloView = { deal: number; level: string; solo: SoloInfo };

const PATHS: Record<string, string> = {
  new: 'M12 5v14M5 12h14',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12h-1',
  hint: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z',
  shuffle: 'M4 7h3l10 10h3M4 17h3l3-3M14 10l3-3h3M18 4l3 3-3 3M18 14l3 3-3 3',
  finish: 'M5 21V4M5 5h13l-3 4 3 4H5',
  note: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  erase: 'M8 19h11M5 15l8-9 6 5-7 8H8z',
  deal: 'M5 8h9v12H5zM9 8V4h10v13h-5',
};
export function Icon({ name }: { name: string }) {
  return (
    <svg className="sicon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} transform={name === 'undo' ? 'translate(1 -3)' : undefined} />
    </svg>
  );
}

export interface Tool {
  id: string;
  label: string;
  onClick(): void;
  disabled?: boolean;
  on?: boolean;
  glow?: boolean;
  badge?: ReactNode;
  icon?: string;
}

/** Frame shared by every one-player game: facts on top, the board, a message line, the tools. */
export function SoloFrame({
  snap,
  send,
  tools,
  facts,
  message,
  tell,
  main = 'hint',
  children,
}: {
  snap: RoomSnapshot;
  send(m: ClientMsg): void;
  tools: Tool[];
  /** 'extra' facts are left out on narrow screens */
  facts: [string, ReactNode, 'extra'?][];
  message?: ReactNode;
  /** what the TV must know of what is going on in this hand (a card picked up): it comes with the gamepad's news, see `useTold` */
  tell?: string;
  /** the tool that the gamepad's green button presses */
  main?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [sheet, setSheet] = useState(false);
  const v = snap.view as SoloView;
  const ms = useClock(snap.gameId, v.deal, snap.status === 'playing');
  const act = (a: string) => send({ t: 'action', action: { t: a } });
  const canUndo = !!(snap.view as { canUndo?: boolean }).canUndo;
  const live = snap.status === 'playing';
  const tv = useTv();

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!live || sheet || e.altKey || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'z' && canUndo) act('undo');
      else if (k === 'h' && !e.ctrlKey && !e.metaKey) act('hint');
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const all: Tool[] = [
    { id: 'new', label: t('solo.new'), onClick: () => setSheet(true) },
    { id: 'undo', label: t('solo.undo'), onClick: () => act('undo'), disabled: !canUndo || !live, badge: (snap.view as { undos?: number }).undos },
    { id: 'hint', label: t('solo.hint'), onClick: () => act('hint'), disabled: !live },
    ...tools,
  ];
  return (
    <div className={'solo solo-' + snap.gameId} data-pad-tell={tell}>
      <div className="solo-facts">
        {!tv && (
          <span className="solo-fact">
            <small>{t('solo.time')}</small>
            <b className="mono-n">{mmss(ms)}</b>
          </span>
        )}
        <button className={'solo-level lv-' + v.level} onClick={() => setSheet(true)} title={t('level.title')} data-testid="solo-level">
          <LevelBars value={v.level} />
          {t('level.' + v.level)}
        </button>
        {facts.map(([k, x, extra]) => (
          <span key={k} className={'solo-fact' + (extra ? ' is-extra' : '')}>
            <small>{k}</small>
            <b className="mono-n">{x}</b>
          </span>
        ))}
      </div>
      <div className="solo-stage">{children}</div>
      <div className="solo-msg" role="status">
        {message}
      </div>
      <div className="solo-tools" data-pad-stay>
        {all.map((x) => (
          <button key={x.id} className={'stool' + (x.on ? ' is-on' : '') + (x.glow ? ' is-glow' : '')} onClick={x.onClick} disabled={x.disabled} data-testid={'tool-' + x.id} data-pad-name={x.label} data-pad-main={x.id === main || undefined} aria-pressed={x.on}>
            <Icon name={x.icon ?? x.id} />
            <span>{x.label}</span>
            {x.badge !== undefined && <i className="stool-badge">{x.badge}</i>}
          </button>
        ))}
      </div>
      {sheet && <NewSheet snap={snap} send={send} onClose={() => setSheet(false)} />}
    </div>
  );
}

function NewSheet({ snap, send, onClose }: { snap: RoomSnapshot; send(m: ClientMsg): void; onClose(): void }) {
  const { t } = useI18n();
  const game = GAMES[snap.gameId];
  const [opts, setOpts] = useState(snap.options);
  const live = snap.status === 'playing';
  const level = game.options.find((o) => o.key === 'level');
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal solo-sheet" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{t('solo.newTitle')}</h2>
        {level && (
          <>
            <span className="field-label">{t('level.title')}</span>
            <LevelPicker def={level} value={opts.level} info={(l) => t(`${snap.gameId}.level.${l}`)} onPick={(v) => setOpts({ ...opts, level: v })} />
          </>
        )}
        {game.options.filter((o) => o !== level && (!o.when || o.when(opts))).map((o) => (
          <div key={o.key}>
            <span className="field-label">{t(`${snap.gameId}.${o.label}`)}</span>
            <div className="chips">
              {o.choices.map((c) => (
                <button key={String(c.value)} className={'chip' + (opts[o.key] === c.value ? ' is-on' : '')} onClick={() => setOpts({ ...opts, [o.key]: c.value })} data-testid={`opt-${o.key}-${c.value}`}>
                  {t(`${snap.gameId}.${c.label}`)}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button
          className="btn btn-gold btn-wide"
          data-testid="new-deal"
          onClick={() => {
            send({ t: 'newDeal', options: opts });
            onClose();
          }}
        >
          {t('solo.start')}
        </button>
        {live && snap.gameId !== 'blocks' && (
          <button
            className="btn btn-wide"
            data-testid="restart"
            onClick={() => {
              send({ t: 'action', action: { t: 'restart' } });
              onClose();
            }}
          >
            {t('solo.restart')}
          </button>
        )}
        <button className="btn btn-ghost btn-wide" onClick={onClose}>
          {t('solo.keep')}
        </button>
      </div>
    </div>
  );
}

/** End of a one-player game: this game's numbers next to the player's own records. */
export function SoloEnd({ snap, live, send, onPeek, onAnother, onLeave, calm }: { snap: RoomSnapshot; live: boolean; send(m: ClientMsg): void; onPeek(): void; onAnother?(): void; onLeave?(): void; calm?: boolean }) {
  const { t, lang } = useI18n();
  const v = snap.view as SoloView;
  const [{ rec, fell, ms }] = useState(() => {
    const time = clockOf(snap.gameId, v.deal);
    return { ...saveResult(snap.gameId, v.deal, v.solo, time), ms: time };
  });
  const n = (x: number) => x.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA');
  const scored = v.solo.score !== undefined;
  const rows: [string, string, string, boolean][] = [];
  if (scored) rows.push([t('solo.score'), n(v.solo.score!), n(rec.bestScore ?? 0), fell.score]);
  if (v.solo.won) {
    rows.push([t('solo.time'), mmss(ms), mmss(rec.bestMs ?? ms), fell.time]);
    rows.push([t('solo.moves'), n(v.solo.moves ?? 0), n(rec.bestMoves ?? 0), fell.moves]);
  }
  const isRecord = fell.time || fell.moves || fell.score;
  // a win or a record earns the cup; otherwise just the numbers
  const me = snap.players.find((p) => p.id === snap.you);
  const cup = v.solo.won || isRecord;
  useEffect(() => void (live && !cup && sfx('bad')), []);
  const card = (
    <div className={(onLeave ? 'rc-over' : 'modal') + ' end solo-end'} role="dialog" data-testid="end">
      <div className="solo-medal" aria-hidden>
        {isRecord ? '🏆' : v.solo.won ? '🌟' : '🪵'}
      </div>
      <h2 className="end-title">{t(isRecord ? 'solo.newRecord' : v.solo.won ? 'end.youWin' : 'solo.over')}</h2>
      {cup && <p className="pod-trophy">{t(`trophy.${snap.gameId}`)}</p>}
      <p className={'solo-end-level lv-' + v.level}>
        <LevelBars value={v.level} />
        {t('level.' + v.level)}
      </p>
      {!v.solo.won && <p className="end-reason">{t(`${snap.gameId}.over`)}</p>}
      <table className="solo-table">
        <thead>
          <tr>
            <th />
            <th>{t('solo.thisGame')}</th>
            <th>{t('solo.best')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([a, b, c, hot]) => (
            <tr key={a} className={hot ? 'is-hot' : ''}>
              <th>{a}</th>
              <td>{b}</td>
              <td>{c}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small solo-count">{scored && !v.solo.won ? t('solo.played', { n: rec.games }) : t('solo.wins', { n: rec.wins })}</p>
      <div className="end-row">
        <button className="btn btn-gold btn-big" onClick={() => send({ t: 'newDeal' })} disabled={calm === false} data-pad-first={onLeave ? '' : undefined} data-testid="again">
          {t('solo.start')}
        </button>
        {onAnother && (
          <button className="btn btn-ghost" onClick={onAnother} disabled={calm === false} data-testid="end-another">
            {t('room.another')}
          </button>
        )}
        {onLeave ? (
          <button className="btn btn-ghost" onClick={onLeave} data-testid="end-leave">
            {t('pad.leave')}
          </button>
        ) : (
          <button className="btn btn-ghost btn-small" onClick={onPeek} data-testid="peek">
            {t('end.seeBoard')}
          </button>
        )}
      </div>
    </div>
  );
  // on the controller's own screen; the show is on the TV
  if (onLeave) return card;
  return (
    <EndStage live={live} data={cup ? { gameId: snap.gameId, you: snap.you, entries: [{ id: snap.you, name: me && me.name !== 'Solo' ? me.name : 'Bravo', place: 1, color: '#0a5cff', avatar: me?.avatar }] } : null}>
      {card}
    </EndStage>
  );
}

/** On the TV: what the player's own screen tells (`tell` of SoloFrame), with a mark in front that says what kind of news it is. */
export function useTold(kind: string): string | null {
  const tv = useTv();
  const s = usePoint()?.tell;
  return tv && s?.startsWith(kind) ? s.slice(kind.length) : null;
}

/** The console's screen shows the board smaller (`zoom`): how much, for fingers that drag. */
export const scaleOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1;

/** Size of an element, kept up to date. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => set((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
