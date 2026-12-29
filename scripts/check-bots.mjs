// Playing alone: the host opens a table, adds robots, and plays a full game of
// Cascade (2 robots) and Greedy (1 robot). Screenshots catch the move animations.
// Run with: node --import tsx scripts/check-bots.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';
import { bestInRoll } from '../src/games/greedy/logic.ts';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/bots';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const viewport = process.env.PHONE ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: !!process.env.PHONE, hasTouch: !!process.env.PHONE, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
await skipShow(ctx);
const p = await ctx.newPage();
p.on('pageerror', (e) => console.error('pageerror', e.message));
p.setDefaultTimeout(8000);

async function table(gameId, robots, setup) {
  await p.goto(URL);
  await p.fill('[data-testid=name]', 'Martin');
  await p.click(`[data-testid=create-${gameId}]`);
  await p.waitForSelector('[data-testid=room-code]', { timeout: 15000 });
  for (let i = 0; i < robots; i++) await p.click('[data-testid=add-bot]');
  await p.waitForFunction((n) => document.querySelectorAll('.tag-bot').length === n, robots);
  await setup?.();
  await p.screenshot({ path: `${OUT}/${gameId}-lobby.png` });
  await p.click('[data-testid=start]');
}

// ---- Cascade vs 2 robots
await table('cascade', 2, () => p.getByRole('button', { name: /10/ }).first().click());
await p.waitForSelector('.cascade');
let myTurns = 0, shot = false, idle = 0; // idle = how long the robots have been playing since my last turn
for (let i = 0; i < 4000 && !(await p.locator('[data-over]').count()); i++) {
  if (idle === 400) { await p.screenshot({ path: `${OUT}/cascade-stall.png` }); throw new Error('cascade vs robots stalled'); }
  if (!(await p.locator('.turn-banner.is-mine').count())) {
    if (!shot && myTurns > 1) {
      await p.waitForTimeout(250); // mid-flight of a robot's card
      await p.screenshot({ path: `${OUT}/cascade-robot-move.png` });
      shot = true;
    }
    idle++;
    await p.waitForTimeout(150);
    continue;
  }
  idle = 0;
  for (let g = 0; g < 40; g++) {
    const src = p.locator('.mine .card.is-playable').first();
    if (!(await src.count())) break;
    await src.click();
    const tgt = p.locator('.ladders .card.is-target').first();
    if (!(await tgt.count())) { await src.click(); break; }
    await tgt.click({ force: true });
    await p.waitForTimeout(80);
    if (await p.locator('[data-over]').count()) break;
  }
  if (await p.locator('[data-over]').count()) break;
  const hand = p.locator('[data-testid^=hand-]');
  if (await hand.count()) {
    await hand.first().click();
    await p.click(`[data-testid=discard-${myTurns % 4}]`, { force: true });
  } else await p.getByRole('button', { name: /Pass|Passer/ }).click();
  myTurns++;
  await p.waitForTimeout(200);
}
await p.waitForSelector('[data-testid=end]', { timeout: 20000 });
await p.screenshot({ path: `${OUT}/cascade-end.png` });
console.log('cascade vs robots:', await p.locator('.end-title').innerText(), '· my turns', myTurns);
await p.click('[data-testid=again]');
await p.click('button:has-text("Fermer"), button:has-text("Close")');

// ---- Greedy vs 1 robot, quick target
await table('greedy', 1, async () => {
  await p.getByRole('button', { name: /3[  ,]?000/ }).click();
});
await p.waitForSelector('.greedy');
let banks = 0, gshot = false;
for (let i = 0; i < 4000 && !(await p.locator('[data-over]').count()); i++) {
  if (!(await p.locator('[data-testid=roll]').count())) {
    if (!gshot && banks > 0) { await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/greedy-robot-turn.png` }); gshot = true; }
    await p.waitForTimeout(150);
    continue;
  }
  const dice = p.locator('[data-testid^=die-].is-clickable');
  const n = await dice.count();
  if (!n) { await p.click('[data-testid=roll]'); await p.waitForTimeout(800); continue; }
  const vals = [];
  for (let k = 0; k < n; k++) vals.push(Number(await dice.nth(k).getAttribute('data-value')));
  const best = bestInRoll(vals, 'classic');
  for (const k of best.pick) await p.click(`[data-testid=die-${k}]`, { force: true });
  const bank = p.locator('[data-testid=bank]');
  if ((n - best.pick.length <= 2 || best.score >= 500) && (await bank.isEnabled())) { await bank.click(); banks++; }
  else await p.click('[data-testid=roll]');
  await p.waitForTimeout(800);
}
await p.waitForSelector('[data-testid=end]', { timeout: 20000 });
await p.screenshot({ path: `${OUT}/greedy-end.png` });
console.log('greedy vs robot:', await p.locator('.end-title').innerText());
await browser.close();
