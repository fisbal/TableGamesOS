import { TvButton } from '../tv/TvButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClientMsg, RoomSnapshot } from '../../shared/types';
import { useI18n } from '../i18n';
import { Avatar } from './Avatar';

const plain = (name: string) => name.replace(/^🤖\s*/, '');

/** Who is at the table, with a way to ask for a vote to remove someone. */
export function PlayersPanel({ snap, send, onClose }: { snap: RoomSnapshot; send(m: ClientMsg): void; onClose(): void }) {
  const { t } = useI18n();
  const [ask, setAsk] = useState<string | null>(null);
  const target = snap.players.find((p) => p.id === ask);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal people" role="dialog" aria-modal onClick={(e) => e.stopPropagation()} data-testid="people-panel">
        {target ? (
          <>
            <div className="vote-face">
              <Avatar name={target.name} color={target.color} size={64} />
            </div>
            <h2 className="modal-title">{t('vote.confirm', { name: target.name })}</h2>
            <p className="people-note">{t('vote.confirmNote', { name: target.name })}</p>
            <div className="people-actions">
              <button className="btn btn-ghost" onClick={() => setAsk(null)}>
                {t('vote.cancel')}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  send({ t: 'voteStart', playerId: target.id });
                  onClose();
                }}
                data-testid="vote-start"
              >
                {t('vote.start')}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="modal-title">{t('room.table')}</h2>
            <ul className="people-list">
              {snap.players.map((p) => (
                <li key={p.id} className={'person' + (p.connected ? '' : ' is-away')}>
                  <Avatar name={p.name} color={p.color} size={38} />
                  <div className="person-id">
                    <span className="person-name">{plain(p.name)}</span>
                    <span className="person-tags">
                      {p.isHost && <span className="tag tag-gold">{t('room.host')}</span>}
                      {p.id === snap.you && <span className="tag">{t('room.you')}</span>}
                      {p.bot && <span className="tag tag-bot">{t('room.robot')}</span>}
                      {!p.connected && <span className="tag tag-muted">{t('room.away')}</span>}
                      {snap.activePlayers.includes(p.id) && <span className="tag tag-gold">{t('room.toPlay')}</span>}
                    </span>
                  </div>
                  {!p.isHost && !p.bot && p.id !== snap.you && (
                    <button className="btn btn-small btn-danger" disabled={!!snap.vote} onClick={() => setAsk(p.id)} data-testid={`vote-${p.name}`}>
                      {t('vote.ask')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <p className="people-note">{t('vote.how')}</p>
            <TvButton code={snap.code} />
            <button className="btn btn-gold" onClick={onClose}>
              {t('common.ok')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const RESULTS = ['chat.voted', 'chat.voteFailed'];

/** The open vote, under the top bar so the game stays playable; then its result for a few seconds. */
export function VoteBanner({ snap, name, color, send }: { snap: RoomSnapshot; name(id: string): string; color(id: string): number; send(m: ClientMsg): void }) {
  const { t } = useI18n();
  const v = snap.vote;

  // The time left is counted from when this vote first reached this device.
  const [now, setNow] = useState(() => Date.now());
  const ends = useRef({ id: 0, at: 0 });
  if (v && ends.current.id !== v.id) ends.current = { id: v.id, at: Date.now() + v.left };
  useEffect(() => {
    if (!v) return;
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [v?.id]);

  const last = snap.chat.filter((m) => m.sys && RESULTS.includes(m.sys)).at(-1);
  const seen = useRef(last?.id ?? 0);
  const [result, setResult] = useState<typeof last>(undefined);
  useEffect(() => {
    if (!last || last.id <= seen.current) return;
    seen.current = last.id;
    setResult(last);
    const i = setTimeout(() => setResult(undefined), 4500);
    return () => clearTimeout(i);
  }, [last?.id]);

  if (!v) {
    return result ? (
      <div className="vote is-result" role="status" data-testid="vote-result">
        {t(result.sys!, result.params)}
      </div>
    ) : null;
  }
  const secs = Math.min(60, Math.max(0, Math.ceil((ends.current.at - now) / 1000)));
  return (
    <div className="vote" role="alertdialog" aria-label={t('vote.title', { name: name(v.target) })} data-testid="vote">
      <div className="vote-row">
        <Avatar name={name(v.target)} color={color(v.target)} size={40} />
        <div className="vote-text">
          <b>{v.canVote ? t('vote.title', { name: name(v.target) }) : t('vote.you')}</b>
          <span className="vote-count">
            {t('vote.count', { yes: v.yes, need: v.need })} · {secs} s
          </span>
        </div>
        {v.canVote && v.mine !== null && <span className="tag tag-gold vote-done">✓ {t('vote.done')}</span>}
      </div>
      {v.canVote && v.mine === null && (
        <div className="vote-actions">
          <button className="btn btn-ghost" onClick={() => send({ t: 'vote', id: v.id, yes: false })} data-testid="vote-no">
            {t('vote.no')}
          </button>
          <button className="btn btn-danger" onClick={() => send({ t: 'vote', id: v.id, yes: true })} data-testid="vote-yes">
            {t('vote.yes')}
          </button>
        </div>
      )}
      <span className="vote-time" style={{ width: `${(secs / 60) * 100}%` }} aria-hidden />
    </div>
  );
}

/** When someone has kept the table waiting for a long time, offer the vote without having to look for it. */
export function IdleNudge({ snap, send }: { snap: RoomSnapshot; send(m: ClientMsg): void }) {
  const { t } = useI18n();
  const limit = snap.stallMs ?? 90_000;
  const at = useMemo(() => Date.now(), [snap]);
  const [now, setNow] = useState(at);
  const [quiet, setQuiet] = useState(0); // "Wait" hides it for as long again
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(i);
  }, []);
  if (now < quiet) return null;
  const waited = (id: string) => (snap.waited?.[id] ?? 0) + Math.max(0, now - at);
  const p = snap.players.find((x) => x.id in (snap.waited ?? {}) && !x.isHost && !x.bot && x.id !== snap.you && waited(x.id) >= limit);
  if (!p) return null;
  return (
    <div className="vote is-idle" role="status" data-testid="idle">
      <div className="vote-row">
        <Avatar name={p.name} color={p.color} size={36} />
        <div className="vote-text">
          <b>{t('vote.idle', { name: p.name, n: Math.max(1, Math.floor(waited(p.id) / 60_000)) })}</b>
        </div>
      </div>
      <div className="vote-actions">
        <button className="btn btn-ghost" onClick={() => setQuiet(Date.now() + limit)} data-testid="idle-wait">
          {t('vote.wait')}
        </button>
        <button className="btn btn-danger" onClick={() => send({ t: 'voteStart', playerId: p.id })} data-testid="idle-vote">
          {t('vote.ask')}
        </button>
      </div>
    </div>
  );
}
