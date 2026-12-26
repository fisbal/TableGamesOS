/** Playable preview of Loto against robots, with the app's own code; nothing leaves the page. Build: PAGE=loto npx vite build -c demo/vite.config.ts */
import { useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource-variable/figtree/wght.css';
import '../src/client/styles.css';
import '../src/client/solo.css';
import '../src/client/level.css';
import './demo.css';
import type { HostMsg, RoomSnapshot } from '../src/shared/types';
import type { RoomLink } from '../src/net/peer';
import { RoomHost } from '../src/net/host';
import { loto } from '../src/games/loto/logic';
import { I18nProvider, useI18n } from '../src/client/i18n';
import { GameScreen } from '../src/client/screens/GameScreen';
import { FacesProvider } from '../src/client/ui/Avatar';
import { BragShow } from '../src/client/ui/Brag';
import { LangSwitch } from '../src/client/ui/LangSwitch';
import { LotoCover } from '../src/client/games/loto/Board';

function Demo() {
  const { t, lang } = useI18n();
  const fr = lang === 'fr';
  const [robots, setRobots] = useState(3);
  const [options, setOptions] = useState<Record<string, string | number>>(() => Object.fromEntries(loto.options.map((o) => [o.key, o.default])));
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [brag, setBrag] = useState<{ from: string; id: number } | null>(null);
  const [run, setRun] = useState(0);
  const host = useRef<RoomHost | null>(null);

  const start = () => {
    let h: RoomHost;
    const deliver = (to: string, m: HostMsg) =>
      queueMicrotask(() => {
        if (host.current !== h || to !== h.hostId) return;
        if (m.t === 'snapshot') setSnap(m.snap);
        if (m.t === 'brag') setBrag({ from: m.from, id: m.id });
      });
    h = new RoomHost({ code: 'DEMO', gameId: 'loto', hostName: 'Martin', avatar: 'rex' }, deliver);
    host.current = h;
    for (let i = 0; i < robots; i++) h.handle(h.hostId, { t: 'addBot' });
    h.handle(h.hostId, { t: 'options', options });
    h.handle(h.hostId, { t: 'start' });
    setRun(run + 1);
  };
  const stop = () => {
    if (host.current) host.current.schedule = () => {};
    host.current = null;
    setSnap(null);
    setBrag(null);
  };
  const link = useMemo<RoomLink>(
    () => ({
      code: 'DEMO',
      isHost: true,
      send: (m) => (m.t === 'rematch' ? (stop(), start()) : host.current?.handle(host.current.hostId, m)),
      close: stop,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, robots, options],
  );

  if (snap && snap.status !== 'lobby') {
    const who = brag && snap.players.find((p) => p.id === brag.from);
    return (
      <FacesProvider players={snap.players}>
        <GameScreen key={run} snap={snap} link={link} onLeave={stop} />
        {brag && who?.avatar && <BragShow key={brag.id} item={{ key: brag.id, avatar: who.avatar, name: who.name.replace(/^🤖\s*/, ''), from: 1 }} onDone={() => setBrag(null)} canHide />}
      </FacesProvider>
    );
  }
  return (
    <main className="demo">
      <header>
        <LangSwitch />
        <h1>Loto</h1>
        <p>{t('loto.pitch')}</p>
      </header>
      <div className="game-cover" style={{ borderRadius: 20, maxWidth: 420, margin: '18px auto' }}>
        <LotoCover />
      </div>
      <section className="panel">
        <div className="opt">
          <span className="field-label">{fr ? 'Robots autour de la table' : 'Robots at the table'}</span>
          <div className="chips">
            {[1, 3, 5, 9].map((n) => (
              <button key={n} className={'chip' + (n === robots ? ' is-on' : '')} onClick={() => setRobots(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        {loto.options.slice(1).map((o) => (
          <div key={o.key} className="opt">
            <span className="field-label">{t('loto.' + o.label)}</span>
            <div className="chips">
              {o.choices.map((c) => (
                <button key={c.value} className={'chip' + (options[o.key] === c.value ? ' is-on' : '')} onClick={() => setOptions({ ...options, [o.key]: c.value })}>
                  {t('loto.' + c.label)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>
      <p style={{ textAlign: 'center' }}>
        <button className="btn btn-gold btn-big" onClick={start} data-testid="play">
          ▶ {fr ? 'Jouer' : 'Play'}
        </button>
      </p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <Demo />
  </I18nProvider>,
);
