import { sfx } from '../../sound/sound';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { DView } from '../../../games/checkers/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { usePoint, type PadBoard } from '../../pad/point';
import { useBoard3D } from '../../three/useBoard3D';
import { draughtsPiece } from '../../three/pieces';

const THEME = { light: '#c29763', dark: '#563321', frame: '#4a2d1c', id: 'checkers', coords: false };

/** Standard draughts numbering: dark squares counted from the top-left, row by row. */
function numberer(n: number) {
  const map = new Map<number, number>();
  let k = 0;
  for (let row = n - 1; row >= 0; row--) for (let col = 0; col < n; col++) if ((row + col) % 2 === 0) map.set(row * n + col, ++k);
  return (sq: number) => map.get(sq) ?? 0;
}

export default function CheckersBoard3D({ snap, send, playerName, playerColor }: BoardProps) {
  const { t } = useI18n();
  const v = snap.view as DView;
  const n = v.rules.n;
  const you = v.you;
  const { host, board, failed } = useBoard3D(n, draughtsPiece, THEME, you === 'b');
  const [path, setPath] = useState<number[]>([]);
  const [view, setView] = useState<'3d' | 'top'>('3d');
  const [locked, setLocked] = useState(false);
  useEffect(() => setLocked(!!board?.locked), [board]);
  const [confirmResign, setConfirmResign] = useState(false);
  const seen = useRef(-1);
  const listRef = useRef<HTMLOListElement>(null);
  const num = useMemo(() => numberer(n), [n]);

  const myTurn = !v.end && you === v.turn;
  const last = v.history[v.history.length - 1];
  const mustTake = v.legal.length > 0 && v.legal[0]!.taken.length > 0;

  useEffect(() => {
    if (!board) return;
    const k = v.history.length;
    const anim = seen.current >= 0 && k === seen.current + 1 && last ? { path: last.path, captured: last.taken } : null;
    seen.current = k;
    board.sync(v.board, anim);
    setPath([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, snap.rev]);

  // moves that continue the squares tapped so far
  const matching = useMemo(() => v.legal.filter((m) => path.every((s, i) => m.path[i] === s)), [v.legal, path]);

  // a gamepad: this phone's own (it presses squares), or the one the TV shows
  const point = usePoint()?.board;
  useEffect(() => {
    if (host.current)
      (host.current as PadBoard).pad = {
        n,
        dark: true,
        start: you === 'b' ? n * n - 1 - 2 * n - (n / 2) - ((n / 2) % 2 ? 1 : 0) : 2 * n + n / 2 - ((n / 2) % 2 ? 1 : 0),
        press: (sq) => board?.onSquare(sq),
        cancel: () => setPath([]),
        state: () => ({
          sel: path.length ? path[path.length - 1]! : null,
          targets: path.length ? [...new Set(matching.map((m) => m.path[path.length]).filter((x): x is number => x !== undefined))] : mustTake && myTurn ? [...new Set(v.legal.map((m) => m.path[0]!))] : [],
          captures: path.length > 1 ? (matching[0]?.taken.slice(0, path.length - 1) ?? []) : [],
        }),
      };
  });

  useEffect(() => {
    if (!board) return;
    if (point) return board.setHighlights({ selected: point.sel, targets: point.targets, captures: point.captures, cursor: point.at, last: last ? [last.path[0]!, last.path[last.path.length - 1]!] : [] });
    const next = path.length ? [...new Set(matching.map((m) => m.path[path.length]).filter((x): x is number => x !== undefined))] : [];
    const takenSoFar = path.length > 1 ? (matching[0]?.taken.slice(0, path.length - 1) ?? []) : [];
    board.setHighlights({
      selected: path.length ? path[path.length - 1] : null,
      targets: next,
      captures: takenSoFar,
      movable: myTurn && !path.length && mustTake ? [...new Set(v.legal.map((m) => m.path[0]!))] : [],
      last: last ? [last.path[0]!, last.path[last.path.length - 1]!] : [],
    });
  }, [board, path, matching, last, myTurn, mustTake, v.legal, point]);

  useEffect(() => board?.setView(view), [board, view]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, left: listRef.current.scrollWidth, behavior: 'smooth' });
  }, [v.history.length]);

  // the live checks read the legal moves from the board element
  useEffect(() => {
    if (host.current) (host.current as unknown as { legal?: unknown }).legal = v.legal;
  }, [host, v.legal]);

  const live = useRef({ path, myTurn, legal: v.legal });
  live.current = { path, myTurn, legal: v.legal };
  useEffect(() => {
    if (!board) return;
    board.onSquare = (sq) => {
      const { path, myTurn, legal } = live.current;
      if (!myTurn || board.busy) return;
      const set = (p: number[]) => {
        if (p.length) sfx('pick');
        live.current.path = p;
        setPath(p);
      };
      if (path.length) {
        const ext = [...path, sq];
        const ms = legal.filter((m) => ext.every((s, i) => m.path[i] === s));
        if (ms.length) {
          const done = ms.find((m) => m.path.length === ext.length);
          if (done && ms.every((m) => m.path.length === ext.length)) {
            set([]);
            send({ t: 'action', action: { t: 'move', path: done.path } });
          } else set(ext);
          return;
        }
        if (path.length > 1) return; // in the middle of a jump sequence: only landings count
      }
      set(legal.some((m) => m.path[0] === sq) && path[0] !== sq ? [sq] : []);
    };
  }, [board, send]);

  const idOf = (c: 'w' | 'b') => (c === 'w' ? v.white : v.black);
  const meColor = you ?? 'w';
  const oppColor = meColor === 'w' ? 'b' : 'w';
  const byId = new Map(snap.players.map((p) => [p.id, p]));
  const sideName = (c: 'w' | 'b') => t(c === 'w' ? 'checkers.light' : 'checkers.dark');
  const count = (c: 'w' | 'b') => v.board.filter((p) => p && p[0] === c).length;
  const start = n === 8 ? 12 : n === 10 ? 20 : 30;

  const turnId = idOf(v.turn);
  const status = v.end
    ? t(`checkers.end.${v.end.reason}`)
    : myTurn
      ? path.length > 1
        ? t('checkers.keepJumping')
        : mustTake
          ? t('checkers.mustTake')
          : t('checkers.yourMove')
      : byId.get(turnId)?.bot
        ? t('checkers.thinking', { name: playerName(turnId) })
        : t('checkers.theirMove', { name: playerName(turnId) });

  // a function and not a component: React would build the face again at every move
  const bar = (c: 'w' | 'b', mine: boolean) => {
    const id = idOf(c);
    const lost = start - count(c === 'w' ? 'b' : 'w');
    return (
      <div className={'chess-bar' + (v.turn === c && !v.end ? ' is-active' : '') + (mine ? ' is-me' : '')}>
        <Avatar name={playerName(id)} color={playerColor(id)} size={34} />
        <div className="chess-bar-name">
          <b>{playerName(id)}</b>
          <span className={'chess-side-chip side-' + c}>{sideName(c)}</span>
        </div>
        <div className="chess-taken dames-taken" aria-label="captured">
          {lost > 0 && (
            <>
              <i className={'disc disc-' + (c === 'w' ? 'b' : 'w')} />
              <em>×{lost}</em>
            </>
          )}
        </div>
      </div>
    );
  };

  const fmtMove = (h: DView['history'][number]) => h.path.map(num).join(h.taken.length ? '×' : '-') + (h.crowned ? ' ♛' : '');
  const pairs: [string, string | undefined][] = [];
  for (let i = 0; i < v.history.length; i += 2) pairs.push([fmtMove(v.history[i]!), v.history[i + 1] ? fmtMove(v.history[i + 1]!) : undefined]);

  return (
    <div className="chess dames">
      <div className="chess-stage">
        {bar(oppColor, false)}
        <div className={'board3d' + (failed ? ' is-failed' : '')} ref={host} data-testid="board3d">
          <div className="board3d-tools">
            <button className="btn btn-ghost btn-small" onClick={() => (setLocked(false), setView(view === '3d' ? 'top' : '3d'))} data-testid="view">
              {view === '3d' ? '⬒ ' + t('checkers.viewTop') : '◈ ' + t('checkers.view3d')}
            </button>
            <button
              className={'btn btn-ghost btn-small b3d-lock' + (locked ? ' is-on' : '')}
              onClick={() => {
                board?.setLocked(!locked);
                setLocked(!locked);
              }}
              aria-pressed={locked}
              title={t(locked ? 'board3d.unlockHint' : 'board3d.lockHint')}
              data-testid="lock"
            >
              {locked ? '🔒 ' + t('board3d.locked') : '🔓 ' + t('board3d.lock')}
            </button>
          </div>
        </div>
        {bar(meColor, !!you)}
      </div>

      <aside className="chess-side">
        <div key={status} className={'turn-banner chess-status' + (myTurn ? ' is-mine' : '')} data-testid="status">
          {status}
        </div>
        <p className="muted small dames-rules">{t('checkers.opt.' + v.rules.variant)}</p>
        {!you && <p className="muted small">{t('checkers.spectating')}</p>}
        {v.drawOffer && you && v.drawOffer !== you && !v.end && (
          <div className="notice notice-gold draw-ask">
            <span>{t('checkers.drawAsk', { name: playerName(idOf(v.drawOffer)) })}</span>
            <span className="row">
              <button className="btn btn-gold btn-small" onClick={() => send({ t: 'action', action: { t: 'answerDraw', accept: true } })}>
                {t('checkers.accept')}
              </button>
              <button className="btn btn-ghost btn-small" onClick={() => send({ t: 'action', action: { t: 'answerDraw', accept: false } })}>
                {t('checkers.decline')}
              </button>
            </span>
          </div>
        )}
        {v.drawOffer === you && you && !v.end && <p className="muted small">{t('checkers.drawOffered')}</p>}
        <div className="chess-moves">
          <h3 className="section-title">{t('checkers.moves')}</h3>
          {pairs.length === 0 ? (
            <p className="muted small">{t('checkers.opens.' + v.rules.first)}</p>
          ) : (
            <ol ref={listRef} data-testid="moves">
              {pairs.map(([a, b], i) => (
                <li key={i} className={i === pairs.length - 1 ? 'is-last' : ''}>
                  <span className="mv-n">{i + 1}.</span>
                  <span className="mv">{a}</span>
                  <span className="mv">{b ?? ''}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        {you && !v.end && (
          <div className="chess-actions">
            <button className="btn btn-ghost btn-small" disabled={!!v.drawOffer} onClick={() => send({ t: 'action', action: { t: 'offerDraw' } })}>
              ½ {t('checkers.offerDraw')}
            </button>
            {confirmResign ? (
              <span className="row">
                <button className="btn btn-small btn-danger" onClick={() => send({ t: 'action', action: { t: 'resign' } })} data-testid="resign-yes">
                  {t('checkers.resignSure')}
                </button>
                <button className="btn btn-ghost btn-small" onClick={() => setConfirmResign(false)}>
                  ✕
                </button>
              </span>
            ) : (
              <button className="btn btn-ghost btn-small" onClick={() => setConfirmResign(true)} data-testid="resign">
                ⚑ {t('checkers.resign')}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
