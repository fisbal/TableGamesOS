/** Small pictures of the avatars, drawn from the 3D figures by scripts/make-portraits.mjs. */
import { avatarWord } from '../../shared/avatars';

const PICS = import.meta.glob<string>('./avatars/*.webp', { eager: true, import: 'default', query: '?url' });
/** `word`: "stella", or "stella-5" with another skin colour. */
export const portrait = (word: string) => PICS[`./avatars/${avatarWord(word)}.webp`] ?? '';
