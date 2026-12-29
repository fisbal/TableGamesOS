import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { en } from './en';
import { fr } from './fr';
import { podiumStrings } from './podium';
import { avatarStrings } from './avatars';
import { voiceStrings } from './voice';
import { soundStrings } from './sound';
import { tvStrings } from './tv';
import { padStrings } from './pad';
import { shelfStrings } from './shelf';
import { remoteStrings } from './remote';
import { GAME_STRINGS } from '../games/strings';

export type Lang = 'en' | 'fr';
type Dict = Record<string, string>;

const BASE: Record<Lang, Dict> = { en: { ...en, ...podiumStrings.en, ...avatarStrings.en, ...voiceStrings.en, ...soundStrings.en, ...tvStrings.en, ...shelfStrings.en, ...padStrings.en, ...remoteStrings.en }, fr: { ...fr, ...podiumStrings.fr, ...avatarStrings.fr, ...voiceStrings.fr, ...soundStrings.fr, ...tvStrings.fr, ...shelfStrings.fr, ...padStrings.fr, ...remoteStrings.fr } };

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('tgos.lang');
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    /* ignore */
  }
  return (navigator.language || 'en').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  let s = BASE[lang][key];
  if (s === undefined) {
    const dot = key.indexOf('.');
    const ns = dot > 0 ? key.slice(0, dot) : '';
    s = GAME_STRINGS[ns]?.[lang]?.[key.slice(dot + 1)] ?? BASE.en[key] ?? GAME_STRINGS[ns]?.en?.[key.slice(dot + 1)] ?? key;
  }
  if (params) s = s.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ''));
  return s;
}

interface I18n {
  lang: Lang;
  setLang(l: Lang): void;
  t(key: string, params?: Record<string, string | number>): string;
}

const Ctx = createContext<I18n>(null!);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem('tgos.lang', l);
    } catch {
      /* ignore */
    }
  }, []);
  useLayoutEffect(() => void (document.documentElement.lang = lang), [lang]);
  const t = useCallback((k: string, p?: Record<string, string | number>) => translate(lang, k, p), [lang]);
  const v = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
