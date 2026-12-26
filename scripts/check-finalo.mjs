// Live check: Finalo. A phone joins a PC table (two people + a robot), then robots at a tablet (10 players).
// Plays real turns through the UI: glowing cards, the colour choice, drawing, doubting and the "Finalo!" button.
// Run with: node scripts/check-finalo.mjs   (same servers as check-play.mjs; ONLY=pc|tablet|small)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/finalo';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const STEP_MS = 8000;

async function open(viewport, mobile, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(STEP_MS);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', name);
  p.label = name;
  p.shots = new Set();
  return p;
}
async function host(p, robots, ...choices) {
  await p.click('[data-testid=create-finalo]');
  const code = (await p.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).replace(/[^A-Z0-9]/g, '');
  for (let i = 0; i < robots; i++) await p.click('[data-testid=add-bot]');
  for (const c of choices) await p.getByRole('button', { name: c }).click();
  return code;
}
const shot = async (p, name) => {
  if (p.shots.has(name)) return;
  p.shots.add(name);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${OUT}/${p.label}-${name}.png` });
  // nothing may stick out sideways
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 1) errors.push(`${p.label} ${name}: page is ${over}px too wide`);
};
const has = (p, id) => p.locator(`[data-testid=${id}]`).count();

/** One step for this player if there is something to do. */
async function step(p) {
  if (await p.locator('[data-over]').count()) return 'end';
  if (await has(p, 'coach')) {
    await shot(p, 'coach');
    await p.click('[data-testid=coach-next]');
    return 'ui';
  }
  if (await has(p, 'summary')) {
    await shot(p, 'summary');
    await p.click('[data-testid=summary-ok]');
    return 'ui';
  }
  if (await has(p, 'fcatch')) {
    // it pulses, so it never counts as standing still
    await p.click('[data-testid=fcatch]', { timeout: 800, force: true });
    return 'catch';
  }
  if (!(await p.locator('.fo-status.is-mine').count())) return 'wait';
  const seen = await state(p);
  let kind;
  if (await has(p, 'ftake')) {
    await shot(p, 'answer');
    kind = (await has(p, 'fdoubt')) && p.doubts++ % 2 === 0 ? 'doubt' : 'take';
    await p.click(`[data-testid=f${kind}]`);
  } else if (await p.locator('.fo-hand .is-can').count()) {
    if ((await has(p, 'fcall')) && p.calls++ % 3 < 2) {
      await p.click('[data-testid=fcall]');
      await shot(p, 'call');
      count.call = (count.call ?? 0) + 1;
    }
    await shot(p, 'play');
    kind = 'play';
    // the first card that shows its corner: the next card may cover the rest
    await p.locator('.fo-hand .is-can').first().click({ position: { x: 12, y: 24 } });
    if (await has(p, 'fask')) {
      await shot(p, (await has(p, 'pick-0')) ? 'colour' : 'swap');
      await p.locator('[data-testid^=pick-], [data-testid=swap-with]').first().click();
    }
  } else {
    await shot(p, 'draw');
    kind = 'draw';
    await p.click('[data-testid=fdraw]');
  }
  await p.waitForFunction((t) => document.querySelector('[data-over]') || window.__fo() !== t, seen, { timeout: 10000 });
  return kind;
}
const state = (p) =>
  p.evaluate(() => {
    window.__fo ??= () =>
      ['.fo-seats', '.fo-status', '.fo-me-head', '.fo-actions'].map((s) => document.querySelector(s)?.innerText).join('|') + document.querySelector('.fo-pile')?.dataset.top;
    return window.__fo();
  });
const count = {};
async function play(pages, label, { until = 'end', seconds = 300 } = {}) {
  const t0 = Date.now();
  let at = Date.now();
  let text = '';
  for (const k of Object.keys(count)) delete count[k];
  for (const p of pages) (p.doubts = 0), (p.calls = 0);
  while (Date.now() - t0 < seconds * 1000) {
    for (const p of pages) {
      const k = await step(p).catch((e) => {
        if (/Timeout/.test(e.message)) return 'retry'; // the table moved under the tap
        throw e;
      });
      if (k !== 'wait') count[k] = (count[k] ?? 0) + 1;
    }
    if (count.end || (until === 'summary' && pages[0].shots.has('summary'))) break;
    if (typeof until === 'number' && (count.play ?? 0) >= until) break;
    const now = await state(pages[0]);
    if (now !== text) (text = now), (at = Date.now());
    if (Date.now() - at > 30000) {
      for (const p of pages) await p.screenshot({ path: `${OUT}/${p.label}-stuck.png` });
      console.error(await Promise.all(pages.map(state)));
    }
    if (Date.now() - at > 30000) throw new Error(`finalo ${label}: nothing moved for 30 seconds`);
    await pages[0].waitForTimeout(120);
  }
  console.log(`finalo ${label}:`, JSON.stringify(count));
  const done = until === 'end' ? count.end : until !== 'summary' || count.end || pages[0].shots.has('summary');
  if (!done) throw new Error(`finalo ${label}: the game did not finish`);
}

const only = process.env.ONLY;
if (!only || only === 'pc') {
  const pc = await open({ width: 1440, height: 900 }, false, 'pc');
  const phone = await open({ width: 390, height: 844 }, true, 'phone');
  const code = await host(pc, 1, /^(Une manche|One round)$/);
  await phone.fill('[data-testid=code]', code);
  await phone.click('[data-testid=join]');
  await phone.waitForSelector('[data-testid=room-code]', { timeout: 30000 });
  await shot(pc, 'lobby');
  await pc.click('[data-testid=start]');
  await Promise.all([pc, phone].map((p) => p.waitForSelector('.fo', { timeout: 15000 })));
  await play([pc, phone], 'pc + phone + robot', { seconds: 420 });
  await phone.waitForSelector('[data-testid=end]', { timeout: 10000 });
  await shot(phone, 'end');
}
if (!only || only === 'tablet') {
  // ten players, every house rule on, until the result of the first round. At the normal pace one round in ten
  // takes over 280 seconds and the longest ones 15 minutes, so the robots think faster here.
  const tab = await open({ width: 820, height: 1180 }, true, 'tablet');
  await tab.evaluate(() => localStorage.setItem('tgos.botms', '400'));
  await host(tab, 9, /additionne|adds up/, /7 (échange|swaps)/, /jusqu|until/);
  await tab.click('[data-testid=start]');
  await tab.waitForSelector('.fo', { timeout: 15000 });
  await play([tab], 'tablet, 10 players', { until: 'summary', seconds: 520 });
  await shot(tab, 'later');
}
if (only === 'small') {
  const s = await open({ width: 360, height: 640 }, true, 'small');
  await host(s, Number(process.env.BOTS || 9));
  await s.click('[data-testid=start]');
  await s.waitForSelector('.fo', { timeout: 15000 });
  await play([s], 'small phone', { until: 4 });
  await shot(s, 'later');
}
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
