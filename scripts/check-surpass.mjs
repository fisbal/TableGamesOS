// Live check: Surpass against robots on PC (6 players, Royal Court), phone (4, Classic) and tablet (10, Family).
// Plays real turns through the UI: the Hint button picks a play, then Play (or Pass).
// Run with: node scripts/check-surpass.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/surpass';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));

async function open(viewport, mobile, robots, modeRe, label) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', 'Martin');
  await p.click('[data-testid=create-surpass]');
  await p.waitForSelector('[data-testid=room-code]', { timeout: 15000 });
  for (let i = 0; i < robots; i++) await p.click('[data-testid=add-bot]');
  await p.getByRole('button', { name: modeRe }).click();
  await p.getByRole('button', { name: /^(3 manches|3 rounds)$/ }).click();
  await p.screenshot({ path: `${OUT}/${label}-lobby.png` });
  await p.click('[data-testid=start]');
  await p.waitForSelector('.sp', { timeout: 15000 });
  return p;
}

/** Plays until `turns` of my plays are done or the game ends; answers every overlay on the way. */
async function play(p, turns, label) {
  let done = 0;
  const shots = new Set();
  const shot = async (name) => {
    if (shots.has(name)) return;
    shots.add(name);
    await p.waitForTimeout(350);
    await p.screenshot({ path: `${OUT}/${label}-${name}.png` });
  };
  for (let guard = 0; guard < 400 && done < turns; guard++) {
    // Once my cards are gone the robots can play on for well over a minute, so a long wait is fine;
    // a table where nothing changes for 30 seconds is stuck.
    await p.evaluate(() => (window.__seen = { text: '', at: Date.now() }));
    const now = await p.waitForFunction(
      () => {
        if (document.querySelector('[data-over]') || ['coach', 'promise', 'court', 'summary', 'splay'].some((id) => document.querySelector(`[data-testid=${id}]`))) return 'mine';
        const text = document.querySelector('.sp')?.innerText ?? '';
        if (text !== window.__seen.text) window.__seen = { text, at: Date.now() };
        return Date.now() - window.__seen.at > 30000 && 'stuck';
      },
      null,
      { timeout: 240000 },
    );
    if ((await now.jsonValue()) === 'stuck') {
      await p.screenshot({ path: `${OUT}/${label}-stuck.png` });
      throw new Error(`surpass ${label}: nothing moved for 30 seconds after ${done} turns`);
    }
    if (await p.locator('[data-over]').count()) break;
    if (await p.locator('[data-testid=coach]').count()) {
      await shot('coach');
      await p.click('[data-testid=coach-next]');
      continue;
    }
    if (await p.locator('[data-testid=promise]').count()) {
      await shot('promise');
      await p.click('[data-testid=vow-rise]');
      continue;
    }
    if (await p.locator('[data-testid=court]').count()) {
      await shot('court');
      await p.locator('[data-testid=court] button.scard').first().click();
      continue;
    }
    if (await p.locator('[data-testid=summary]').count()) {
      await shot('summary');
      await p.click('[data-testid=summary-ok]');
      continue;
    }
    const seq = await p.evaluate(() => document.querySelectorAll('[data-testid^=card-]').length);
    await p.click('[data-testid=shint]');
    await p.waitForTimeout(150);
    if (done === 1) await shot('selected');
    if (await p.locator('[data-testid=splay]:not([disabled])').count()) await p.click('[data-testid=splay]');
    else await p.click('[data-testid=spass]');
    await p.waitForFunction((n) => !document.querySelector('[data-testid=splay]') || document.querySelectorAll('[data-testid^=card-]').length !== n, seq, { timeout: 10000 }).catch(() => {});
    done++;
    if (done === 2) await shot('play');
  }
  return done;
}

const runs = [
  [{ width: 1440, height: 900 }, false, 5, /^(Cour royale|Royal Court)/, 'pc', Number(process.env.PC_TURNS || 40)],
  [{ width: 390, height: 844 }, true, 3, /^(Classique|Classic)/, 'phone', Number(process.env.PHONE_TURNS || 10)],
  [{ width: 820, height: 1180 }, true, 9, /^(Famille|Family)/, 'tablet', 6],
];
for (const [vp, mobile, robots, mode, label, turns] of runs.filter((r) => !process.env.ONLY || r[4] === process.env.ONLY)) {
  const p = await open(vp, mobile, robots, mode, label);
  const k = await play(p, turns, label);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/${label}-later.png` });
  console.log(`surpass ${label}: my turns ${k} · ${(await p.locator('[data-testid=sstatus]').innerText().catch(() => '')).trim()}`);
}
await browser.close();
