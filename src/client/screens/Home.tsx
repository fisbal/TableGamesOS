import { phone } from '../remote/native';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { CLIENT_GAMES, PLANNED_GAMES } from '../games/registry';
import { cleanName, NAME_MAX } from '../../net/host';
import { lastSession } from '../../net/peer';
import { savedSolo } from '../../net/solo';
import { LangSwitch } from '../ui/LangSwitch';
import { SoundButton } from '../sound/SoundButton';
import '../tv/button.css';
import { Brand } from '../ui/Brand';
import { AvatarChooser } from '../ui/AvatarChooser';
import { keepAvatar, myAvatar } from '../ui/mine';

/** Finds a table code in whatever was pasted: the code, the invite link or the whole invite message. */
export function codeFrom(text: string): string {
  const t = text.trim();
  const link = /[?&]t=([A-Za-z0-9]{4,6})/.exec(t);
  if (link) return link[1].toUpperCase();
  const after = /code\s*[:：]?\s*([A-Za-z0-9]{4,6})\b/i.exec(t);
  if (after) return after[1].toUpperCase();
  const word = /\b([A-Z0-9]{5})\b/.exec(t.toUpperCase().replace(/HTTPS?:\S+/g, ''));
  if (word && t.length > 6) return word[1];
  return t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

export function Home({
  onCreate,
  onTogether,
  onSolo,
  onJoin,
  onResume,
  notice,
  clearNotice,
}: {
  onCreate(gameId: string, name: string): void;
  /** opens a table where the players choose the game */
  onTogether(name: string): void;
  onSolo(gameId: string, name: string): void;
  onJoin(code: string, name: string): void;
  onResume(): void;
  notice: string | null;
  clearNotice(): void;
}) {
  const { t } = useI18n();
  const invite = new URLSearchParams(location.search).get('t')?.toUpperCase() ?? '';
  const [name, setName] = useState(() => cleanName(localStorage.getItem('tgos.name')));
  const [code, setCode] = useState(invite);
  const [nameErr, setNameErr] = useState(false);
  const [avatar, setAvatar] = useState(myAvatar);
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const canPaste = typeof navigator !== 'undefined' && (!!phone || !!navigator.clipboard?.readText);
  const last = lastSession();

  useEffect(() => {
    if (invite) nameRef.current?.focus();
  }, [invite]);

  const withName = (fn: (n: string) => void) => {
    const n = name.trim();
    if (!n) {
      setNameErr(true);
      nameRef.current?.focus();
      return;
    }
    localStorage.setItem('tgos.name', n);
    fn(n);
  };

  const soon = Math.max(0, PLANNED_GAMES - CLIENT_GAMES.filter((g) => !g.solo).length);
  const [show, setShow] = useState<'all' | 'family' | 'solo'>('all');

  return (
    <div className="home">
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          <SoundButton />
          <LangSwitch />
        </div>
      </header>

      <section className="hero">
        <h1 className="hero-title">{t('app.name')}</h1>
        <p className="hero-sub">{t('app.tagline')}</p>
      </section>

      {notice && (
        <div className="notice" role="alert">
          <span>{t(notice)}</span>
          <button className="btn btn-ghost btn-small" onClick={clearNotice}>
            {t('common.ok')}
          </button>
        </div>
      )}

      {last && !invite && (
        <div className="notice notice-gold">
          <span>{t('home.resume', { code: last.code })}</span>
          <button className="btn btn-small" onClick={onResume} data-testid="resume">
            {t('home.resumeBtn')}
          </button>
        </div>
      )}

      <section className="panel identity">
        <AvatarChooser value={avatar} name={name} onPick={(id) => setAvatar(keepAvatar(id))} />
        <label className="field">
          <span className="field-label">{t('home.yourName')}</span>
          <input
            ref={nameRef}
            className={'input' + (nameErr ? ' is-error' : '')}
            value={name}
            maxLength={NAME_MAX}
            placeholder={t('home.namePh')}
            autoComplete="nickname"
            data-testid="name"
            onChange={(e) => {
              setName(e.target.value);
              setNameErr(false);
            }}
          />
          {nameErr && <span className="field-err">{t('home.needName')}</span>}
          {name.length >= NAME_MAX && (
            <span className="field-hint" role="status" data-testid="name-max">
              {t('home.nameMax', { n: NAME_MAX })}
            </span>
          )}
        </label>
        <form
          className="join"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim().length >= 4) withName((n) => onJoin(code.trim(), n));
          }}
        >
          <label className="field">
            <span className="field-label">{t('home.join')}</span>
            <div className="join-row">
              <input
                ref={codeRef}
                className="input input-code"
                value={code}
                maxLength={5}
                placeholder="ABCDE"
                autoCapitalize="characters"
                spellCheck={false}
                data-testid="code"
                onPaste={(e) => {
                  const txt = e.clipboardData.getData('text');
                  if (txt) {
                    e.preventDefault();
                    setCode(codeFrom(txt));
                  }
                }}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
              />
              {canPaste && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  data-testid="paste"
                  onClick={async () => {
                    try {
                      const txt = phone ? phone.paste() : await navigator.clipboard.readText();
                      if (txt) setCode(codeFrom(txt));
                    } catch {
                      codeRef.current?.focus();
                    }
                  }}
                >
                  📋 {t('home.paste')}
                </button>
              )}
              <button className={'btn' + (invite ? ' btn-gold' : '')} disabled={code.length < 4} data-testid="join">
                {t('home.joinBtn')}
              </button>
            </div>
          </label>
          {code.length >= 4 && matchMedia('(min-width: 700px)').matches && (
            <a className="link home-tv" href={`${location.pathname}?tv=${code}`} data-testid="tv-here">
              📺 {t('tv.here')}
            </a>
          )}
        </form>
      </section>

      {!invite && (
        <section className="together">
          <div>
            <h2 className="together-title">{t('home.together')}</h2>
            <p>{t('home.togetherSub')}</p>
          </div>
          <button className="btn btn-gold btn-big" onClick={() => withName(onTogether)} data-testid="open-table">
            {t('home.create')}
          </button>
        </section>
      )}

      <nav className="seg" aria-label={t('home.games')}>
        {(['all', 'family', 'solo'] as const).map((k) => (
          <button key={k} className={'seg-btn' + (show === k ? ' is-on' : '')} onClick={() => setShow(k)} aria-pressed={show === k} data-testid={'show-' + k}>
            {t(k === 'solo' ? 'home.soloTitle' : 'home.' + k)}
          </button>
        ))}
      </nav>

      {show !== 'solo' && (
        <section className="catalog">
          <h2 className="section-title">{t('home.family')}</h2>
          <div className="game-grid">
            {CLIENT_GAMES.filter((g) => !g.solo).map((g) => (
              <article key={g.id} className="game-card" style={{ ['--accent' as any]: g.accent }}>
                <div className="game-cover">
                  <g.Cover />
                </div>
                <div className="game-body">
                  <h3 className="game-name">{t(`${g.id}.name`)}</h3>
                  <p className="game-pitch">{t(`${g.id}.pitch`)}</p>
                  <div className="game-meta">
                    <span>👥 {g.minPlayers === g.maxPlayers ? t('home.playersN', { n: g.minPlayers }) : t('home.players', { min: g.minPlayers, max: g.maxPlayers })}</span>
                    <span>⏱ {t('home.minutes', { n: g.minutes })}</span>
                  </div>
                  <button className="btn btn-gold btn-wide" onClick={() => withName((n) => onCreate(g.id, n))} data-testid={`create-${g.id}`}>
                    {t('home.create')}
                  </button>
                </div>
              </article>
            ))}
            {soon > 0 && (
              <article className="game-card game-soon">
                <div className="soon-grid" aria-hidden>
                  {Array.from({ length: 9 }, (_, i) => (
                    <span key={i} style={{ ['--i' as any]: i }} />
                  ))}
                </div>
                <div className="game-body">
                  <h3 className="game-name">{t('home.soon')}</h3>
                  <p className="game-pitch">{t('home.soonCount', { n: soon })}</p>
                </div>
              </article>
            )}
          </div>
        </section>
      )}

      {show !== 'family' && (
        <section className="catalog">
          <h2 className="section-title">{t('home.soloTitle')}</h2>
          <p className="muted catalog-sub">{t('home.soloSub')}</p>
          <div className="game-grid">
            {CLIENT_GAMES.filter((g) => g.solo).map((g) => (
              <article key={g.id} className="game-card" style={{ ['--accent' as any]: g.accent }}>
                <div className="game-cover">
                  <g.Cover />
                </div>
                <div className="game-body">
                  <h3 className="game-name">{t(`${g.id}.name`)}</h3>
                  <p className="game-pitch">{t(`${g.id}.pitch`)}</p>
                  <div className="game-meta">
                    <span>👤 {t('home.onePlayer')}</span>
                    <span>⏱ {t('home.minutes', { n: g.minutes })}</span>
                  </div>
                  <button className="btn btn-gold btn-wide" onClick={() => onSolo(g.id, name.trim())} data-testid={`solo-${g.id}`}>
                    {t(savedSolo(g.id) ? 'home.continue' : 'home.play')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="how">
        <h2 className="section-title">{t('home.how')}</h2>
        <ol className="how-list">
          {['home.how1', 'home.how2', 'home.how3'].map((k, i) => (
            <li key={k}>
              <span className="how-n">{i + 1}</span>
              {t(k)}
            </li>
          ))}
        </ol>
      </section>

      <footer className="foot">By MartinB · FR / EN</footer>
    </div>
  );
}
