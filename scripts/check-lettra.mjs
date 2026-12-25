// Live check: Lettra against a robot on PC, phone and tablet. The test computes a real move
// with the same word list (read from public/dict) and taps the rack tiles and squares.
// Run with: node --import tsx scripts/check-lettra.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';
import { setLoader, loadDictionary, dictionary } from '../src/games/lettra/dict.ts';
import { findMoves } from '../src/games/lettra/logic.ts';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/lettra';
const LANG = process.env.LANG_UI || 'fr';
const WORDS = process.env.WORDS || LANG; // word list chosen in the lobby
fs.mkdirSync(OUT, { recursive: true });
setLoader(async (l) => fs.readFileSync(new globalThis.URL(`../public/dict/${l}.txt`, import.meta.url), 'utf8'));
await loadDictionary(WORDS);
const trie = dictionary(WORDS);
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));

async function open(viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', 'Martin');
  await p.click('[data-testid=create-lettra]');
  await p.waitForSelector('[data-testid=room-code]', { timeout: 15000 });
  await p.click('[data-testid=add-bot]');
  await p.getByRole('button', { name: WORDS === 'fr' ? /^(Français|French)$/ : /^(Anglais|English)$/ }).click();
  await p.screenshot({ path: `${OUT}/lobby-${viewport.width}.png` });
  await p.click('[data-testid=start]');
  await p.waitForFunction(() => !!document.querySelector('[data-testid=lboard]')?.view, null, { timeout: 30000 });
  await p.waitForTimeout(500);
  return p;
}

/** Plays `turns` of my moves: picks a good move and taps tile then square for each letter. */
async function play(p, turns, label) {
  let done = 0;
  for (; done < turns; done++) {
    await p.waitForFunction(() => {
      const v = document.querySelector('[data-testid=lboard]')?.view;
      return document.querySelector('[data-over]') || (v && document.querySelector('.lettra-bar.is-mine'));
    }, null, { timeout: 60000 });
    if (await p.locator('[data-over]').count()) break;
    const v = await p.evaluate(() => document.querySelector('[data-testid=lboard]').view);
    const moves = findMoves(v.lang, v.board, v.rack, trie).sort((a, b) => b.score - a.score);
    const before = v.history.length;
    if (!moves.length) {
      await p.click('[data-testid=lpass]');
      await p.click('[data-testid=lpass-yes]');
    } else {
      // a mid-scoring move, preferring several tiles, so the board fills like a real game
      const m = moves[Math.min(moves.length - 1, 2)];
      const usedIdx = new Set();
      for (const t of m.tiles) {
        const want = t.blank ? '?' : t.l;
        const i = v.rack.findIndex((x, k) => x === want && !usedIdx.has(k));
        usedIdx.add(i);
        await p.click(`[data-testid=rack-${i}]`);
        await p.click(`[data-sq="${t.sq}"]`);
        if (t.blank) await p.click(`[data-testid=blank-${t.l}]`);
      }
      if (label && done === 0) await p.screenshot({ path: `${OUT}/${label}-pending.png` });
      await p.click('[data-testid=lplay]');
    }
    await p.waitForFunction((b) => document.querySelector('[data-testid=lboard]').view.history.length > b, before, { timeout: 10000 });
  }
  return done;
}

const pc = await open({ width: 1440, height: 900 }, false);
await pc.screenshot({ path: `${OUT}/pc-start.png` });
const n1 = await play(pc, 6, 'pc');
await pc.waitForTimeout(800);
await pc.screenshot({ path: `${OUT}/pc-play.png` });
console.log('lettra pc: my moves', n1, '·', await pc.locator('[data-testid=lscores]').innerText());

for (const [w, h, label] of [[390, 844, 'phone'], [820, 1180, 'tablet']]) {
  const p = await open({ width: w, height: h }, true);
  await p.screenshot({ path: `${OUT}/${label}-start.png` });
  const k = await play(p, 4, label);
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${OUT}/${label}-play.png` });
  if (label === 'phone') {
    await p.getByRole('button', { name: /Zoom/ }).click().catch(() => {});
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/${label}-zoom.png` });
  }
  console.log(`lettra ${label}: my moves`, k);
}
await browser.close();
