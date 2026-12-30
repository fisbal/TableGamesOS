import { sfx } from '../../sound/sound';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardProps } from '../registry';
import type { CView, Kind, Move } from '../../../games/chess/logic';
import { useI18n } from '../../i18n';
import { Avatar } from '../../ui/Avatar';
import { usePoint, type PadBoard } from '../../pad/point';
import { useBoard3D } from '../../three/useBoard3D';
import { chessPiece } from '../../three/pieces';
import type { MoveAnim } from '../../three/Board3D';

const THEME = { light: '#c29763', dark: '#563321', frame: '#4a2d1c', id: 'chess' };
const GLYPH: Record<string, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export default function ChessBoard3D({ snap, send, playerName, playerColor }: BoardProps) {
  const { t } = useI18n();
  const v = snap.view as CView;
  const you = v.you;
  const flipped = you === 'b';
  const { host, board, failed } = useBoard3D(8, chessPiece, THEME, flipped);
  const [sel, setSel] = useState<number | null>(null);
  const [promo, setPromo] = useState<Move | null>(null);
  const [view, setView] = useState<'3d' | 'top'>('3d');
  const [locked, setLocked] = useState(false);
  useEffect(() => setLocked(!!board?.locked), [board]);
  const [confirmResign, setConfirmResign] = useState(false);
  const seen = useRef<number>(-1);
  const listRef = useRef<HTMLOListElement>(null);

  const myTurn = !v.end && you === v.turn;
  const last = v.history[v.history.length - 1];

  // play out the newest move, or just place everything on first show / rematch
  useEffect(() => {
    if (!board) return;
    const n = v.history.length;
    let anim: MoveAnim | null = null;
    if (seen.current >= 0 && n === seen.current + 1 && last) {
      const captured = last.captured ? [last.ep ? last.to + (last.piece[0] === 'w' ? -8 : 8) : last.to] : [];
      const home = last.from;
      anim = {
        path: [last.from, last.to],
        captured,
        jump: last.piece[1] === 'n',
        also: last.castle === 'K' ? [home + 3, home + 1] : last.castle === 'Q' ? [home - 4, home - 1] : undefined,
      };
    }
    seen.current = n;
    board.sync(v.board, anim);
    setSel(null);
    setPromo(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, snap.rev]);

  const targets = useMemo(() => (sel === null ? [] : v.legal.filter((m) => m.from === sel)), [sel, v.legal]);

  // a gamepad: this phone's own (it presses squares), or the one the TV shows
  const point = usePoint()?.board;
  const caps = (m: Move) => !!v.board[m.to] || (v.board[m.from]?.[1] === 'p' && m.from % 8 !== m.to % 8);
  useEffect(() => {
    if (host.current)
      (host.current as PadBoard).pad = {
        n: 8,
        start: you === 'b' ? 52 : 12,
        press: (sq) => board?.onSquare(sq),
        cancel: () => (setSel(null), setPromo(null)),
        state: () => ({ sel, targets: targets.filter((m) => !caps(m)).map((m) => m.to), captures: targets.filter(caps).map((m) => m.to) }),
      };
  });

  useEffect(() => {
    if (!board) return;
    if (point) return board.setHighlights({ selected: point.sel, targets: point.targets, captures: point.captures, cursor: point.at, last: last ? [last.from, last.to] : [], check: v.check });
    board.setHighlights({
      selected: sel,
      targets: [...new Set(targets.filter((m) => !v.board[m.to] && !(v.board[m.from]?.[1] === 'p' && m.from % 8 !== m.to % 8)).map((m) => m.to))],
      captures: [...new Set(targets.filter((m) => v.board[m.to] || (v.board[m.from]?.[1] === 'p' && m.from % 8 !== m.to % 8)).map((m) => m.to))],
      last: last ? [last.from, last.to] : [],
      check: v.check,
    });
  }, [board, sel, targets, last, v.check, v.board, point]);

  useEffect(() => board?.setView(view), [board, view]);
  // check: a bell, once the piece has landed
  useEffect(() => void (v.check !== null && !v.end && sfx('gong', { wait: 620, vol: 0.55 })), [v.history.length]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, left: listRef.current.scrollWidth, behavior: 'smooth' });
  }, [v.history.length]);

  // taps on the board (read the latest state through a ref: taps can come faster than renders)
  const live = useRef({ sel, myTurn, legal: v.legal });
  live.current = { sel, myTurn, legal: v.legal };
  useEffect(() => {
    if (!board) return;
    board.onSquare = (sq) => {
      const { sel, myTurn, legal } = live.current;
      if (!myTurn || board.busy) return;
      if (sel !== null) {
        const ms = legal.filter((m) => m.from === sel && m.to === sq);
        if (ms.length > 1) return setPromo({ from: sel, to: sq }); // a pawn reaching the last rank
        if (ms.length === 1) {
          live.current.sel = null;
          send({ t: 'action', action: { t: 'move', from: sel, to: sq } });
          setSel(null);
          return;
        }
      }
      const next = legal.some((m) => m.from === sq) && sq !== sel ? sq : null;
      if (next !== null) sfx('pick');
      live.current.sel = next;
      setSel(next);
    };
  }, [board, send]);

  const idOf = (c: 'w' | 'b') => (c === 'w' ? v.white : v.black);
  const meColor = you ?? 'w';
  const oppColor = meColor === 'w' ? 'b' : 'w';
  const byId = new Map(snap.players.map((p) => [p.id, p]));

  // pieces each side has taken, and the material lead
  const taken = { w: [] as string[], b: [] as string[] };
  for (const h of v.history) if (h.captured) taken[h.piece[0] as 'w' | 'b'].push(h.captured[1]!);
  const material = (c: 'w' | 'b') => taken[c].reduce((s, k) => s + VALUE[k]!, 0);
  const lead = material('w') - material('b');

  const turnId = idOf(v.turn);
  const turnBot = !!byId.get(turnId)?.bot;
  const status = v.end
    ? t(`chess.end.${v.end.reason}`)
    : myTurn
      ? v.check !== null
        ? t('chess.check') + ' ' + t('chess.yourMove')
        : t('chess.yourMove')
      : turnBot
        ? t('chess.thinking', { name: playerName(turnId) })
        : (v.check !== null ? t('chess.check') + ' ' : '') + t('chess.theirMove', { name: playerName(turnId) });

  // a function and not a component: React would build the face again at every move
  const bar = (c: 'w' | 'b', mine: boolean) => {
    const id = idOf(c);
    const adv = c === 'w' ? lead : -lead;
    return (
      <div className={'chess-bar' + (v.turn === c && !v.end ? ' is-active' : '') + (mine ? ' is-me' : '')} data-testid={mine ? 'bar-me' : 'bar-opp'}>
        <Avatar name={playerName(id)} color={playerColor(id)} size={34} />
        <div className="chess-bar-name">
          <b>{playerName(id)}</b>
          <span className={'chess-side-chip side-' + c}>{t(c === 'w' ? 'chess.white' : 'chess.black')}</span>
        </div>
        <div className="chess-taken" aria-label="captured">
          {[...taken[c]]
            .sort((a, b) => VALUE[a]! - VALUE[b]!)
            .map((k, i) => (
              <span key={i} className={'taken-' + (c === 'w' ? 'b' : 'w')}>
                {GLYPH[k]}
              </span>
            ))}
          {adv > 0 && <em>+{adv}</em>}
        </div>
      </div>
    );
  };

  const pairs: [string, string | undefined][] = [];
  for (let i = 0; i < v.history.length; i += 2) pairs.push([v.history[i]!.san, v.history[i + 1]?.san]);

  return (
    <div className="chess">
      <div className="chess-stage">
        {bar(oppColor, false)}
        <div className={'board3d' + (failed ? ' is-failed' : '')} ref={host} data-testid="board3d">
          <div className="board3d-tools">
            <button className="btn btn-ghost btn-small" onClick={() => (setLocked(false), setView(view === '3d' ? 'top' : '3d'))} data-testid="view">
              {view === '3d' ? '⬒ ' + t('chess.viewTop') : '◈ ' + t('chess.view3d')}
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
          {promo && (
            <div className="promo" role="dialog">
              <p>{t('chess.promote')}</p>
              <div>
                {(['q', 'r', 'b', 'n'] as Kind[]).map((k) => (
                  <button
                    key={k}
                    className={'promo-btn side-' + meColor}
                    onClick={() => {
                      send({ t: 'action', action: { t: 'move', from: promo.from, to: promo.to, promo: k } });
                      setPromo(null);
                      setSel(null);
                    }}
                    title={t('chess.p.' + k)}
                    data-testid={'promo-' + k}
                  >
                    <span>{GLYPH[k]}</span>
                    <small>{t('chess.p.' + k)}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {bar(meColor, !!you)}
      </div>

      <aside className="chess-side">
        <div key={status} className={'turn-banner chess-status' + (myTurn ? ' is-mine' : '') + (v.check !== null && !v.end ? ' is-check' : '')} data-testid="status">
          {status}
        </div>
        {!you && <p className="muted small">{t('chess.spectating')}</p>}
        {v.drawOffer && you && v.drawOffer !== you && !v.end && (
          <div className="notice notice-gold draw-ask">
            <span>{t('chess.drawAsk', { name: playerName(idOf(v.drawOffer)) })}</span>
            <span className="row">
              <button className="btn btn-gold btn-small" onClick={() => send({ t: 'action', action: { t: 'answerDraw', accept: true } })}>
                {t('chess.accept')}
              </button>
              <button className="btn btn-ghost btn-small" onClick={() => send({ t: 'action', action: { t: 'answerDraw', accept: false } })}>
                {t('chess.decline')}
              </button>
            </span>
          </div>
        )}
        {v.drawOffer === you && you && !v.end && <p className="muted small">{t('chess.drawOffered')}</p>}
        <div className="chess-moves">
          <h3 className="section-title">{t('chess.moves')}</h3>
          {pairs.length === 0 ? (
            <p className="muted small">{t('chess.noMoves')}</p>
          ) : (
            <ol ref={listRef} data-testid="moves">
              {pairs.map(([w, b], i) => (
                <li key={i} className={i === pairs.length - 1 ? 'is-last' : ''}>
                  <span className="mv-n">{i + 1}.</span>
                  <span className="mv">{w}</span>
                  <span className="mv">{b ?? ''}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        {you && !v.end && (
          <div className="chess-actions">
            <button className="btn btn-ghost btn-small" disabled={!!v.drawOffer} onClick={() => send({ t: 'action', action: { t: 'offerDraw' } })}>
              ½ {t('chess.offerDraw')}
            </button>
            {confirmResign ? (
              <span className="row">
                <button className="btn btn-small btn-danger" onClick={() => send({ t: 'action', action: { t: 'resign' } })} data-testid="resign-yes">
                  {t('chess.resignSure')}
                </button>
                <button className="btn btn-ghost btn-small" onClick={() => setConfirmResign(false)}>
                  ✕
                </button>
              </span>
            ) : (
              <button className="btn btn-ghost btn-small" onClick={() => setConfirmResign(true)} data-testid="resign">
                ⚑ {t('chess.resign')}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
