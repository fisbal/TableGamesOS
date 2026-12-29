import { useEffect, useRef, useState } from 'react';
import { openBox, prettyNumber, type OnBox } from '../../net/tvbox';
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

/** Our TV app when no table is on: the TV's number, large. A phone that types it sends its table here; the remote's Back button returns. */
export function TvBox() {
  const { t, setLang } = useI18n();
  const [number, setNumber] = useState('');
  const [up, setUp] = useState(false);
  const [table, setTable] = useState('');
  const now = useRef('');
  now.current = table;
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
    const close = openBox({
      number: setNumber,
      line: setUp,
      name: tvName,
      now: () => (now.current ? { game: '', n: 0, playing: false, ...news.current, code: now.current } : null),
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
    return () => (close(), removeEventListener('popstate', off), void delete app.__tvBack);
  }, [setLang, leave]);

  // "the table is closed" stays readable for a moment
  const bye = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(bye.current), [table]);
  if (table) return <TvShell key={table} table={table} box={{ news: (x) => void (news.current = x), closed: () => void (bye.current = setTimeout(leave, 7000)) }} />;

  return (
    <div className="box" data-testid="box">
      <Brand />
      <div className="box-main">
        <section className="box-card">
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
      <p className="box-foot">{t('tv.box.asks')}</p>
    </div>
  );
}
