import { useState } from 'react';
import type { RoomSnapshot } from '../../shared/types';
import { MAX_PLAYERS } from '../../shared/types';
import type { RoomLink } from '../../net/peer';
import { GAMES } from '../../games/registry';
import { clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { Avatar } from '../ui/Avatar';
import { Brand } from '../ui/Brand';
import { AvatarChooser } from '../ui/AvatarChooser';
import { keepAvatar, keepOptions } from '../ui/mine';
import { LevelBars, LevelPicker } from '../ui/Level';
import { LangSwitch } from '../ui/LangSwitch';
import { SoundButton } from '../sound/SoundButton';
import { TvButton } from '../tv/TvButton';
import { REMOTE } from '../../shared/site';
import { tableLink } from '../../invite/link';
import { PadButton } from '../pad/Pad';
import { GetRemote } from '../remote/GetRemote';
import { Shelf, ShelfIcon, Wishes } from '../ui/Shelf';
import { Rules } from '../ui/Rules';

async function writeClip(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    /* fall back below */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
  } catch {
    /* the code is on screen anyway */
  }
  ta.remove();
}

export function Lobby({ snap, link, onLeave, shelf, setShelf }: { snap: RoomSnapshot; link: RoomLink; onLeave(): void; shelf: boolean; setShelf(open: boolean): void }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<'' | 'code' | 'link'>('');
  const [rules, setRules] = useState(false);
  const game = GAMES[snap.gameId];
  const cg = clientGame(snap.gameId)!;
  const max = game.solo ? MAX_PLAYERS : Math.min(MAX_PLAYERS, game.maxPlayers);
  const me = snap.players.find((p) => p.id === snap.you);
  const host = snap.players.find((p) => p.isHost);
  const isHost = !!me?.isHost;
  const url = tableLink(snap.code, me?.name, me?.avatar);
  const level = game.options.find((o) => o.key === 'level');
  const options = game.options.filter((o) => o !== level && (!o.when || o.when(snap.options)));

  const missing = Math.max(0, game.minPlayers - snap.players.length);
  const choose = (options: Record<string, string | number>) => {
    keepOptions(snap.gameId, options);
    link.send({ t: 'options', options });
  };
  const addBot = () => link.send({ t: 'addBot' });

  const copy = async (what: 'code' | 'link') => {
    await writeClip(what === 'code' ? snap.code : url);
    setCopied(what);
    setTimeout(() => setCopied(''), 1800);
  };
  // the phone's own window (WhatsApp, messages…); the installed app has none: there the link is copied
  const canShare = 'share' in navigator;
  const invite = () => (canShare ? void navigator.share({ title: t('app.name'), text: t('room.shareText', { url, code: snap.code }) }).catch(() => {}) : void copy('link'));

  return (
    <div className="lobby">
      <header className="topbar">
        <div className="topbar-left">
          <button className="btn btn-ghost btn-small back-btn" onClick={onLeave} data-testid="back" aria-label={t('room.back')}>
            <span className="ico">←</span>
            <span className="lbl-long">{t('room.back')}</span>
          </button>
          <Brand small />
        </div>
        <div className="topbar-actions">
          <SoundButton />
          <LangSwitch />
          <span className="chat-slot" id="chat-slot" />
        </div>
      </header>

      <section className="lobby-hero" style={{ ['--accent' as any]: cg.accent }}>
        <div className="lobby-game">
          <cg.Cover />
          <div>
            <h1 className="lobby-title">{t(`${snap.gameId}.name`)}</h1>
            <button className="link" onClick={() => setRules(true)}>
              {t('room.rules')}
            </button>
            {(isHost || snap.wishes) && (
              <button className="btn btn-small shelf-open" onClick={() => setShelf(true)} data-testid="shelf-open">
                <ShelfIcon /> {t(isHost ? 'room.another' : 'shelf.wish')}
              </button>
            )}
          </div>
        </div>
        <div className="code-box">
          <span className="field-label">{t('room.code')}</span>
          <div className="code" data-testid="room-code">
            {snap.code.split('').map((c, i) => (
              <span key={i}>{c}</span>
            ))}
          </div>
          <button className="btn btn-gold invite-btn" onClick={invite} data-testid="invite">
            {!canShare && copied === 'link' ? t('room.linkCopied') : t('room.invite')}
          </button>
          <p className="muted small invite-note">{t(canShare ? 'room.inviteNote' : 'room.inviteNoteCopy')}</p>
          <div className="code-actions">
            <button className="btn btn-small btn-ghost" onClick={() => copy('code')} data-testid="copy">
              {copied === 'code' ? t('room.copied') : t('room.copy')}
            </button>
            {canShare && (
              <button className="btn btn-small btn-ghost" onClick={() => copy('link')} data-testid="copy-link">
                {copied === 'link' ? t('room.linkCopied') : t('room.copyLink')}
              </button>
            )}
          </div>
          <TvButton code={snap.code} />
          {REMOTE ? <PadButton /> : <GetRemote />}
        </div>
        <Wishes snap={snap} send={link.send} />
      </section>

      <section className="panel">
        <h2 className="section-title">{t('room.players', { n: snap.players.length, max })}</h2>
        <ul className="seats" data-testid="seats">
          {Array.from({ length: max }, (_, i) => {
            const p = snap.players[i];
            if (!p)
              return isHost && game.bot && i === snap.players.length ? (
                <li key={i} className="seat seat-empty seat-add">
                  <button className="seat-add-btn" onClick={addBot} data-testid="add-bot">
                    <span className="seat-dot">🤖</span>
                    {t('room.addBot')}
                  </button>
                </li>
              ) : (
                <li key={i} className="seat seat-empty">
                  <span className="seat-dot" />
                  {t('room.emptySeat')}
                </li>
              );
            return (
              <li key={p.id} className={'seat' + (p.connected ? '' : ' is-away')}>
                {p.id === snap.you && p.avatar ? (
                  <AvatarChooser value={p.avatar} name={p.name} onPick={(id) => link.send({ t: 'avatar', avatar: keepAvatar(id) })}>
                    <Avatar name={p.name} color={p.color} size={46} />
                  </AvatarChooser>
                ) : (
                  <Avatar name={p.name} color={p.color} size={46} />
                )}
                <span className="seat-name">{p.bot ? p.name.replace(/^🤖\s*/, '') : p.name}</span>
                {p.isHost && <span className="tag tag-gold">{t('room.host')}</span>}
                {p.id === snap.you && <span className="tag">{t('room.you')}</span>}
                {!p.connected && <span className="tag tag-muted">{t('room.away')}</span>}
                {p.bot && (
                  <span className="tag tag-bot">
                    {t('room.robot')}
                    {level && <LevelBars value={snap.options.level ?? level.default} of={level.choices.length} />}
                  </span>
                )}
                {isHost && !p.isHost && (
                  <button className="seat-kick" onClick={() => link.send({ t: 'kick', playerId: p.id })} title={t('room.kick')}>
                    ✕
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {level && (
        <section className="panel" data-testid="level">
          <h2 className="section-title">{t('level.robots')}</h2>
          <LevelPicker def={level} value={snap.options.level} info={(l) => t('level.bots.' + l)} disabled={!isHost} onPick={(v) => choose({ level: v })} />
        </section>
      )}

      {options.length > 0 && (
        <section className="panel">
          <h2 className="section-title">{t('room.options')}</h2>
          {options.map((o) => (
            <div key={o.key} className="opt">
              <span className="field-label">{t(`${snap.gameId}.${o.label}`)}</span>
              <div className="chips">
                {o.choices.map((c) => (
                  <button
                    key={String(c.value)}
                    className={'chip' + (snap.options[o.key] === c.value ? ' is-on' : '')}
                    disabled={!isHost}
                    onClick={() => choose({ [o.key]: c.value })}
                  >
                    {t(`${snap.gameId}.${c.label}`)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="lobby-actions">
        {isHost ? (
          <>
            {missing > 0 ? (
              <div className="need" role="status" data-testid="need">
                <strong className="need-title">{t(snap.players.length === 1 ? 'room.alone' : 'room.tooFew')}</strong>
                <p>{t(missing === 1 ? 'room.missingOne' : 'room.missingMany', { n: missing })}</p>
                <div className="need-actions">
                  {game.bot && (
                    <button className="btn btn-gold btn-big" onClick={addBot} data-testid="need-bot">
                      <span aria-hidden>🤖</span> {t('room.addBot')}
                    </button>
                  )}
                  <button className={'btn ' + (game.bot ? 'btn-ghost' : 'btn-gold btn-big')} onClick={invite}>
                    {!canShare && copied === 'link' ? t('room.linkCopied') : t('room.invite')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button className="btn btn-gold btn-big" onClick={() => link.send({ t: 'start' })} data-testid="start">
                  {t('room.start')}
                </button>
                {game.bot && snap.players.length < max && (
                  <button className="btn btn-ghost" onClick={addBot} data-testid="more-bot">
                    <span aria-hidden>🤖</span> {t('room.moreBot')}
                  </button>
                )}
              </>
            )}
            <p className="muted small">{t('room.hostNote')}</p>
          </>
        ) : (
          <p className="waiting">
            <span className="pulse" /> {t('room.waitHost', { name: host?.name ?? '' })}
          </p>
        )}
        <button className="btn btn-ghost" onClick={onLeave}>
          {isHost ? t('room.close') : t('room.leave')}
        </button>
      </section>

      {shelf && <Shelf snap={snap} send={link.send} onClose={() => setShelf(false)} onLeave={onLeave} />}
      {rules && <Rules gameId={snap.gameId} onClose={() => setRules(false)} />}
    </div>
  );
}
