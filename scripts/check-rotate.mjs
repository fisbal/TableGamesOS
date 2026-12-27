// Live check: a phone turned on its side and back, in every game, while something sticks out of the table (as dice in
// the air do). The page must keep its real size (no zoom left over), start at its left edge and fit the width.
// Run with: node scripts/check-rotate.mjs   (same servers as check-play.mjs; GAMES=trento,loto and SIZE=[360,640] to run a part)
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/rotate';
const LANG = process.env.LANG_UI || 'fr';
const [W, H] = JSON.parse(process.env.SIZE || '[412,785]');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const phone = async () => {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  await ctx.addInitScript((l) => localStorage.setItem('tgos.lang', l), LANG);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  await p.goto(URL);
  await p.waitForSelector('[data-testid^=create-], [data-testid^=solo-]');
  return p;
};

async function check(id) {
  const p = await phone();
  p.on('pageerror', (e) => errors.push(`${id}: ${e.message}`));
  await p.fill('[data-testid=name]', 'Martin');
  await p.click(`[data-testid=${id}]`);
  if (id.startsWith('create-')) {
    await p.click('[data-testid=add-bot]');
    await p.click('[data-testid=start]');
  }
  await p.waitForSelector('.game .felt');
  await p.waitForTimeout(700);
  for (let i = 0; i < 9 && (await p.$('[data-testid=coach-next]')); i++) await p.click('[data-testid=coach-next]', { force: true, timeout: 1500 }).catch(() => {});
  const look = async (when, width) => {
    const s = await p.evaluate(() => ({ zoom: visualViewport.scale, x: visualViewport.offsetLeft, seen: Math.round(visualViewport.width), page: document.documentElement.scrollWidth }));
    if (Math.abs(s.zoom - 1) > 0.01 || s.x > 1 || s.page > width + 1 || Math.abs(s.seen - width) > 1) errors.push(`${id} ${when}: ${JSON.stringify(s)}`);
    await p.screenshot({ path: `${OUT}/${id.replace(/^\w+-/, '')}-${when}.png` });
  };
  await look('1-up', W);
  await p.evaluate((w) => {
    // on the table, and loose on the page: both have to be harmless
    for (const [home, wide] of [[document.querySelector('.felt'), 1.33], [document.body, 1.2]]) {
      const d = document.createElement('div');
      d.className = 'check-wide';
      d.style.cssText = `position:absolute;left:0;top:0;height:9px;width:${Math.round(w * wide)}px`;
      home.append(d);
    }
  }, W);
  await p.waitForTimeout(150);
  await p.setViewportSize({ width: H, height: W });
  await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelectorAll('.check-wide').forEach((d) => d.remove()));
  await p.waitForTimeout(500);
  await look('2-side', H);
  await p.setViewportSize({ width: W, height: H });
  await p.waitForTimeout(700);
  await look('3-back', W);
  await p.context().close();
}

const first = await phone();
const all = await first.evaluate(() => [...document.querySelectorAll('[data-testid^=create-], [data-testid^=solo-]')].map((b) => b.dataset.testid));
await first.context().close();
const want = process.env.GAMES?.split(',');
const jobs = all.filter((id) => !want || want.includes(id.replace(/^\w+-/, '')));
console.log('turning the phone in', jobs.join(' '));
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let id; (id = jobs.shift()); ) await check(id).catch((e) => errors.push(`${id}: ${e.message}`));
  }),
);
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('ok');
