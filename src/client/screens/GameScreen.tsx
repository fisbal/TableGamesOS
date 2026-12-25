import { useEffect, useMemo, useState } from 'react';
import type { RoomSnapshot } from '../../shared/types';
import type { RoomLink } from '../../net/peer';
import { clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { Brand } from '../ui/Brand';
import { LangSwitch } from '../ui/LangSwitch';
import { Rules } from '../ui/Rules';
import { SoloEnd } from '../games/solo/Solo';
import { Avatar } from '../ui/Avatar';
import { IdleNudge, PlayersPanel, VoteBanner } from '../ui/Vote';

export function GameScreen({ snap, link, onLeave }: { snap: RoomSnapshot; link: RoomLink; onLeave(): void }) {
  const { t } = useI18n();
  const [rules, setRules] = useState(false);
  const [people, setPeople] = useState(false);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (snap.status !== 'ended') setPeek(false);
  }, [snap.status]);
  const endReason = (snap.view as { end?: { reason?: string } } | null)?.end?.reason;
  // games with points list the final scores on the end screen
  const standings = (snap.view as { standings?: { id: string; score: number }[] } | null)?.standings;
  const cg = clientGame(snap.gameId)!;
  // Boards still need the name and colour of someone removed during this game.
  const boardSnap = useMemo(() => (snap.former?.length ? { ...snap, players: [...snap.players, ...snap.former] } : snap), [snap]);
  const byId = new Map(boardSnap.players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? '—';
  const color = (id: string) => byId.get(id)?.color ?? 0;
  const isHost = !!byId.get(snap.you)?.isHost;
  // undefined = the host still runs a version without votes
  const canVote = !cg.solo && snap.vote !== undefined && snap.status === 'playing';
  const winners = snap.winners ?? [];
  const iWon = winners.includes(snap.you);

  return (
    <div className={'game' + (cg.solo ? ' game-solo' : '')}>
      <header className="topbar topbar-game">
        <div className="topbar-left">
          <button className="btn btn-ghost btn-small back-btn" onClick={onLeave} data-testid="back" aria-label={cg.solo ? t('solo.back') : t('room.back')}>
            <span className="ico">←</span>
          </button>
          <Brand small />
        </div>
        <span className="game-title">
          {t(`${snap.gameId}.name`)} {!cg.solo && (
            <>
              · <span className="mono">{snap.code}</span>
            </>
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
          <LangSwitch />
          {!cg.solo && <span className="chat-slot" id="chat-slot" />}
        </div>
      </header>

      <main className="felt">
        <cg.Board snap={boardSnap} send={(m) => link.send(m)} playerName={name} playerColor={color} />
      </main>

      {snap.status === 'ended' && peek && (
        <button className="btn btn-gold end-chip" onClick={() => setPeek(false)}>
          🏆 {t('end.result')}
        </button>
      )}
      {snap.status === 'ended' && !peek && (
        <div className="modal-back end-back">
          <div className="confetti" aria-hidden>
            {(!cg.solo || winners.length > 0) && Array.from({ length: 36 }, (_, i) => (
              <i key={i} style={{ ['--i' as any]: i, left: `${(i * 37) % 100}%`, animationDelay: `${-((i * 53) % 30) / 10}s`, animationDuration: `${2.3 + ((i * 17) % 13) / 10}s` }} />
            ))}
          </div>
          {cg.solo ? (
            <SoloEnd snap={snap} send={(m) => link.send(m)} onPeek={() => setPeek(true)} />
          ) : (
          <div className="modal end" role="dialog" aria-modal data-testid="end">
            {winners[0] && <Avatar name={name(winners[0])} color={color(winners[0])} size={72} />}
            <h2 className="end-title">{winners.length === 0 ? t('end.draw') : iWon ? t('end.youWin') : t('end.wins', { name: winners.map(name).join(', ') })}</h2>
            {endReason && <p className="end-reason">{t(`${snap.gameId}.end.${endReason}`)}</p>}
            {standings && (
              <ol className="end-standings" data-testid="standings">
                {standings.map((s) => (
                  <li key={s.id} className={s.id === snap.you ? 'is-me' : ''}>
                    <span className="end-name">{name(s.id)}</span>
                    <b>{s.score}</b>
                  </li>
                ))}
              </ol>
            )}
            {isHost ? (
              <button className="btn btn-gold btn-big" onClick={() => link.send({ t: 'rematch' })} data-testid="again">
                {t('end.again')}
              </button>
            ) : (
              <p className="muted">{t('end.waitHost')}</p>
            )}
            {(endReason || standings) && (
              <button className="btn btn-ghost btn-small" onClick={() => setPeek(true)} data-testid="peek">
                {t('end.seeBoard')}
              </button>
            )}
          </div>
          )}
        </div>
      )}
      {!cg.solo && <VoteBanner snap={snap} name={name} color={color} send={(m) => link.send(m)} />}
      {canVote && !snap.vote && !people && <IdleNudge snap={snap} send={(m) => link.send(m)} />}
      {people && canVote && <PlayersPanel snap={snap} send={(m) => link.send(m)} onClose={() => setPeople(false)} />}
      {rules && <Rules gameId={snap.gameId} onClose={() => setRules(false)} />}
    </div>
  );
}
