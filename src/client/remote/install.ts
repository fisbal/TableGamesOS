/** Can this phone keep the page as an app? Android's browsers ask with one button when they are ready; an iPhone only has its Share menu. */
import { useSyncExternalStore } from 'react';

type Ask = Event & { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> };
let ask: Ask | null = null;
let done = false;
const subs = new Set<() => void>();
const news = () => subs.forEach((f) => f());
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ask = e as Ask;
  news();
});
addEventListener('appinstalled', () => {
  done = true;
  ask = null;
  news();
});

const inside = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export type Way = 'none' | 'button' | 'apple' | 'menu';
const way = (): Way => (done || inside() ? 'none' : ask ? 'button' : apple() ? 'apple' : /Android/.test(navigator.userAgent) ? 'menu' : 'none');
export const useInstall = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), way);

export async function install() {
  const a = ask;
  if (!a) return;
  await a.prompt();
  // one question per page: afterwards the browser's own menu is the way
  await a.userChoice.catch(() => {});
  ask = null;
  news();
}
