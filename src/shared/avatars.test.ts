import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AVATARS, avatarDef, avatarWord, isAvatar, SKINS, skinOf } from './avatars';

describe('an android and its skin colour in one word', () => {
  it('reads and writes every choice', () => {
    for (const a of AVATARS)
      SKINS.forEach((_, n) => {
        const word = avatarWord(a.id, n);
        expect(isAvatar(word)).toBe(true);
        expect(avatarDef(word)).toBe(a);
        expect(skinOf(word)).toBe(n);
        expect(avatarWord(word)).toBe(word);
      });
  });
  it("sends the plain name for the android's own colour, which older versions understand", () => {
    for (const a of AVATARS) expect(avatarWord(a.id, skinOf(a.id))).toBe(a.id);
  });
  it('refuses anything else', () => {
    for (const bad of ['', 'nobody', 'stella-8', 'stella-', 'stella-1-2', '../stella', 5, null, undefined]) expect(isAvatar(bad)).toBe(false);
  });
  it('has a portrait for every choice', () => {
    const files = new Set(readdirSync('src/client/ui/avatars'));
    for (const a of AVATARS) SKINS.forEach((_, n) => expect(files.has(`${avatarWord(a.id, n)}.webp`)).toBe(true));
  });
});
