/** The controller before a table: who plays, the player's TVs and what is on, a TV's number. One small page at a time on the console's screen. */
import { useEffect, useState, type FormEvent } from 'react';
import { AVATARS, avatarDef } from '../../shared/avatars';
import { cleanName, NAME_MAX } from '../../net/host';
import { lastSession } from '../../net/peer';
import { callBox, forgetTv, isNumber, myTvs, prettyNumber, rememberTv, renameTv, watchBoxes, type BoxState } from '../../net/tvbox';
import { siteUrl } from '../../shared/site';
import { appUrl, canApp } from './native';
import { clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { setPadOn } from '../pad/point';
import { SoundButton } from '../sound/SoundButton';
import { portrait } from '../ui/portraits';
import { LangSwitch } from '../ui/LangSwitch';
import { keepAvatar, myAvatar } from '../ui/mine';
import { Console } from './Console';
import { install, useInstall } from './install';
import '../tv/button.css';

const Screen = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2.5" y="4.5" width="19" height="12.5" rx="2" />
    <path d="M8 20.5h8" />
  </svg>
);
const Arrow = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden>
    <path d={back ? 'M15 4 7 12l8 8' : 'm9 4 8 8-8 8'} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** What was typed: a TV's number (6 digits) or a table's code (5 letters and digits). */
const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const KEYS = [...'1234567890'], LETTERS = [...'ABCDEFGHJKMNPQRSTUVWXYZ'];
type Page = 'who' | 'tvs' | 'number' | 'icon';

export function RemoteHome({ onJoin, onTv, onResume, notice, clearNotice }: { onJoin(code: string, name: string): void; onTv(n: string, name: string): void; onResume(): void; notice: string | null; clearNotice(): void }) {
  const { t } = useI18n();
  const way = useInstall();
  const last = lastSession();
  const gone = notice === 'err.noRoom';
  const [name, setName] = useState(() => cleanName(localStorage.getItem('tgos.name')));
  const [avatar, setAvatar] = useState(myAvatar);
  const [tvs, setTvs] = useState(myTvs);
  const home = (): Page => (myTvs().length || lastSession() ? 'tvs' : 'number');
  const [page, setPage] = useState<Page>(() => (!name.trim() ? 'who' : home()));
  const [state, setState] = useState<Record<string, BoxState>>({});
  const [edit, setEdit] = useState<{ n: string; name: string } | null>(null);
  const [typed, setTyped] = useState('');
  const [abc, setAbc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const list = tvs.map((x) => x.n).sort().join();

  useEffect(() => setPadOn(true), []);
  useEffect(() => watchBoxes(list ? list.split(',') : [], (n, s) => setState((o) => ({ ...o, [n]: s }))), [list]);

  const turn = (by: number) => {
    const i = AVATARS.findIndex((a) => a.id === avatarDef(avatar)?.id);
    setAvatar(keepAvatar(AVATARS[(i + by + AVATARS.length) % AVATARS.length]!.id));
  };
  const named = (e: FormEvent) => {
    e.preventDefault();
    const n = cleanName(name);
    if (!n) return;
    localStorage.setItem('tgos.name', n);
    setName(n);
    (document.activeElement as HTMLElement | null)?.blur();
    setPage(home());
  };
  const type = (s: string) => {
    setTyped(clean(s));
    setWrong('');
    if (notice) clearNotice();
  };
  const go = async (what: string) => {
    if (busy) return;
    setWrong('');
    if (!isNumber(what)) return onJoin(what, name);
    setBusy(true);
    const { r, name: own, on } = await callBox(what, { t: 'what' });
    setBusy(false);
    if (r !== 'ok') return setWrong('tv.send.' + r);
    rememberTv(what, own);
    setTvs(myTvs());
    setState((o) => ({ ...o, [what]: { name: own, on } }));
    setTyped('');
    if (on) onJoin(on.code, name);
    else setPage('tvs');
  };
  const key = (k: string) => {
    if (busy) return;
    const next = clean(typed + k);
    type(next);
    // the last digit of a TV's number: nothing more to press
    if (isNumber(next) && !isNumber(typed)) void go(next);
  };
  const ready = typed.length === 5 || isNumber(typed);
  const warn = wrong || (gone ? 'remote.gone' : notice);
  // Android has our own app, the best way there; the browser's icon stays the second one
  const direct = way === 'button' && !canApp;
  const keep = () => (direct ? void install() : setPage('icon'));
  const icon = way !== 'none' && (
    <button type="button" className="rc-line" onClick={keep} data-testid={direct ? 'remote-install' : 'remote-how'}>
      <img src={siteUrl('remote/icon-192.png')} alt="" width={34} height={34} />
      <b>{t(canApp ? 'remote.appBtn' : 'remote.addBtn')}</b>
    </button>
  );
  const menu = (
    <>
      <button className="btn btn-ghost" data-shut onClick={() => setPage('who')} data-testid="remote-who">
        {t('remote.change')}
      </button>
      {(way !== 'none' || canApp) && (
        <button className="btn btn-ghost" data-shut onClick={keep}>
          {t(canApp ? 'remote.appBtn' : 'remote.addBtn')}
        </button>
      )}
      <a className="btn btn-ghost rem-whole" href={siteUrl()} target="_top">
        {t('remote.whole')}
      </a>
      <span className="pad-menu-row">
        <SoundButton />
        <LangSwitch />
      </span>
    </>
  );
  const head = { who: t('remote.who'), tvs: t('remote.hello', { name }), number: t('remote.first'), icon: t('remote.add') }[page];

  return (
    <Console title={t('remote.name')} head={head} page={page} menu={menu}>
      {page === 'who' && (
        <form onSubmit={named} data-testid="remote-home">
          <div className="rc-face">
            <button type="button" onClick={() => turn(-1)} aria-label={t('remote.prev')} data-testid="face-prev">
              <Arrow back />
            </button>
            <span>
              <img src={portrait(avatar)} alt="" width={150} height={150} />
              <small>{avatarDef(avatar)?.name}</small>
            </span>
            <button type="button" onClick={() => turn(1)} aria-label={t('remote.next')} data-testid="face-next">
              <Arrow />
            </button>
          </div>
          <div className="rc-name">
            <input className="input" value={name} maxLength={NAME_MAX} placeholder={t('home.yourName')} aria-label={t('home.yourName')} autoComplete="nickname" enterKeyHint="done" data-pad-first={name.trim() ? undefined : ''} onChange={(e) => setName(e.target.value)} data-testid="name" />
            <button className="btn btn-gold btn-big" disabled={!name.trim()} data-pad-first={name.trim() ? '' : undefined} data-testid="remote-named">
              {t('remote.ok')}
            </button>
            {!localStorage.getItem('tgos.name') && icon}
          </div>
        </form>
      )}

      {page === 'tvs' && (
        <div data-testid="remote-home">
          {warn && <p className="tv-warn" role="alert">{t(warn)}</p>}
          {last && (
            <button className="rc-line is-back" onClick={onResume} data-testid="resume">
              <b>{t('remote.back', { code: last.code })}</b>
              <em>{t('home.resumeBtn')}</em>
            </button>
          )}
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
                  <button className="tv-row" disabled={!s} data-pad-first={s ? '' : undefined} onClick={() => (on ? onJoin(on.code, name) : onTv(n, name))} data-testid={'remote-go-' + n}>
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
          <button className="rc-line" onClick={() => setPage('number')} data-testid="remote-other">
            <i aria-hidden>+</i>
            <b>{t(tvs.length ? 'remote.other' : 'remote.first')}</b>
          </button>
          {icon}
        </div>
      )}

      {page === 'number' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void go(typed);
          }}
          data-testid="remote-home"
        >
          {/* the TV itself, drawn: the number is typed where it stands on the real one */}
          <label className="rem-set">
            <span>
              <small>{t(busy ? 'remote.look' : 'remote.number')}</small>
              <input className="rem-code" data-nopad value={typed} placeholder="••••••" aria-label={t('remote.field')} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => type(e.target.value)} data-testid="remote-code" />
            </span>
          </label>
          <div className="rc-side">
            {warn ? <p className="tv-warn" role="alert">{t(warn)}</p> : <p className="muted">{t('remote.type')}</p>}
            <div className={'rc-keys' + (abc ? ' is-abc' : '')}>
              {(abc ? LETTERS : KEYS).map((k, i) => (
                <button key={k} type="button" onClick={() => key(k)} data-pad-first={i ? undefined : ''} data-testid={'key-' + k}>
                  {k}
                </button>
              ))}
              {/* a table's code has letters */}
              <button type="button" className="is-abc" aria-pressed={abc} onClick={() => setAbc(!abc)} data-testid="key-abc">
                {abc ? '123' : 'ABC'}
              </button>
              <button type="button" className="is-del" disabled={!typed} onClick={() => type(typed.slice(0, -1))} aria-label={t('remote.del')} data-testid="key-del">
                ⌫
              </button>
              <button className="is-go" disabled={!ready || busy} data-pad-main={ready ? '' : undefined} data-testid="remote-join">
                {t('remote.join')}
              </button>
            </div>
            {(tvs.length > 0 || last) && (
              <button type="button" className="rc-line" onClick={() => setPage('tvs')} data-testid="remote-mine">
                <b>{t('remote.tvs')}</b>
              </button>
            )}
          </div>
        </form>
      )}

      {page === 'icon' && (
        <div data-testid="remote-keep">
          <p className="rc-icon">
            <img src={siteUrl('remote/icon-192.png')} alt="" width={76} height={76} />
            <b>{t(canApp ? 'remote.appNote' : 'remote.addNote')}</b>
          </p>
          <ol className="tv-steps">
            {[1, 2, 3].map((i) => (
              <li key={i}>{t(`remote.${canApp ? 'app' : way === 'apple' ? 'ios' : 'and'}${i}`)}</li>
            ))}
          </ol>
          {canApp && (
            <button className="btn btn-gold btn-big" onClick={() => window.open(appUrl(), '_blank')} data-pad-first="" data-testid="remote-app">
              {t('remote.appGet')}
            </button>
          )}
          {canApp && way === 'button' && (
            <button className="btn btn-ghost" onClick={() => void install()} data-testid="remote-install">
              {t('remote.addBtn')}
            </button>
          )}
          <button className={'btn ' + (canApp ? 'btn-ghost' : 'btn-gold btn-big')} onClick={() => setPage(localStorage.getItem('tgos.name') ? home() : 'who')} data-testid="remote-icon-ok">
            {t('remote.ok')}
          </button>
        </div>
      )}
    </Console>
  );
}
