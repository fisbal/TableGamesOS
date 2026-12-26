/** Preview page of the avatars and their brag, with the app's own code. Build: PAGE=avatars npx vite build -c demo/vite.config.ts */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource-variable/figtree/wght.css';
import '../src/client/styles.css';
import '../src/client/solo.css';
import './demo.css';
import { I18nProvider, useI18n } from '../src/client/i18n';
import { AvatarPicker } from '../src/client/ui/AvatarPicker';
import { BragShow, preloadBrag, SpeechButton, type BragItem } from '../src/client/ui/Brag';
import { LangSwitch } from '../src/client/ui/LangSwitch';
import { portrait } from '../src/client/ui/portraits';
import { avatarDef } from '../src/shared/avatars';
import { NAME_MAX } from '../src/net/host';

function Demo() {
  const { t, lang } = useI18n();
  const fr = lang === 'fr';
  const [who, setWho] = useState('stella');
  const [name, setName] = useState('Martin');
  const [item, setItem] = useState<BragItem | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => preloadBrag(), []);
  const play = (id = who) => {
    setN(n + 1);
    setItem({ key: n, avatar: id, name: name.trim() || 'Martin', from: n % 2 ? 1 : -1 });
  };
  return (
    <main className="demo demo-ava">
      <header>
        <div className="demo-tools">
          <LangSwitch />
          <SpeechButton />
        </div>
        <h1>{t('ava.title')}</h1>
        <p>{fr ? 'Touchez un androïde : il entre, parade et repart en courant.' : 'Tap an android: it walks in, shows off and runs back.'}</p>
      </header>
      <section className="demo-me" style={{ ['--c' as any]: avatarDef(who)!.color }}>
        <img src={portrait(who)} alt="" width={256} height={256} />
        <div>
          <label className="field">
            <span className="field-label">{t('home.yourName')}</span>
            <input className="input" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="btn btn-gold" onClick={() => play()} data-testid="play">
            {t('ava.try')}
          </button>
        </div>
      </section>
      <AvatarPicker value={who} onPick={(id) => (setWho(id), play(id))} />
      {item && <BragShow key={item.key} item={item} onDone={() => setItem(null)} />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <Demo />
  </I18nProvider>,
);
