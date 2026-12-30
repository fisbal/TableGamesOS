// Live check: a whole evening from the controller (Martin, 2026-12-29: "I want the table be playable with remote"): choose, start, end, again, another
// game, leave, and it is a console all the time. LANG_UI=fr|en. Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/remote-end';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const id = (x) => `[data-testid=${x}]`;
const mk = async (width, height, phone) => {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: LANG + '-CA', isMobile: phone, hasTouch: phone });
  await skipShow(ctx);
  await ctx.addInitScript(() => localStorage.setItem('tgos.name', 'Martin'));
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
};
const tv = await mk(1280, 720, false);
await tv.goto(URL + '?tvbox=1');
await tv.locator('.box-line[data-up]').waitFor();
const number = (await tv.locator(id('box-number')).innerText()).replace(/\D/g, '');
const r = await mk(390, 844, true);
await r.goto(URL + 'remote/?box=' + number);
await r.locator(id('shelf')).waitFor();
await r.waitForTimeout(1000);
await r.click(id('pick-chess'));
await r.locator(id('pick-chess') + '[aria-pressed=true]').click();
await r.click(id('need-bot'));
const start = async () => {
  await r.locator(id('start')).waitFor();
  await r.waitForTimeout(400);
  await r.click(id('pad-ok'));
  await r.locator('.game .felt').waitFor();
  await r.locator(id('resign')).click();
  await r.click(id('resign-yes'));
  await r.locator('.rc-over').waitFor();
};
await start();
ok(!(await r.locator(id('again')).isEnabled()), 'an OK meant for the last move starts nothing');
await r.locator(id('again') + ':enabled').waitFor();
await r.waitForTimeout(400);
ok((await r.locator(id('pad')).count()) === 1 && (await r.locator(id('end-leave')).isVisible()), 'the game is over: still a console, with a way out');
await r.screenshot({ path: `${OUT}/upright.png` });
await r.setViewportSize({ width: 780, height: 330 });
await r.waitForTimeout(800);
await r.screenshot({ path: `${OUT}/sideways.png` });
const seen = await r.evaluate(() => {
  const g = document.querySelector('.pad-glass').getBoundingClientRect(), b = document.querySelector('[data-testid=end-leave]').getBoundingClientRect();
  return b.bottom <= g.bottom + 1;
});
ok(seen, 'sideways: everything on the little screen');
await r.setViewportSize({ width: 390, height: 844 });
await r.waitForTimeout(500);
await r.click(id('pad-ok'));
await start();
ok(true, 'played again');
await r.locator(id('end-another') + ':enabled').click();
await r.locator(`${id('shelf')}, ${id('shelf-open')}`).first().waitFor();
ok(true, 'another game, same table');
if (await r.locator(id('shelf')).count()) await r.click(id('pad-menu')), await r.click(id('shelf-leave'));
else await r.click(id('lobby-leave'));
await r.locator(id('confirm-leave')).click({ timeout: 3000 }).catch(() => {});
await r.locator(id('remote-home')).waitFor();
await tv.locator('.box-line[data-up]').waitFor();
ok(true, 'left: the TV shows its number');
await browser.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('controller to the end: passed');
