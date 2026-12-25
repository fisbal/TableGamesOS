// Live check of Greedy: PC host + phone guest play a full game (Modern Farkle, 3,000).
// Run with: node --import tsx scripts/check-greedy.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';
import { bestInRoll } from '../src/games/greedy/logic.ts';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/greedy';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const mk = async (label, viewport, mobile) => {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.error(`[${label}]`, e.message));
  p.label = label;
  p.setDefaultTimeout(8000);
  return p;
};
const pc = await mk('pc', { width: 1440, height: 900 }, false);
const phone = await mk('phone', { width: 390, height: 844 }, true);
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}-${p.label}.png` });

await pc.goto(URL);
await pc.fill('[data-testid=name]', 'Martin');
await pc.click('[data-testid=create-greedy]');
const code = (await pc.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).replace(/\s/g, '');
await phone.goto(`${URL}?t=${code}`);
await phone.fill('[data-testid=name]', 'Lucie');
await phone.click('[data-testid=join]');
await pc.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 2, null, { timeout: 20000 });
await pc.getByRole('button', { name: /Farkle/ }).click();
await pc.getByRole('button', { name: /3[  ,]?000/ }).click();
await pc.waitForTimeout(300);
await shot(pc, '01-lobby');
await shot(phone, '01-lobby');
await pc.click('[data-testid=start]');
for (const p of [pc, phone]) await p.waitForSelector('.greedy', { timeout: 15000 });

const pages = [pc, phone];
let turns = 0, shots = 0, idle = 0;
while (turns < 400) {
  if (await pc.locator('[data-over]').count()) break;
  let mover = null;
  for (const p of pages) if (await p.locator('[data-testid=roll]').count()) mover = p;
  if (!mover) { if (++idle > 150) throw new Error('nobody can move'); await pc.waitForTimeout(100); continue; }
  idle = 0;
  // one decision per loop
  const roll = mover.locator('[data-testid^=die-].is-clickable');
  const n = await roll.count();
  if (n === 0) {
    await mover.click('[data-testid=roll]');
    await mover.waitForTimeout(750);
    continue;
  }
  const values = [];
  for (let i = 0; i < n; i++) values.push(Number(await roll.nth(i).getAttribute('data-value')));
  const best = bestInRoll(values, 'modern');
  for (const i of best.pick) await mover.click(`[data-testid=die-${i}]`, { force: true });
  if (shots < 1 && turns > 2) { shots++; for (const p of pages) await shot(p, '02-game'); }
  const turnScore = Number((await mover.locator('.turn-score-val').innerText()).replace(/\D/g, ''));
  const left = n - best.pick.length;
  const bankNow = turnScore + best.score >= 300 || left <= 2;
  await mover.click(bankNow && (await mover.locator('[data-testid=bank]').isEnabled()) ? '[data-testid=bank]' : '[data-testid=roll]');
  if (bankNow) turns++;
  await mover.waitForTimeout(750);
}
for (const p of pages) await p.waitForSelector('[data-testid=end]', { timeout: 15000 });
await pc.waitForTimeout(500);
for (const p of pages) await shot(p, '03-end');
console.log('turns banked', turns, '·', await pc.locator('.end-title').innerText());
await browser.close();
