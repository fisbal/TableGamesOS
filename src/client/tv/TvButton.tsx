import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { callBox, cleanNumber, forgetTv, isNumber, myTvs, prettyNumber, readScan, rememberTv, renameTv } from '../../net/tvbox';
import { useI18n } from '../i18n';
import { canScan, ScanIcon, Scanner } from '../scan/Scanner';
import { tv, useTv } from './phone';
import './button.css';

const Icon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2.5" y="4.5" width="19" height="12.5" rx="2" />
    <path d="M8 20.5h8" />
  </svg>
);

/** a web address may only be cut after a slash */
const address = (s: string) => s.replace(/\//g, '/\u200b');

/** the TVs that show this table, sent from here: kept while the page lives, whichever screen the button is on */
let sent: { code: string; boxes: string[] } = { code: '', boxes: [] };

/** a table that was sent to a TV from somewhere else (the controller) */
export const markSent = (code: string, n: string) => void (sent = { code, boxes: [n] });

/** "Show on the TV", with what to do next: our TV app on any number of TVs, or (Android app) the phone's own list of TVs. */
export function TvButton({ code }: { code: string }) {
  const { t, lang } = useI18n();
  const status = useTv();
  const [open, setOpen] = useState(false);
  const [noList, setNoList] = useState(false);
  const [shown, setShown] = useState(sent.code === code ? sent.boxes : []);
  const [mine, setMine] = useState(myTvs);
  const [typing, setTyping] = useState(!mine.length);
  const [number, setNumber] = useState('');
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState('');
  const [wrong, setWrong] = useState('');
  const [edit, setEdit] = useState<{ n: string; name: string } | null>(null);
  const native = status === 'on';
  const on = native || shown.length > 0;
  const wide = matchMedia('(min-width: 900px) and (pointer: fine)').matches;

  const now = (boxes: string[]) => {
    sent = { code, boxes };
    setShown(boxes);
  };
  const send = async (n: string) => {
    if (busy || !isNumber(n)) return;
    setBusy(n);
    setWrong('');
    const { r, name } = await callBox(n, { t: 'show', code, lang });
    setBusy('');
    if (r !== 'ok') return setWrong('tv.send.' + r);
    rememberTv(n, name);
    setMine(myTvs());
    setTyping(false);
    setNumber('');
    now([...shown.filter((x) => x !== n), n]);
  };
  const stop = (n: string) => {
    void callBox(n, { t: 'stop', code });
    now(shown.filter((x) => x !== n));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(number);
  };

  return (
    <>
      <button className={'btn btn-ghost tv-btn' + (on ? ' is-on' : '')} onClick={() => setOpen(true)} data-testid="tv">
        <Icon /> {t(on ? 'tv.on' : 'tv.show')}
      </button>
      {open && createPortal(
        <div className="modal-back" role="dialog" aria-modal="true" aria-label={t('tv.show')} onClick={() => (setOpen(false), setScan(false))}>
          <div className="modal tv-modal" onClick={(e) => e.stopPropagation()} data-testid="tv-modal">
            <h2 className="modal-title">{t(on ? 'tv.on' : 'tv.show')}</h2>
            <p>{t(on ? 'tv.onNote' : 'tv.note')}</p>
            {native ? (
              <button className="btn btn-danger" onClick={() => (tv.stop(), setOpen(false))} data-testid="tv-stop">
                {t('tv.stop')}
              </button>
            ) : (
              <>
                {status !== 'none' && (
                  <section className="tv-way">
                    <h3>{t('tv.native')}</h3>
                    {status === 'off' && (
                      <ol className="tv-steps">
                        {['tv.step1', 'tv.step2', 'tv.step3'].map((k) => (
                          <li key={k}>{t(k)}</li>
                        ))}
                      </ol>
                    )}
                    {noList && <p className="tv-warn" role="alert">{t('tv.noList')}</p>}
                    <button className="btn btn-gold btn-big" onClick={() => setNoList(!tv.show())} data-testid="tv-start">
                      {t(status === 'found' ? 'tv.start' : 'tv.choose')}
                    </button>
                  </section>
                )}
                <section className="tv-way">
                  <h3>{t(mine.length ? 'tv.mine' : 'tv.send.title')}</h3>
                  {mine.length > 0 && (
                    <ul className="tv-mine">
                      {mine.map(({ n, name }) =>
                        edit?.n === n ? (
                          <li key={n}>
                            <form
                              className="tv-rename"
                              onSubmit={(e) => {
                                e.preventDefault();
                                renameTv(n, edit.name);
                                setMine(myTvs());
                                setEdit(null);
                              }}
                            >
                              <input className="input" autoFocus maxLength={28} aria-label={t('tv.name')} placeholder={t('tv.name')} value={edit.name} onChange={(e) => setEdit({ n, name: e.target.value })} data-testid="tv-name" />
                              <button className="btn btn-gold" data-testid="tv-save">
                                {t('tv.save')}
                              </button>
                              <button type="button" className="btn btn-ghost" onClick={() => (shown.includes(n) && stop(n), forgetTv(n), setMine(myTvs()), setEdit(null), setTyping(!myTvs().length))} data-testid="tv-forget">
                                {t('tv.forget')}
                              </button>
                            </form>
                          </li>
                        ) : (
                          <li key={n} className={shown.includes(n) ? 'is-on' : ''}>
                            <button className="tv-row" aria-pressed={shown.includes(n)} disabled={!!busy} onClick={() => (shown.includes(n) ? stop(n) : void send(n))} data-testid={'tv-box-' + n}>
                              <Icon />
                              <span>
                                <b>{name || t('tv.one', { n: prettyNumber(n) })}</b>
                                <small>{t(busy === n ? 'tv.is.busy' : shown.includes(n) ? 'tv.is.on' : 'tv.is.off')}</small>
                              </span>
                              <i className="tv-switch" aria-hidden />
                            </button>
                            <button className="tv-pen" aria-label={t('tv.rename')} title={t('tv.rename')} onClick={() => setEdit({ n, name })} data-testid={'tv-edit-' + n}>
                              ✎
                            </button>
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                  {typing ? (
                    <>
                      <p>{t('tv.send.note')}</p>
                      <form className="tv-form" onSubmit={submit}>
                        <input
                          className="input"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="000 000"
                          aria-label={t('tv.send.number')}
                          value={number.length > 3 ? prettyNumber(number) : number}
                          onChange={(e) => (setNumber(cleanNumber(e.target.value)), setWrong(''))}
                          data-testid="tv-number"
                        />
                        <button className={'btn ' + (isNumber(number) ? 'btn-gold' : 'btn-ghost')} disabled={!!busy || !isNumber(number)} data-testid="tv-send">
                          {t(busy ? 'tv.send.busy' : 'tv.send.go')}
                        </button>
                      </form>
                    </>
                  ) : (
                    <button className="btn btn-ghost" onClick={() => setTyping(true)} data-testid="tv-other">
                      ＋ {t('tv.send.other')}
                    </button>
                  )}
                  {canScan && !scan && (
                    <button className="btn btn-ghost tv-scan" onClick={() => (setScan(true), setWrong(''))} data-testid="tv-scan">
                      <ScanIcon /> {t('scan.go')}
                    </button>
                  )}
                  {scan && (
                    <Scanner
                      onText={(s) => {
                        const { box } = readScan(s);
                        if (box) setScan(false), void send(box);
                        return !!box;
                      }}
                    />
                  )}
                  {wrong && <p className="tv-warn" role="alert">{t(wrong)}</p>}
                  <details>
                    <summary data-testid="tv-get">{t('tv.get')}</summary>
                    <ol className="tv-steps">
                      {['tv.get.1', 'tv.get.2', 'tv.get.3'].map((k) => (
                        <li key={k}>{address(t(k))}</li>
                      ))}
                    </ol>
                    <p>{address(t('tv.get.pc'))}</p>
                  </details>
                </section>
                {status === 'none' && wide && (
                  <a className="btn btn-ghost" href={`${location.pathname}?tv=${code}`} target="_blank" rel="noopener" data-testid="tv-window">
                    {t('tv.window')}
                  </a>
                )}
              </>
            )}
            <button className="btn btn-ghost" onClick={() => (setOpen(false), setScan(false))}>
              {t('tv.close')}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
