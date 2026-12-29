import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { callBox, cleanNumber, isNumber, myBoxes, prettyNumber, rememberBox } from '../../net/tvbox';
import { useI18n } from '../i18n';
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

/** our TV app that shows this table, sent from here: kept while the page lives, whichever screen the button is on */
let sent: { box: string; code: string } | null = null;

/** "Show on the TV", with what to do next: our TV app by its number, or (Android app) the phone's own list of TVs. */
export function TvButton({ code }: { code: string }) {
  const { t, lang } = useI18n();
  const status = useTv();
  const [open, setOpen] = useState(false);
  const [noList, setNoList] = useState(false);
  const [box, setBox] = useState(sent?.code === code ? sent.box : '');
  const [boxes, setBoxes] = useState(myBoxes);
  const [typing, setTyping] = useState(!boxes.length);
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const on = status === 'on' || !!box;
  const wide = matchMedia('(min-width: 900px) and (pointer: fine)').matches;

  const send = async (n: string) => {
    if (busy || !isNumber(n)) return;
    setBusy(true);
    setWrong('');
    const r = await callBox(n, { t: 'show', code, lang });
    setBusy(false);
    if (r !== 'ok') return setWrong('tv.send.' + r);
    rememberBox(n);
    setBoxes(myBoxes());
    setTyping(false);
    sent = { box: n, code };
    setBox(n);
  };
  const stop = () => {
    if (status === 'on') tv.stop();
    if (box) void callBox(box, { t: 'stop', code });
    sent = null;
    setBox('');
    setOpen(false);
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
        <div className="modal-back" role="dialog" aria-modal="true" aria-label={t('tv.show')} onClick={() => setOpen(false)}>
          <div className="modal tv-modal" onClick={(e) => e.stopPropagation()} data-testid="tv-modal">
            <h2 className="modal-title">{t(on ? 'tv.on' : 'tv.show')}</h2>
            <p>{t(on ? 'tv.onNote' : 'tv.note')}</p>
            {on ? (
              <button className="btn btn-danger" onClick={stop} data-testid="tv-stop">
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
                  <h3>{t('tv.send.title')}</h3>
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
                        <button className={'btn ' + (isNumber(number) ? 'btn-gold' : 'btn-ghost')} disabled={busy || !isNumber(number)} data-testid="tv-send">
                          {t(busy ? 'tv.send.busy' : 'tv.send.go')}
                        </button>
                      </form>
                    </>
                  ) : (
                    <>
                      {boxes.map((n) => (
                        <button key={n} className="btn btn-gold btn-big" disabled={busy} onClick={() => void send(n)} data-testid={'tv-box-' + n}>
                          {t(busy ? 'tv.send.busy' : 'tv.send.again', { n: prettyNumber(n) })}
                        </button>
                      ))}
                      <button className="btn btn-ghost" onClick={() => setTyping(true)} data-testid="tv-other">
                        {t('tv.send.other')}
                      </button>
                    </>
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
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>
              {t('tv.close')}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
