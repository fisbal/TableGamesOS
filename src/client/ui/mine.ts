/** The android this person plays with, remembered on this device. A first visit starts with one picked at random. */
import { AVATARS, isAvatar } from '../../shared/avatars';

const KEY = 'tgos.avatar';
let now: string | null = null;
export function myAvatar(): string {
  if (now) return now;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    /* private mode */
  }
  if (isAvatar(saved)) return (now = saved);
  return keepAvatar(AVATARS[Math.floor(Math.random() * AVATARS.length)]!.id);
}
export function keepAvatar(id: string): string {
  now = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* kept until the page closes */
  }
  return id;
}
