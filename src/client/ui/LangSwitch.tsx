import { useI18n } from '../i18n';

export function LangSwitch() {
  const { lang, setLang } = useI18n();
  return (
    <div className="lang" role="group" aria-label="Language / Langue">
      {(['fr', 'en'] as const).map((l) => (
        <button key={l} className={'lang-btn' + (lang === l ? ' is-on' : '')} onClick={() => setLang(l)} aria-pressed={lang === l} data-testid={`lang-${l}`}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
