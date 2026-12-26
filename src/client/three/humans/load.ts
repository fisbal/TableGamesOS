/** The human face of a chosen android. Fetched apart from the figures: without it, the android shows its robot face. */
import type { Human } from './human';

const code = () => import('./human');
export const warmHumans = () => code().then((m) => m.Human.warm());
export const humanFor = (word: string | undefined): Promise<Human | undefined> =>
  word
    ? code().then((m) => m.Human.of(word)).catch((e) => (console.warn('human face unavailable', e), undefined))
    : Promise.resolve(undefined);
