import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientMsg, RoomSnapshot } from '../../shared/types';
import type { RoomLink } from '../../net/peer';
import { clientGame, type BoardProps } from '../games/registry';
import { useI18n } from '../i18n';
import { Brand } from '../ui/Brand';
import { LangSwitch } from '../ui/LangSwitch';
import { SoundButton } from '../sound/SoundButton';
import { Pad, PadButton } from '../pad/Pad';
import { OPEN_GAMES, usePadFits, usePadOn } from '../pad/point';
import { GetRemote } from '../remote/GetRemote';
import { Console } from '../remote/Console';
import { REMOTE } from '../../shared/site';
import { Rules } from '../ui/Rules';
import { SoloEnd } from '../games/solo/Solo';
import { Avatar, AVATAR_COLORS } from '../ui/Avatar';
import { EndStage, preloadPodium } from '../ui/Podium';
import { placeEmoji, ranking } from '../ui/ranking';
import { sfx } from '../sound/sound';
import { IdleNudge, PlayersPanel, VoteBanner } from '../ui/Vote';

export function GameScreen({ snap, link, live, onLeave, onAnother }: { snap: RoomSnapshot; link: RoomLink; live: BoardProps['live']; onLeave(): void; onAnother(): void }) {
  const { t } = useI18n();
  const [rules, setRules] = useState(false);
  const [people, setPeople] = useState(false);
  const [peek, setPeek] = useState(false);
  const table = useRef<HTMLElement>(null);
  const wantPad = usePadOn();
  // the winners' show plays once, for those who saw the game end (not after a reload)
  const [saw, setSaw] = useState(false);
  useEffect(() => {
    if (snap.status === 'ended') return;
    setPeek(false);
    setSaw(true);
    const id = setTimeout(preloadPodium, 4000);
    return () => clearTimeout(id);
  }, [snap.status]);
  const send = useCallback((m: ClientMsg) => link.send(m), [link]);
  const onPeek = () => {
    setSaw(false);
    setPeek(true);
  };
  const endReason = (snap.view as { end?: { reason?: string } } | null)?.end?.reason;
  const cg = clientGame(snap.gameId)!;
  // a one-player game on its own, without a table; at a family table the host plays and the others look on
  const alone = snap.code === 'SOLO';
  // Boards still need the name and colour of someone removed during this game.
  const boardSnap = useMemo(() => (snap.former?.length ? { ...snap, players: [...snap.players, ...snap.former] } : snap), [snap]);
  const byId = new Map(boardSnap.players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? '—';
  const color = (id: string) => byId.get(id)?.color ?? 0;
  const isHost = !!byId.get(snap.you)?.isHost;
  // undefined = the host still runs a version without votes
  const canVote = !cg.solo && snap.vote !== undefined && snap.status === 'playing';
  const winners = snap.winners ?? [];
  const ranks = useMemo(() => (snap.status === 'ended' ? ranking(snap) : []), [snap]);
  // your turn: a small bell, after the last card has landed. These games ring it themselves, or everybody plays at once.
  const myTurn = snap.status === 'playing' && !cg.solo && snap.activePlayers.length === 1 && snap.activePlayers[0] === snap.you && !['trento', 'chevaux', 'loto', 'gribouille'].includes(snap.gameId);
  useEffect(() => {
    if (!myTurn) return;
    const id = setTimeout(() => sfx('turn'), 650);
    return () => clearTimeout(id);
  }, [myTurn]);
  // with the table on a TV, the phone can be a gamepad
  const tv = usePadFits(snap);
  const canPad = tv && (!cg.solo || isHost) && snap.status === 'playing';
  const pad = canPad && wantPad;
  const iWon = winners.includes(snap.you);
  // the controller stays a console when a game ends: the show is on the TV, what comes next is chosen here (Martin: "I want the table be playable with remote")
  const onConsole = REMOTE && tv && snap.status === 'ended';
  // an OK meant for the last move must not start the next game
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    setCalm(false);
    const id = onConsole ? setTimeout(() => setCalm(true), 1500) : undefined;
    return () => clearTimeout(id);
  }, [onConsole]);
  const card = (
    <div className={(onConsole ? 'rc-over' : 'modal') + ' end'} role="dialog" data-testid="end">
      {winners[0] && <Avatar name={name(winners[0])} color={color(winners[0])} size={72} />}
      <h2 className="end-title">{winners.length === 0 ? t(cg.solo ? 'solo.over' : 'end.draw') : iWon ? t('end.youWin') : t('end.wins', { name: winners.map((w) => name(w).replace(/^🤖\s*/, '')).join(', ') })}</h2>
      {winners.length > 0 && <p className="pod-trophy">{t(`trophy.${snap.gameId}`)}</p>}
      {endReason && <p className="end-reason">{t(`${snap.gameId}.end.${endReason}`)}</p>}
      {ranks.length > 1 && (
        <ol className="end-standings" data-testid="standings">
          {ranks.map((r) => (
            <li key={r.id} className={r.id === snap.you ? 'is-me' : ''}>
              <span className="end-place">{placeEmoji(r.place) || r.place}</span>
              <span className="end-name">{name(r.id)}</span>
              <b>{r.score}</b>
            </li>
          ))}
        </ol>
      )}
      {!isHost && <p className="muted">{t('end.waitHost')}</p>}
      <div className="end-row">
        {isHost && (
          <button className="btn btn-gold btn-big" onClick={() => link.send({ t: 'rematch' })} disabled={onConsole && !calm} data-pad-first={onConsole ? '' : undefined} data-testid="again">
            {t('end.again')}
          </button>
        )}
        {isHost && (
          <button className="btn btn-ghost" onClick={onAnother} disabled={onConsole && !calm} data-testid="end-another">
            {t('room.another')}
          </button>
        )}
        {onConsole ? (
          <button className="btn btn-ghost" onClick={onLeave} data-testid="end-leave">
            {t('pad.leave')}
          </button>
        ) : (
          <button className="btn btn-ghost" onClick={onPeek} data-testid="peek">
            {t(snap.gameId === 'gribouille' ? 'gribouille.album.see' : 'end.seeBoard')}
          </button>
        )}
      </div>
    </div>
  );
  if (onConsole)
    return (
      <Console
        page="end"
        chat
        send={link.send}
        title={t(`${snap.gameId}.name`)}
        head={t('end.result')}
        menu={
          <>
            <span className="pad-menu-row">
              <SoundButton />
              <LangSwitch />
            </span>
            <button className="btn btn-ghost" data-shut onClick={onLeave} data-testid="pad-leave">
              {t('pad.leave')}
            </button>
          </>
        }
      >
        {cg.solo && isHost ? <SoloEnd snap={snap} live={false} send={(m) => link.send(m)} onPeek={onPeek} onAnother={onAnother} onLeave={onLeave} calm={calm} /> : card}
      </Console>
    );

  return (
    <div className={'game' + (cg.solo ? ' game-solo' : '')} data-over={snap.status === 'ended' || undefined}>
      <header className="topbar topbar-game">
        <div className="topbar-left">
          <button className="btn btn-ghost btn-small back-btn" onClick={onLeave} data-testid="back" aria-label={alone ? t('solo.back') : t('room.back')}>
            <span className="ico">←</span>
          </button>
          <Brand small />
        </div>
        <span className="game-title">
          <span className="title-name">{t(`${snap.gameId}.name`)}</span>
          {!alone && (
            <span className="title-code">
              &nbsp;· <span className="mono">{snap.code}</span>
            </span>
          )}
        </span>
        <div className="topbar-actions">
          {canVote && (
            <button className="btn btn-ghost btn-small people-btn" onClick={() => setPeople(true)} aria-label={t('room.table')} title={t('room.table')} data-testid="people">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path fill="currentColor" d="M9 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5Zm0 1.8c-3.6 0-7 1.8-7 4.6V20h14v-2.1c0-2.8-3.4-4.6-7-4.6Zm7.2-1.9a3.3 3.3 0 1 0-1.7-6.15 5.5 5.5 0 0 1-.35 5.45c.6.45 1.3.7 2.05.7Zm1.100 2c1.300 1.100 2.100 2.600 2.100 4.500V20H22v-1.900c0-2.500-2.300-4.200-4.700-4.700Z" />
              </svg>
            </button>
          )}
          <button className="btn btn-ghost btn-small" onClick={() => setRules(true)} aria-label={t('room.rules')}>
            <span className="ico">?</span>
            <span className="lbl-long">{t('room.rules')}</span>
          </button>
          <SoundButton />
          <LangSwitch />
          {!alone && !pad && <span className="chat-slot" id="chat-slot" />}
        </div>
      </header>

      {canPad && !pad && <PadButton />}
      {cg.solo && !alone && !isHost && snap.status === 'playing' && <p className="solo-watch" data-testid="solo-watch">{t('solo.watch', { name: name(snap.activePlayers[0] ?? '') })}</p>}
      <main className="felt" ref={table} inert={cg.solo && !alone && !isHost}>
        <cg.Board snap={boardSnap} send={send} live={live} playerName={name} playerColor={color} />
      </main>
      {pad && (
        <Pad
          root={table}
          send={send}
          active={snap.activePlayers.includes(snap.you)}
          beat={snap.rev}
          waiting={snap.activePlayers.length === 1 ? name(snap.activePlayers[0]!) : ''}
          open={OPEN_GAMES.has(snap.gameId)}
          glow={cg.solo}
          title={t(`${snap.gameId}.name`)}
          chat
          menu={
            <>
              <button className="btn btn-ghost" data-shut onClick={() => setRules(true)}>
                {t('room.rules')}
              </button>
              {canVote && (
                <button className="btn btn-ghost" data-shut onClick={() => setPeople(true)}>
                  {t('room.table')}
                </button>
              )}
              <span className="pad-menu-row">
                <SoundButton />
                <LangSwitch />
              </span>
              {!REMOTE && <GetRemote />}
              <button className="btn btn-ghost" data-shut onClick={onLeave} data-testid="pad-leave">
                {t('pad.leave')}
              </button>
            </>
          }
        />
      )}

      {snap.status === 'ended' && peek && (
        <button className="btn btn-gold end-chip" onClick={() => setPeek(false)}>
          🏆 {t('end.result')}
        </button>
      )}
      {snap.status === 'ended' && !peek &&
        (cg.solo && (alone || isHost) ? (
          <SoloEnd snap={snap} live={saw} send={(m) => link.send(m)} onPeek={onPeek} onAnother={alone ? undefined : onAnother} />
        ) : (
          <EndStage live={saw} wait={(snap.view as { endWait?: number } | null)?.endWait} data={{ gameId: snap.gameId, you: snap.you, entries: ranks.map((r) => ({ ...r, name: name(r.id), color: AVATAR_COLORS[color(r.id) % AVATAR_COLORS.length]!, avatar: byId.get(r.id)?.avatar })) }}>
            {card}
          </EndStage>
        ))}
      {!cg.solo && <VoteBanner snap={snap} name={name} color={color} send={(m) => link.send(m)} />}
      {canVote && !snap.vote && !people && <IdleNudge snap={snap} send={(m) => link.send(m)} />}
      {people && canVote && <PlayersPanel snap={snap} send={(m) => link.send(m)} onClose={() => setPeople(false)} />}
      {rules && <Rules gameId={snap.gameId} onClose={() => setRules(false)} />}
    </div>
  );
}
