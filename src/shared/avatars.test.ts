import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AVATARS, avatarDef, isAvatar } from './avatars';

describe('the twenty people', () => {
  it('reads every name, and the choices saved by older versions', () => {
    expect(new Set(AVATARS.map((a) => a.id)).size).toBe(20);
    expect(AVATARS.filter((a) => a.she).length).toBe(10);
    for (const a of AVATARS) for (const word of [a.id, a.id + '-5']) expect(avatarDef(word)).toBe(a);
  });
  it('refuses anything else', () => {
    for (const bad of ['', 'nobody', 'stella-8', 'stella-', 'stella-1-2', '../stella', 5, null, undefined]) expect(isAvatar(bad)).toBe(false);
  });
  it('has every picture of every person', () => {
    const files = new Set(readdirSync('src/client/ui/people'));
    for (const a of AVATARS) for (const k of ['', '.small', '.blink', '.wink', '.kiss', '.sad']) expect(files.has(`${a.id}${k}.webp`), a.id + k).toBe(true);
  });
});
