import fs from 'node:fs';
import { expect, test } from 'vitest';
import { GAME_STRINGS } from '../client/games/strings';
import { GAMES } from '../games/registry';
import { NAME_MAX } from '../net/host';
import { INVITE_GAMES } from './games';
import { guestFrom, inviteLink, seatLink, SIGN_MAX, tableIn } from './link';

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
