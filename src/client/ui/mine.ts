/** The painted person this player chose, remembered on this device. A first visit starts with one picked at random. */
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
/** The options this person last chose for a game: their next table starts with them. */
export function myOptions(gameId: string): Record<string, string | number> {
  try {
    const o = JSON.parse(localStorage.getItem('tgos.options.' + gameId) ?? '{}');
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}
export function keepOptions(gameId: string, chosen: Record<string, string | number>) {
  try {
    localStorage.setItem('tgos.options.' + gameId, JSON.stringify({ ...myOptions(gameId), ...chosen }));
  } catch {
    /* kept until the table closes */
  }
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
