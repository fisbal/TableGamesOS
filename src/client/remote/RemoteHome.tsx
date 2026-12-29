/** The controller's first screen: the player's TVs and what is on, one tap from the console (vite.config.ts makes its page, /remote/). */
import { useEffect, useState, type FormEvent } from 'react';
import { cleanName, NAME_MAX } from '../../net/host';
import { lastSession } from '../../net/peer';
import { callBox, forgetTv, isNumber, myTvs, prettyNumber, rememberTv, renameTv, watchBoxes, type BoxState } from '../../net/tvbox';
import { siteUrl } from '../../shared/site';
import { clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { SoundButton } from '../sound/SoundButton';
import { portrait } from '../ui/portraits';
import { AvatarChooser } from '../ui/AvatarChooser';
import { LangSwitch } from '../ui/LangSwitch';
import { keepAvatar, myAvatar } from '../ui/mine';
import { install, useInstall } from './install';
import '../tv/button.css';
import './remote.css';

const Screen = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2.5" y="4.5" width="19" height="12.5" rx="2" />
    <path d="M8 20.5h8" />
  </svg>
);

/** What was typed: a TV's number (6 digits) or a table's code (5 letters and digits). */
const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export function RemoteHome({ onJoin, onTv, onResume, notice, clearNotice }: { onJoin(code: string, name: string): void; onTv(n: string, name: string): void; onResume(): void; notice: string | null; clearNotice(): void }) {
  const { t } = useI18n();
  const way = useInstall();
  const [name, setName] = useState(() => cleanName(localStorage.getItem('tgos.name')));
  const [avatar, setAvatar] = useState(myAvatar);
  const [who, setWho] = useState(!name.trim());
  const [tvs, setTvs] = useState(myTvs);
  const [state, setState] = useState<Record<string, BoxState>>({});
  const [edit, setEdit] = useState<{ n: string; name: string } | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const last = lastSession();
  const list = tvs.map((x) => x.n).sort().join();

  useEffect(() => watchBoxes(list ? list.split(',') : [], (n, s) => setState((o) => ({ ...o, [n]: s }))), [list]);

  const named = (e?: FormEvent) => {
    e?.preventDefault();
    const n = cleanName(name);
    if (!n) return;
    localStorage.setItem('tgos.name', n);
    setName(n);
    setWho(false);
  };
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setWrong('');
    if (!isNumber(typed)) return onJoin(typed, name);
    setBusy(true);
    const { r, name: own, on } = await callBox(typed, { t: 'what' });
    setBusy(false);
    if (r !== 'ok') return setWrong('tv.send.' + r);
    rememberTv(typed, own);
    setTvs(myTvs());
    setState((o) => ({ ...o, [typed]: { name: own, on } }));
    setTyped('');
    if (on) onJoin(on.code, name);
  };
  const ready = typed.length === 5 || isNumber(typed);

  return (
    <div className="rem" data-testid="remote-home">
      <header className="topbar">
        <span className="rem-brand">
          <img src={siteUrl('remote/icon-192.png')} alt="" width={44} height={44} />
          <b>{t('remote.name')}</b>
        </span>
        <div className="topbar-actions">
          <SoundButton />
          <LangSwitch />
        </div>
      </header>

      {notice && (
        <div className="notice" role="alert">
          <span>{t(notice)}</span>
          <button className="btn btn-ghost btn-small" onClick={clearNotice}>
            {t('common.ok')}
          </button>
        </div>
      )}

      {way !== 'none' && (
        <section className="rem-card rem-keep" data-testid="remote-keep">
          <h2>{t('remote.add')}</h2>
          <p className="muted">{t('remote.addNote')}</p>
          {way === 'button' ? (
            <button className="btn btn-gold" onClick={() => void install()} data-testid="remote-install">
              {t('remote.addBtn')}
            </button>
          ) : (
            <details>
              <summary className="btn btn-gold" data-testid="remote-how">
                {t('remote.addBtn')}
              </summary>
              <ol className="tv-steps">
                {[1, 2, 3].map((i) => (
                  <li key={i}>{t(`remote.${way === 'apple' ? 'ios' : 'and'}${i}`)}</li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}

      {who ? (
        <form className="rem-card" onSubmit={named}>
          <h2>{t('remote.who')}</h2>
          <AvatarChooser value={avatar} name={name} onPick={(id) => setAvatar(keepAvatar(id))} />
          <div className="rem-row">
            <input className="input" value={name} maxLength={NAME_MAX} placeholder={t('home.namePh')} aria-label={t('home.yourName')} autoComplete="nickname" onChange={(e) => setName(e.target.value)} data-testid="name" />
            <button className={'btn ' + (name.trim() ? 'btn-gold' : 'btn-ghost')} disabled={!name.trim()} data-testid="remote-named">
              {t('remote.ok')}
            </button>
          </div>
        </form>
      ) : (
        <>
          <button className="rem-me" onClick={() => setWho(true)} data-testid="remote-who">
            <span className="rem-face">
              <img src={portrait(avatar)} alt="" width={48} height={48} />
            </span>
            <span>
              <small>{t('remote.as')}</small>
              <b>{name}</b>
            </span>
            <i>{t('remote.change')}</i>
          </button>

          {last && (
            <div className="notice notice-gold">
              <span>{t('home.resume', { code: last.code })}</span>
              <button className="btn btn-small btn-gold" onClick={onResume} data-testid="resume">
                {t('home.resumeBtn')}
              </button>
            </div>
          )}

          {tvs.length > 0 && (
            <section className="rem-tvs">
              <h2>{t('remote.tvs')}</h2>
              <ul className="tv-mine">
                {tvs.map(({ n, name: own }) => {
                  const s = state[n], on = s?.on, game = on && clientGame(on.game) ? t(`${on.game}.name`) : '';
                  const label = own || s?.name || t('tv.one', { n: prettyNumber(n) });
                  if (edit?.n === n)
                    return (
                      <li key={n}>
                        <form
                          className="tv-rename"
                          onSubmit={(e) => {
                            e.preventDefault();
                            renameTv(n, edit.name);
                            setTvs(myTvs());
                            setEdit(null);
                          }}
                        >
                          <input className="input" autoFocus maxLength={28} aria-label={t('tv.name')} placeholder={t('tv.name')} value={edit.name} onChange={(e) => setEdit({ n, name: e.target.value })} data-testid="tv-name" />
                          <button className="btn btn-gold" data-testid="tv-save">
                            {t('tv.save')}
                          </button>
                          <button type="button" className="btn btn-ghost" onClick={() => (forgetTv(n), setTvs(myTvs()), setEdit(null))} data-testid="tv-forget">
                            {t('tv.forget')}
                          </button>
                        </form>
                      </li>
                    );
                  return (
                    <li key={n} className={'rem-tv' + (on ? ' is-live' : s ? '' : ' is-off')} data-testid={'remote-tv-' + n}>
                      <button className="tv-row" disabled={!s} onClick={() => (on ? onJoin(on.code, name) : onTv(n, name))} data-testid={'remote-go-' + n}>
                        <Screen />
                        <span>
                          <b>{label}</b>
                          <small>{s === undefined ? t('remote.look') : !s ? t('remote.off') : !on ? t('remote.idle') : !on.playing || !game ? t('remote.lobby') : t(on.n === 1 ? 'remote.n1' : 'remote.n', { game, n: on.n })}</small>
                        </span>
                        {s && <em className={on ? 'is-play' : ''}>{t(on ? 'remote.play' : 'remote.choose')}</em>}
                      </button>
                      <button className="tv-pen" aria-label={t('tv.rename')} title={t('tv.rename')} onClick={() => setEdit({ n, name: own })} data-testid={'tv-edit-' + n}>
                        ✎
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <form className="rem-card" onSubmit={(e) => void go(e)}>
            <h2>{t(tvs.length ? 'remote.other' : 'remote.first')}</h2>
            <p>{t('remote.type')}</p>
            <div className="rem-row">
              <input className="input rem-code" value={typed} placeholder="••••••" aria-label={t('remote.field')} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => (setTyped(clean(e.target.value)), setWrong(''))} data-testid="remote-code" />
              <button className={'btn ' + (ready ? 'btn-gold' : 'btn-ghost')} disabled={!ready || busy} data-testid="remote-join">
                {t(busy ? 'remote.look' : 'remote.join')}
              </button>
            </div>
            {wrong && <p className="tv-warn" role="alert">{t(wrong)}</p>}
          </form>
        </>
      )}

      <a className="link rem-whole" href={siteUrl()}>
        {t('remote.whole')}
      </a>
    </div>
  );
}
