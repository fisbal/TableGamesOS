/** Preview page of the winners' show: every trophy, any names, with the app's own code. Build: npx vite build -c demo/vite.config.ts */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource-variable/figtree/wght.css';
import '../src/client/styles.css';
import '../src/client/podium.css';
import './demo.css';
import { I18nProvider, useI18n } from '../src/client/i18n';
import { AVATAR_COLORS } from '../src/client/ui/Avatar';
import { EndStage, preloadPodium } from '../src/client/ui/Podium';
import { placeEmoji } from '../src/client/ui/ranking';
import { NAME_MAX } from '../src/net/host';
import { LangSwitch } from '../src/client/ui/LangSwitch';

const PICS = import.meta.glob<string>('./trophies/*.webp', { eager: true, import: 'default', query: '?inline' });
const GAMES = ['surpass', 'jokero', 'finalo', 'trento', 'gribouille', 'chevaux', 'loto', 'cascade', 'greedy', 'lettra', 'chess', 'checkers', 'klondike', 'mahjong', 'spider', 'sudoku', 'blocks'];
const most = (g: string) => (GAMES.indexOf(g) > 11 ? 1 : g === 'chess' || g === 'checkers' ? 2 : 3);

function Demo() {
  const { t, lang } = useI18n();
  const fr = lang === 'fr';
  const [names, setNames] = useState(['Martin', 'Lucie', 'Papa Jean']);
  const [game, setGame] = useState<string | null>(null);
  useEffect(() => preloadPodium(), []);
  const people = names.map((n, i) => ({ id: 'p' + i, name: n.trim() || ['Martin', 'Lucie', 'Papa Jean'][i]!, place: i + 1, color: i ? AVATAR_COLORS[i === 1 ? 2 : 3]! : '#0a5cff' })).slice(0, game ? most(game) : 3);
  return (
    <main className="demo">
      <header>
        <LangSwitch />
        <h1>{t('pod.title')}</h1>
        <p>{fr ? 'Écrivez les noms, puis touchez un trophée : la cérémonie de ce jeu commence.' : 'Type the names, then tap a trophy: that game’s show begins.'}</p>
      </header>
      <div className="demo-names">
        {names.map((n, i) => (
          <label key={i}>
            <span>{t(`pod.place${i + 1}`)}</span>
            <input id={'n' + i} className="input" maxLength={NAME_MAX} value={n} onChange={(e) => setNames(names.map((x, k) => (k === i ? e.target.value : x)))} />
          </label>
        ))}
      </div>
      <div className="demo-grid">
        {GAMES.map((g) => (
          <button key={g} onClick={() => setGame(g)} data-testid={'show-' + g}>
            <img src={PICS[`./trophies/${g}.webp`]} alt="" width={260} height={340} />
            <b>{t(`${g}.name`)}</b>
            <span>{t(`trophy.${g}`)}</span>
          </button>
        ))}
      </div>
      {game && (
        <EndStage key={game} live data={{ gameId: game, you: '', entries: people }}>
          <div className="modal end" data-testid="end">
            <h2 className="end-title">{t('end.wins', { name: people[0]!.name })}</h2>
            <p className="pod-trophy">{t(`trophy.${game}`)}</p>
            {people.length > 1 && (
              <ol className="end-standings">
                {people.map((p) => (
                  <li key={p.id}>
                    <span className="end-place">{placeEmoji(p.place)}</span>
                    <span className="end-name">{p.name}</span>
                  </li>
                ))}
              </ol>
            )}
            <div className="end-row">
              <button className="btn btn-gold" onClick={() => setGame(null)} data-testid="others">
                {fr ? 'Voir un autre trophée' : 'See another trophy'}
              </button>
            </div>
          </div>
        </EndStage>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <Demo />
  </I18nProvider>,
);
