import { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { openBox, prettyNumber, tvLink, type OnBox } from '../../net/tvbox';
import { useI18n, type Lang } from '../i18n';
import { Brand } from '../ui/Brand';
import { TvShell } from './Shell';
import './tv.css';
import './box.css';

/** The name this TV has in its own settings, from our TV app (tvapp/); a plain browser has none. */
const tvName = () => {
  try {
    return (window as { TableTV?: { name(): string } }).TableTV?.name() ?? '';
  } catch {
    return '';
  }
};

/** the phone that runs the table does not answer: so long after, the TV shows its number again; much later it gives that table up */
const GIVE_UP_MS = 10 * 60_000;

/** Our TV app when no table is on: the TV's number, large, and its QR code. A phone that types or scans it sends its table here; the remote's Back button returns. */
export function TvBox() {
  const { t, setLang } = useI18n();
  const [number, setNumber] = useState('');
  const [up, setUp] = useState(false);
  const [table, setTable] = useState('');
  const now = useRef('');
  now.current = table;
  // the table's phone is gone (its app was closed, its battery is empty): the TV must not stay on that table for ever (Martin, 2026-12-29: "I can't leave the table")
  const [away, setAway] = useState(false);
  const lost = useRef(false);
  lost.current = away;
  const news = useRef<Omit<OnBox, 'code'> | null>(null);
  if (!table) news.current = null;

  /** Leaves the table at once: a TV stick at work can be slow to go back a step, or not do it at all. */
  const leave = useRef(() => {
    if (!now.current) return false;
    setTable('');
    history.back();
    return true;
  }).current;

  useEffect(() => {
    const off = () => setTable('');
    // a TV with a keyboard: the same as Back
    const key = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === 'Backspace') && leave();
    addEventListener('keydown', key);
    const close = openBox({
      number: setNumber,
      line: setUp,
      name: tvName,
      now: () => (now.current && !lost.current ? { game: '', n: 0, playing: false, ...news.current, code: now.current } : null),
      ask(a) {
        if (a.t === 'what') return;
        if (a.t === 'stop') return void (now.current === a.code && leave());
        setLang(a.lang as Lang);
        // one step in the history for "a table is on": Back leaves it, and Back again leaves the app
        if (!now.current) history.pushState({ tgos: 'on' }, '');
        setTable(a.code);
      },
    });
    addEventListener('popstate', off);
    // the remote's Back button in our TV app: true = a table was on, and is left
    const app = window as { __tvBack?: () => boolean };
    app.__tvBack = leave;
    return () => (close(), removeEventListener('popstate', off), removeEventListener('keydown', key), void delete app.__tvBack);
  }, [setLang, leave]);

  // "the table is closed" stays readable for a moment
  const bye = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => (setAway(false), () => clearTimeout(bye.current)), [table]);
  useEffect(() => {
    if (!away) return;
    const id = setTimeout(leave, GIVE_UP_MS);
    return () => clearTimeout(id);
  }, [away, leave]);
  const qr = useMemo(() => {
    if (!number) return '';
    const q = qrcode(0, 'M');
    q.addData(tvLink(number));
    q.make();
    return q.createDataURL(8, 16);
  }, [number]);
  const shell = table && <TvShell key={table} table={table} box={{ number, away: setAway, news: (x) => void (news.current = x), closed: () => void (bye.current = setTimeout(leave, 7000)) }} />;

  return (
   <>
    {shell}
    {(!table || away) && <div className="box" data-testid="box">
      <Brand />
      <div className="box-main">
        <section className="box-card">
          {qr && <img className="box-qr" src={qr} alt="" />}
          <h1>{t('tv.box.title')}</h1>
          {tvName() && <p className="box-name">{tvName()}</p>}
          <p className="box-number" data-testid="box-number">
            {prettyNumber(number)}
          </p>
          <p className="box-line" data-up={up || undefined}>
            <span className="pulse" /> {t(up ? 'tv.box.wait' : 'tv.box.line')}
          </p>
        </section>
        <ol className="box-steps">
          {['tv.box.1', 'tv.box.2', 'tv.box.3'].map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ol>
      </div>
      <p className="box-foot">{away ? t('tv.box.away', { code: table }) : t('tv.box.asks')}</p>
    </div>}
   </>
  );
}
