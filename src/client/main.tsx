import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource-variable/figtree';
import './styles.css';
import './solo.css';
import './level.css';
import './voice.css';
import { asPhone } from './desk';
import { forOldEngines } from './old';
import { markLight } from './light';
import { ownEmoji } from './ui/emoji';
import { I18nProvider } from './i18n';
import { App } from './App';
import { Rescue } from './Rescue';

// ?tv=CODE: this screen is the TV (src/client/tv). The table itself is drawn in a frame of that page, ?tvframe=CODE.
// ?tvbox: our TV app (tvapp/) and /tv on the website: the screen shows its own number and waits for a phone to send it a table.
const ask = new URLSearchParams(location.search);
const table = (key: string) => {
  const v = ask.get(key) ?? '';
  return v === 'app' ? v : v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
};
const TvShell = lazy(() => import('./tv/Shell').then((m) => ({ default: m.TvShell })));
const TvBox = lazy(() => import('./tv/Box').then((m) => ({ default: m.TvBox })));
const TvScreen = lazy(() => import('./tv/Screen').then((m) => ({ default: m.TvScreen })));

const onTv = ask.has('tv') || ask.has('tvframe') || ask.has('tvbox');
ownEmoji(onTv);
markLight(onTv);

const ready = forOldEngines();
const draw = () => createRoot(document.getElementById('root')!).render(
  <Rescue>
  <I18nProvider>
    <Suspense fallback={null}>{table('tvframe') ? <TvScreen table={table('tvframe')} /> : table('tv') ? <TvShell table={table('tv')} /> : ask.has('tvbox') ? <TvBox /> : <App />}</Suspense>
  </I18nProvider>
  </Rescue>,
);
if (!asPhone()) ready ? void ready.then(draw) : draw();
