import fs from 'node:fs';
import { expect, test } from 'vitest';
import { GAME_STRINGS } from '../client/games/strings';
import { GAMES } from '../games/registry';
import { NAME_MAX } from '../net/host';
import { INVITE_GAMES } from './games';
import { appLink, guestFrom, inviteLink, seatLink, SIGN_MAX, tableIn } from './link';

test('the invitation shows every game, under its real names, with its cover', () => {
  expect(INVITE_GAMES.map((g) => g.id).sort()).toEqual(Object.keys(GAMES).sort());
  for (const g of INVITE_GAMES) {
    expect([g.en, g.fr]).toEqual([GAME_STRINGS[g.id]!.en.name, GAME_STRINGS[g.id]!.fr.name]);
    expect(!!g.solo).toBe(!!GAMES[g.id]!.solo);
    expect(fs.existsSync(`src/invite/covers/${g.id}.webp`)).toBe(true);
  }
});

test('a signed link says who invites, and nothing strange gets through', () => {
  expect(SIGN_MAX).toBe(NAME_MAX);
  const read = (url: string) => guestFrom(new URL(url).search);
  expect(inviteLink('', 'rex')).toMatch(/\/play\/$/);
  expect(read(inviteLink('Mamie Lucie', 'regina'))).toEqual({ name: 'Mamie Lucie', who: 'regina' });
  expect(read(inviteLink('Zoé & Léo', 'nobody'))).toEqual({ name: 'Zoé & Léo', who: undefined });
  expect(guestFrom('?from=%3Cb%3Ea%0A' + 'x'.repeat(50)).name).toHaveLength(SIGN_MAX);
  expect(guestFrom('?from=%3Cb%3E').name).toBe('b');
});

test('the link of a table carries its code, and only a code', () => {
  expect(tableIn('?t=abcde&from=Martin&who=rex')).toBe('ABCDE');
  expect(tableIn('?t=<b>')).toBe('');
  expect(tableIn('')).toBe('');
  expect(seatLink('ABCDE')).toBe('../?t=ABCDE&sit=1');
});

test('the way into the Android app names our app, and comes back to the same page without it', () => {
  const here = 'https://fisbal.github.io/TableGamesOS/play/?t=ABCDE&from=Zo%C3%A9%20%26%20L%C3%A9o&who=rex';
  const link = appLink('ABCDE', here);
  expect(link).toMatch(/^intent:\/\/fisbal\.github\.io\/TableGamesOS\/play\/\?t=ABCDE#Intent;scheme=https;/);
  expect(link).toContain(';package=com.martinb.tablegamesos;');
  const back = new URL(decodeURIComponent(/S\.browser_fallback_url=([^;]+);end$/.exec(link)![1]!));
  expect([back.pathname, tableIn(back.search), back.searchParams.get('app'), guestFrom(back.search).name]).toEqual(['/TableGamesOS/play/', 'ABCDE', '1', 'Zoé & Léo']);
});
