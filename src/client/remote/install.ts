/** Can this phone keep the page as an app? Android's browsers ask with one button when they are ready; an iPhone only has its Share menu. */
import { useSyncExternalStore } from 'react';
import { inFrame, topWindow } from '../desk';
import { phone } from './native';

type Ask = Event & { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> };
/** The browser asks the page it shows, not the frame in it (`desk.ts`): both look here. */
interface Kept { ask: Ask | null; done: boolean; subs: Set<() => void> }
const kept: Kept = ((topWindow as unknown as { __install?: Kept }).__install ??= { ask: null, done: false, subs: new Set() });
const news = () => kept.subs.forEach((f) => f());
if (!inFrame) {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    kept.ask = e as Ask;
    news();
  });
  addEventListener('appinstalled', () => {
    kept.done = true;
    kept.ask = null;
    news();
  });
}

const inside = () => topWindow.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (topWindow.navigator as { standalone?: boolean }).standalone === true;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export type Way = 'none' | 'button' | 'apple' | 'menu';
const way = (): Way => (phone || kept.done || inside() ? 'none' : kept.ask ? 'button' : apple() ? 'apple' : /Android/.test(navigator.userAgent) || inFrame ? 'menu' : 'none');
export const useInstall = () => useSyncExternalStore((f) => (kept.subs.add(f), () => void kept.subs.delete(f)), way);

export async function install() {
  const a = kept.ask;
  if (!a) return;
  await a.prompt();
  // one question per page: afterwards the browser's own menu is the way
  await a.userChoice.catch(() => {});
  kept.ask = null;
  news();
}
