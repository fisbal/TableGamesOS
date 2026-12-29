/** The link of the invitation: plain, or signed (?from=Martin&who=rex) by the person who sends it. */
import { isAvatar } from '../shared/avatars';
import { PUBLIC_URL } from '../shared/site';

/** as long as a name at the table (NAME_MAX, checked by the test) */
export const SIGN_MAX = 14;
export const sign = (name: unknown) =>
  String(name ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, SIGN_MAX);

export function inviteLink(name: string, who?: string): string {
  const n = sign(name);
  if (!n) return PUBLIC_URL + 'play/';
  return `${PUBLIC_URL}play/?from=${encodeURIComponent(n)}` + (isAvatar(who) ? `&who=${who}` : '');
}
export function guestFrom(search: string): { name: string; who: string | undefined } {
  const q = new URLSearchParams(search), who = q.get('who');
  return { name: sign(q.get('from')), who: isAvatar(who) ? who : undefined };
}
