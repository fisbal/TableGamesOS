import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { siteUrl, webUrl } from '../../shared/site';
import { useI18n } from '../i18n';
import { appUrl, canApp } from './native';
import '../tv/button.css';
import './remote.css';

/** In the game: "Get the controller". It opens the controller's page in the browser, which is where a phone lets a page become an app. */
export function GetRemote() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState('');
  const url = webUrl('remote/');
  const desk = matchMedia('(min-width: 900px) and (pointer: fine)').matches;
  useEffect(() => {
    if (!open || !desk) return;
    void import('qrcode-generator').then((m) => {
      const q = m.default(0, 'M');
      q.addData(url);
      q.make();
      setQr(q.createDataURL(6, 12));
    });
  }, [open, desk, url]);
  return (
    <>
      <button className="btn btn-ghost tv-btn" onClick={() => setOpen(true)} data-testid="remote-get">
        <img src={siteUrl('remote/icon-192.png')} alt="" width={24} height={24} /> {t('remote.get')}
      </button>
      {open &&
        createPortal(
          <div className="modal-back rem-over" role="dialog" aria-modal="true" aria-label={t('remote.get')} onClick={() => setOpen(false)}>
            <div className="modal tv-modal rem-get" onClick={(e) => e.stopPropagation()} data-testid="remote-modal">
              <img src={siteUrl('remote/icon-192.png')} alt="" width={84} height={84} />
              <h2 className="modal-title">{t('remote.get')}</h2>
              <p>{t('remote.getNote')}</p>
              {desk ? (
                <>
                  <p>{t('remote.scan')}</p>
                  {qr && <img src={qr} alt="" width={170} height={170} className="rem-qr" />}
                  <b className="rem-url">{url.replace(/^https?:\/\//, '')}</b>
                </>
              ) : (
                <ol className="tv-steps">
                  {(canApp ? ['remote.app1', 'remote.app2', 'remote.app3'] : ['remote.get1', 'remote.get2', 'remote.get3']).map((k) => (
                    <li key={k}>{t(k)}</li>
                  ))}
                </ol>
              )}
              {!desk && (
                <a className="btn btn-gold btn-big" href={canApp ? appUrl() : url} target="_blank" rel="noopener" data-testid="remote-open">
                  {t(canApp ? 'remote.appGet' : 'remote.open')}
                </a>
              )}
              <button className="btn btn-ghost" onClick={() => setOpen(false)} data-testid="remote-close">
                {t('tv.close')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
