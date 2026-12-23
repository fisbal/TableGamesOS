import { useEffect, useState } from 'react';
import type { RoomSnapshot } from '../../shared/types';
import type { RoomLink } from '../../net/peer';
import { clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { Brand } from '../ui/Brand';
import { LangSwitch } from '../ui/LangSwitch';
import { Rules } from '../ui/Rules';
import { SoloEnd } from '../games/solo/Solo';
import { Avatar } from '../ui/Avatar';

export function GameScreen({ snap, link, onLeave }: { snap: RoomSnapshot; link: RoomLink; onLeave(): void }) {
  const { t } = useI18n();
  const [rules, setRules] = useState(false);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (snap.status !== 'ended') setPeek(false);
  }, [snap.status]);
  const endReason = (snap.view as { end?: { reason?: string } } | null)?.end?.reason;
  // games with points list the final scores on the end screen
  const standings = (snap.view as { standings?: { id: string; score: number }[] } | null)?.standings;
  const cg = clientGame(snap.gameId)!;
  const byId = new Map(snap.players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? '—';
  const color = (id: string) => byId.get(id)?.color ?? 0;
  const isHost = !!byId.get(snap.you)?.isHost;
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
          <button className="btn btn-ghost btn-small" onClick={() => setRules(true)} aria-label={t('room.rules')}>
            <span className="ico">?</span>
            <span className="lbl-long">{t('room.rules')}</span>
          </button>
          <LangSwitch />
          {!cg.solo && <span className="chat-slot" id="chat-slot" />}
        </div>
      </header>

      <main className="felt">
        <cg.Board snap={snap} send={(m) => link.send(m)} playerName={name} playerColor={color} />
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
      {rules && <Rules gameId={snap.gameId} onClose={() => setRules(false)} />}
    </div>
  );
}
