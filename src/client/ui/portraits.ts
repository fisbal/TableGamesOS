/** The painted people. Each has a cut-out portrait, a small one, and faces that are laid over the portrait: only the eyes and the mouth change. */
import { avatarDef } from '../../shared/avatars';

export type Face = 'blink' | 'wink' | 'kiss' | 'sad';
export const FACES: Face[] = ['blink', 'wink', 'kiss', 'sad'];
/** where a face lies on the portrait, in parts of its width */
export const PATCH = { x: 148 / 896, y: 150 / 896, w: 600 / 896 };
/** the round badge behind them: the shoulders stay inside it, the head comes out on top */
export const BADGE = { x: 0.5, y: 0.57, r: 0.42 };

const PICS = import.meta.glob<string>('./people/*.webp', { eager: true, import: 'default', query: '?url' });
const pic = (word: string, kind: string) => PICS[`./people/${avatarDef(word)?.id}${kind}.webp`] ?? '';
export const portrait = (word: string) => pic(word, '.small');
export const painting = (word: string) => pic(word, '');
/** the same person without the shoulders, for the scenes where they have a body */
export const headPic = (word: string) => pic(word, '.head');
export const facePic = (word: string, f: Face) => pic(word, '.' + f);

const kept = new Map<string, Promise<HTMLImageElement>>();
export function picture(url: string): Promise<HTMLImageElement> {
  let p = kept.get(url);
  if (!p) {
    const i = new Image();
    i.src = url;
    kept.set(url, (p = i.decode().then(() => i)));
    p.catch(() => kept.delete(url));
  }
  return p;
}
/** Fetches someone's pictures ahead of time. */
export const warmPerson = (word: string) => Promise.all([painting(word), ...FACES.map((f) => facePic(word, f))].map(picture));
