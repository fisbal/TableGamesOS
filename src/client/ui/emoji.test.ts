import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SIGNS_DRAWN, pieces } from './icons';

const root = new URL('../../', import.meta.url).pathname;
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(dir + f.name + '/') : /\.tsx?$/.test(f.name) && !f.name.includes('.test.') ? [dir + f.name] : []));

it('every emoji of the app is in our own font, for TV sticks and older phones (else run scripts/emoji/build.py)', () => {
  const css = readFileSync(root + 'client/ui/emoji.css', 'utf8');
  const have = new Set([...css.matchAll(/U\+([0-9A-F]+)/g)].map((m) => parseInt(m[1]!, 16)));
  const missing = new Set<string>();
  for (const f of files(root)) for (const [sign] of readFileSync(f, 'utf8').matchAll(/[\u{1F000}-\u{1FAFF}]|\p{Emoji_Presentation}/gu)) if (!have.has(sign!.codePointAt(0)!)) missing.add(sign!);
  expect([...missing]).toEqual([]);
});

it('our drawings take the place of the emoji in a text, and nothing else changes', () => {
  expect(pieces('Votre cadeau : un blocage ! 🛡️').map((x) => (typeof x === 'string' ? x : x.sign))).toEqual(['Votre cadeau : un blocage ! ', '🛡️']);
  expect(pieces('×2')).toEqual(['×2']);
  for (const s of SIGNS_DRAWN) expect(pieces(s)).toHaveLength(1);
});
