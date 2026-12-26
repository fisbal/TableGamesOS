// Live check of the lobby: alone at the table, the screen says why the game can't start and adds a robot right there; the chat and
// microphone buttons stay in the bar and cover nothing; a friend joins with the code; every option reaches the friend and the game.
// Run with: node scripts/check-lobby.mjs   (same servers as check-play.mjs; ONLY=small|phone|big|tablet|pc, LANG_UI=fr|en, GAME=trento)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/lobby';
const LANG = process.env.LANG_UI || 'fr';
const GAME = process.env.GAME || 'trento';
const SIZES = { small: [320, 568], phone: [360, 780], big: [430, 932], tablet: [820, 1180], pc: [1440, 900] };
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const id = (x) => `[data-testid=${x}]`;

async function open(size, name) {
  const [width, height] = SIZES[size];
  const mobile = size !== 'pc';
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, locale: LANG + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript((l) => localStorage.setItem('tgos.lang', l), LANG);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
  await p.goto(URL);
  await p.fill(id('name'), name);
  return p;
}
/** What the chat and microphone buttons cover, at every scroll position, and whether the page is too wide. */
const covered = (p) =>
  p.evaluate(async () => {
    const bad = [];
    const bar = document.querySelector('.topbar');
    for (let y = 0; ; y += innerHeight / 2) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => requestAnimationFrame(r));
      const chat = document.querySelector('[data-testid=chat-fab]').getBoundingClientRect();
      if (chat.top < 0 || chat.bottom > innerHeight || chat.right > innerWidth) bad.push('chat button out of sight at ' + y);
      if (y + innerHeight >= document.documentElement.scrollHeight) break;
    }
    if (document.querySelector('.chat-fab, .voice-fab')) bad.push('a button floats over the page');
    const kids = [...bar.querySelectorAll('button, .brand')].filter((e) => e.offsetWidth).map((e) => [e, e.getBoundingClientRect()]);
    for (const [e, a] of kids)
      for (const [f, b] of kids)
        if (e !== f && !e.contains(f) && !f.contains(e) && a.left < b.right - 1 && b.left < a.right - 1) bad.push(`${e.className} over ${f.className}`);
    const over = document.documentElement.scrollWidth - innerWidth;
    if (over > 1) bad.push(`page ${over}px too wide`);
    return bad;
  });
const seats = (p, n) => p.waitForFunction((k) => document.querySelectorAll('.seat:not(.seat-empty)').length === k, n);
const chips = (p) => p.evaluate(() => [...document.querySelectorAll('.opt .chip.is-on')].map((c) => c.textContent));
const level = (p) => p.evaluate(() => [...document.querySelectorAll('[data-testid=level] button')].findIndex((b) => /is-on/.test(b.className) || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true'));

async function run(size) {
  const p = await open(size, 'Martin');
  await p.click(id('create-' + GAME));
  const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await p.waitForSelector(id('need'));
  ok(!(await p.$(id('start'))), `${size}: alone, no dead start button`);
  ok(!(await covered(p)).length, `${size}: nothing covered in the lobby ${await covered(p)}`);
  await p.screenshot({ path: `${OUT}/${size}-${LANG}-alone.png` });
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForTimeout(100);
  await p.screenshot({ path: `${OUT}/${size}-${LANG}-top.png` });
  await p.click(id('need-bot'));
  await seats(p, 2);
  await p.waitForSelector(id('start'));
  await p.click(id('more-bot'));
  await seats(p, 3);
  ok(true, `${size}: robots added next to the start button`);

  const guest = await open(size === 'pc' ? 'phone' : 'pc', 'Lucie');
  await guest.fill(id('code'), code);
  await guest.click(id('join'));
  await Promise.all([seats(guest, 4), seats(p, 4)]);
  ok(true, `${size}: a friend joined with the code`);

  // Every choice of every option, seen by the friend.
  const groups = await p.locator('.opt').count();
  for (let g = 0; g < groups; g++) {
    const n = await p.locator('.opt').nth(g).locator('.chip').count();
    for (let c = n - 1; c >= 0; c--) {
      const chip = p.locator('.opt').nth(g).locator('.chip').nth(c);
      const label = await chip.textContent();
      await chip.click();
      await guest.waitForFunction(([i, l]) => document.querySelectorAll('.opt')[i].querySelector('.chip.is-on')?.textContent === l, [g, label]);
    }
  }
  const levels = p.locator(`${id('level')} button`);
  for (let c = 0; c < (await levels.count()); c++) {
    await levels.nth(c).click();
    await guest.waitForFunction((i) => [...document.querySelectorAll('[data-testid=level] button')][i].className.includes('is-on'), c);
  }
  ok(true, `${size}: ${groups} options and ${await levels.count()} robot levels, every choice works (${await chips(guest)}, level ${await level(guest)})`);
  await p.screenshot({ path: `${OUT}/${size}-${LANG}-ready.png` });

  if (GAME === 'trento') {
    // The last choices must be the ones the game is played with: 5 rounds, next player only, 50 points.
    await p.locator('.opt').nth(0).locator('.chip').nth(1).click();
    await p.locator('.opt').nth(1).locator('.chip').nth(1).click();
    await p.locator('.opt').nth(2).locator('.chip').nth(2).click();
  }
  await p.evaluate(() => scrollTo(0, 1e6));
  await p.click(id('start'));
  await Promise.all([p, guest].map((x) => x.waitForSelector('.topbar-game')));
  await p.waitForTimeout(800);
  const text = await p.evaluate(() => document.body.innerText);
  if (GAME === 'trento') ok(/50/.test(text) && /\b1\s*(\/|sur|of)\s*5\b/i.test(text), `${size}: the game uses the options (50 points, 5 rounds)`);
  ok(!(await covered(p)).length, `${size}: nothing covered at the table ${await covered(p)}`);
  await p.screenshot({ path: `${OUT}/${size}-${LANG}-table.png` });
  await p.context().close();
  await guest.context().close();
}
const sizes = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(SIZES);
const failed = (await Promise.allSettled(sizes.map(run))).filter((r) => r.status === 'rejected');
for (const f of failed) errors.push(String(f.reason));
await browser.close();
if (errors.length) console.error(errors.join('\n'));
process.exit(errors.length ? 1 : 0);
