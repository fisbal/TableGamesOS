/** The link of the invitation: plain, signed (?from=Martin&who=rex) by the person who sends it, or to a table (?t=ABCDE): that one seats people. */
import { isAvatar } from '../shared/avatars';
import { PUBLIC_URL, webUrl } from '../shared/site';

/** as long as a name at the table (NAME_MAX, checked by the test) */
export const SIGN_MAX = 14;
export const sign = (name: unknown) =>
  String(name ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, SIGN_MAX);

const signed = (name: string, who?: string) => {
  const n = sign(name);
  return n ? [`from=${encodeURIComponent(n)}`, ...(isAvatar(who) ? [`who=${who}`] : [])] : [];
};
const ask = (page: string, words: string[]) => page + (words.length ? '?' + words.join('&') : '');

export const inviteLink = (name: string, who?: string) => ask(PUBLIC_URL + 'play/', signed(name, who));
/** From an open table: whoever opens it chooses a character, types a name and sits down there. */
export const tableLink = (code: string, name = '', who?: string) => ask(webUrl('play/'), ['t=' + code, ...signed(name, who)]);
/** Where the invitation sends them: the game, which sits them down at once (App.tsx reads `sit`). */
export const seatLink = (code: string) => `../?t=${code}&sit=1`;
export const tableIn = (search: string) => /^[A-Z0-9]{4,6}$/.exec((new URLSearchParams(search).get('t') ?? '').toUpperCase())?.[0] ?? '';
export function guestFrom(search: string): { name: string; who: string | undefined } {
  const q = new URLSearchParams(search), who = q.get('who');
  return { name: sign(q.get('from')), who: isAvatar(who) ? who : undefined };
}
