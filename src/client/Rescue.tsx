/**
 * Without this, one error while the page draws itself leaves nothing but a black screen (Martin's Tecno, 2026-12-29, in the middle of a game).
 * The page loads itself again: at a table that brings the player back to the same game. If that does not help, it says so, with a way out
 * and the error in small letters, so that a photo of the screen tells us what happened.
 */
import { Component, type ReactNode } from 'react';
import { translate, type Lang } from './i18n';

const KEY = 'tgos.rescue';
const SPAN = 60000;

/** Is it worth loading again? At most twice a minute, or the page would go round in circles. */
export function mayReload(before: number[], now: number): boolean {
  return before.filter((at) => now - at < SPAN).length < 2;
}

function again(force = false): boolean {
  try {
    const before: number[] = JSON.parse(sessionStorage.getItem(KEY) ?? '[]'), now = Date.now();
    if (!force && !mayReload(before, now)) return false;
    sessionStorage.setItem(KEY, JSON.stringify([...before.filter((at) => now - at < SPAN), now]));
  } catch {
    if (!force) return false; // nowhere to count: ask instead
  }
  // the saved copy of the page may name files that a new version replaced
  const go = () => location.reload();
  if (/^https?:$/.test(location.protocol)) void Promise.race([fetch(location.href, { cache: 'reload' }), new Promise((ok) => setTimeout(ok, 3000))]).then(go, go);
  else go();
  return true;
}

export class Rescue extends Component<{ children: ReactNode }, { error: string | null; asks: boolean }> {
  state = { error: null as string | null, asks: false };
  static getDerivedStateFromError(e: unknown) {
    return { error: String((e as Error)?.message ?? e) || 'error' };
  }
  componentDidCatch(e: unknown) {
    console.error('the page stopped', e);
    if (!again()) this.setState({ asks: true });
  }
  render() {
    const { error, asks } = this.state;
    if (error === null) return this.props.children;
    let lang: Lang = (navigator.language || 'en').toLowerCase().startsWith('fr') ? 'fr' : 'en';
    try {
      const saved = localStorage.getItem('tgos.lang');
      if (saved === 'fr' || saved === 'en') lang = saved;
    } catch {
      /* the browser's language, then */
    }
    if (!asks) return <div className="connecting" data-testid="rescue"><div className="spinner" /></div>;
    return (
      <div className="connecting" role="alert" data-testid="rescue-ask">
        <h2 className="modal-title">{translate(lang, 'rescue.title')}</h2>
        <p>{translate(lang, 'rescue.text')}</p>
        <button className="btn btn-gold btn-big" onClick={() => again(true)} data-testid="rescue-again">{translate(lang, 'rescue.again')}</button>
        <button className="btn btn-ghost" onClick={() => location.assign(location.pathname)} data-testid="rescue-home">{translate(lang, 'rescue.home')}</button>
        <small className="muted rescue-why">{error.slice(0, 160)}</small>
      </div>
    );
  }
}
