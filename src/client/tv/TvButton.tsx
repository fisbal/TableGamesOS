import { useState } from 'react';
import { useI18n } from '../i18n';
import { tv, useTv } from './phone';
import './button.css';

const Icon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2.5" y="4.5" width="19" height="12.5" rx="2" />
    <path d="M8 20.5h8" />
  </svg>
);

/** "Show on the TV", with what to do next. In the Android app it opens the phone's list of TVs. */
export function TvButton({ code }: { code: string }) {
  const { t } = useI18n();
  const status = useTv();
  const [open, setOpen] = useState(false);
  const [noList, setNoList] = useState(false);
  const page = `${location.pathname}?tv=${code}`;
  const wide = matchMedia('(min-width: 900px) and (pointer: fine)').matches;
  return (
    <>
      <button className={'btn btn-ghost tv-btn' + (status === 'on' ? ' is-on' : '')} onClick={() => setOpen(true)} data-testid="tv">
        <Icon /> {t(status === 'on' ? 'tv.on' : 'tv.show')}
      </button>
      {open && (
        <div className="modal-back" role="dialog" aria-modal="true" aria-label={t('tv.show')} onClick={() => setOpen(false)}>
          <div className="modal tv-modal" onClick={(e) => e.stopPropagation()} data-testid="tv-modal">
            <h2 className="modal-title">{t(status === 'on' ? 'tv.on' : 'tv.show')}</h2>
            <p>{t(status === 'on' ? 'tv.onNote' : 'tv.note')}</p>
            {status === 'none' ? (
              <>
                <ol className="tv-steps">
                  {['tv.pc1', 'tv.pc2', 'tv.pc3'].map((k) => (
                    <li key={k}>{t(k, { code })}</li>
                  ))}
                </ol>
                {wide && (
                  <a className="btn btn-gold" href={page} target="_blank" rel="noopener" data-testid="tv-window">
                    {t('tv.window')}
                  </a>
                )}
              </>
            ) : status === 'on' ? (
              <button className="btn btn-danger" onClick={() => (tv.stop(), setOpen(false))} data-testid="tv-stop">
                {t('tv.stop')}
              </button>
            ) : (
              <>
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
              </>
            )}
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>
              {t('tv.close')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
