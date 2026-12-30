// Live check: nobody is ever locked in the controller (Martin, 2026-12-29: "My remote is locking me there"). The controller is closed and opened
// again, the phone of a table disappears, a game goes on whose phone is gone: a TV that answers can always be used. LANG_UI=fr|en. Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/locked';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const id = (x) => `[data-testid=${x}]`;
const person = async (name) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: LANG + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript((n) => localStorage.setItem('tgos.name', n), name);
  return ctx;
};
const page = async (ctx, at) => {
  const p = await ctx.newPage();
  p.setDefaultTimeout(25000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL + at);
  return p;
};
const tv = await page(await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: LANG + '-CA' }), '?tvbox=1');
await tv.locator('.box-line[data-up]').waitFor();
const number = (await tv.locator(id('box-number')).innerText()).replace(/\D/g, '');
const on = tv.frameLocator('iframe');
const shows = async (code) => (await tv.locator(`iframe[src*="tvframe=${code}"]`).waitFor({ timeout: 30000 }), await on.locator('.tv-bar').waitFor());
const go = (p) => p.locator(id('remote-go-' + number) + ':not(:disabled)');
const live = (p) => p.locator(id('remote-go-' + number) + ':has(.is-play)');
const code = async (p) => (await p.locator(`${id('shelf')}, ${id('shelf-open')}`).first().waitFor().catch(async (e) => (await p.screenshot({ path: `${OUT}/lost.png` }), Promise.reject(e))), await p.waitForFunction(() => /[?&]t=/.test(location.search)), new globalThis.URL(p.url()).searchParams.get('t'));

/* the controller itself had opened the table, and its app was closed */
const mine = await person('Martin');
let r = await page(mine, 'remote/?box=' + number);
const first = await code(r);
await shows(first);
await r.close();
r = await page(mine, 'remote/');
await live(r).click();
ok((await code(r)) === first, 'the controller opens its own table again');
await r.close();

/* the middle of the joystick is OK, and Reset forgets the table, not the player */
r = await page(mine, 'remote/');
await live(r).waitFor();
await r.click(id('pad-menu'));
await r.screenshot({ path: `${OUT}/menu.png` });
await r.click(id('menu-reset'));
await r.waitForTimeout(3000);
await go(r).waitFor();
const kept = await r.evaluate(() => [localStorage.getItem('tgos.name'), Object.keys(localStorage).filter((k) => /tgos\.(last|host\.|guest\.)/.test(k)).length]);
ok(kept[0] === 'Martin' && kept[1] === 0, 'Reset forgets the table and keeps the player and the TVs');
await tv.locator(id('box')).waitFor();
ok(true, 'Reset brings the TV back to its number');

/* somebody else's phone ran the table and is gone, the TV still shows it */
const gone = async (play) => {
  const ctx = await person('Lucie');
  const p = await page(ctx, 'remote/?box=' + number);
  const c = await code(p);
  await shows(c);
  if (play) {
    await p.click(id('pad-menu'));
    await p.locator(id('shelf-back')).click();
    await p.locator(`${id('add-bot')}, ${id('need-bot')}`).first().click();
    await p.click(id('start'));
    await on.locator('.felt').waitFor();
  }
  await live(r).waitFor();
  await ctx.close();
  return c;
};
let old = await gone(false);
await live(r).click();
let now = await code(r);
await shows(now);
ok(now !== old, 'a dead choice of games: the TV gets a new table at once');
const box = await r.locator('.pad-stick').boundingBox();
await r.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await r.locator(id('room-code')).waitFor();
ok(true, 'the middle of the joystick chooses the game');
await r.click(id('lobby-leave'));
await r.locator(id('confirm-leave')).click({ timeout: 3000 }).catch(() => {});
await tv.locator(id('box')).waitFor();

old = await gone(true);
await live(r).click();
await r.locator(id('reset')).waitFor();
await r.screenshot({ path: `${OUT}/closed.png` });
await go(r).click();
now = await code(r);
await shows(now);
ok(now !== old, 'a dead game: one press and the TV has a new table');
await r.close();
await mine.close();

/* nobody does anything */
const t0 = Date.now();
await tv.locator('.box .box-foot').waitFor({ timeout: 100000 });
ok(true, `the TV shows its number again by itself (${Math.round((Date.now() - t0) / 1000)} s)`);
await tv.screenshot({ path: `${OUT}/tv-away.png` });

await browser.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('nobody is locked');
