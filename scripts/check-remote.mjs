// Live check: the controller as an app of its own (/remote/). It has its own name and icon, lists the TVs and what is on, opens a table for a
// free TV, joins the one that is on, and is a console from the first moment. LANG_UI=fr|en · PHONE=390x844 · SCALE=1 · ENGINE=webkit (the phones are iPhones; on a Mac). Same servers as check-play.mjs.
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/remote';
const LANG = process.env.LANG_UI || 'fr';
const [PW, PH] = (process.env.PHONE || '390x844').split('x').map(Number);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const iphone = process.env.ENGINE === 'webkit';
const phones = iphone ? await webkit.launch() : browser;
const errors = [];
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const id = (x) => `[data-testid=${x}]`;
const mk = async (who, o = {}) => {
  const ctx = await (who === 'tv' ? browser : phones).newContext({ viewport: { width: PW, height: PH }, isMobile: true, hasTouch: true, locale: LANG + '-CA', deviceScaleFactor: Number(process.env.SCALE || 1), ...o });
  await skipShow(ctx);
  await ctx.addInitScript(() => ['trento.coach', 'trento.coach.gifts', 'trento.coach.gold'].forEach((k) => localStorage.setItem('tgos.' + k, '1')));
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  p.on('response', (r) => r.status() === 404 && errors.push(`${who}: not found ${r.url()}`));
  return p;
};
const shot = (p, name) => p.screenshot({ path: `${OUT}/${name}.png` });
const fits = async (p, what) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), what + ' fits the width');

const tv = await mk('tv', { viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false });
await tv.addInitScript(() => (window.TableTV = { name: () => 'Salon' }));
await tv.goto(URL + '?tvbox=1');
await tv.locator('.box-line[data-up]').waitFor();
const number = (await tv.locator(id('box-number')).innerText()).replace(/\D/g, '');
const on = tv.frameLocator('iframe');

const p = await mk('controller', iphone ? {} : { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36' });
await p.goto(URL + 'remote/');
await p.locator(id('remote-home')).waitFor();
// an app of its own
const cdp = iphone ? null : await p.context().newCDPSession(p);
if (cdp) {
  const m = await cdp.send('Page.getAppManifest');
  const man = JSON.parse(m.data || '{}');
  ok(/remote\/manifest/.test(m.url) && man.name === 'Table Games Remote' && !m.errors.length, 'its own manifest');
  for (const i of man.icons) ok((await p.request.get(new globalThis.URL(i.src, m.url).href)).ok(), 'icon ' + i.src);
}
const head = await p.evaluate(() => [document.title, document.querySelector('link[rel=apple-touch-icon]').href, document.querySelector('meta[name=apple-mobile-web-app-title]').content]);
ok(head[0] === 'Table Games Remote' && /remote\/apple-touch-icon/.test(head[1]) && head[2] === 'Table Remote', 'its own name and icon on an iPhone');
if (cdp) {
  const { installabilityErrors: no } = await cdp.send('Page.getInstallabilityErrors');
  ok(!no.filter((e) => e.errorId !== 'in-incognito').length, 'Android can install it ' + JSON.stringify(no));
}

await fits(p, 'first time');
await shot(p, '1-first');
if (await p.locator(id('remote-how')).isVisible()) {
  await p.click(id('remote-how'));
  await p.locator(id('remote-keep')).waitFor();
  await shot(p, '1-how');
  await p.click(id('remote-icon-ok'));
}
await p.locator(id('console') + ' ' + '.pad-stick').waitFor();
ok(true, 'a console from its first screen');
await p.click(id('face-next'));
await p.fill(id('name'), 'Martin');
await p.click(id('remote-named'));
await shot(p, '2-which-tv');
await p.fill(id('remote-code'), number === '111111' ? '222222' : '111111');
await p.click(id('remote-join'));
await p.locator('.tv-warn').waitFor();
await p.fill(id('remote-code'), '');
// turned and back, on a phone that is asked for less movement too: the keys are as large as before
const size = () => p.evaluate(() => Number(document.querySelector('.is-lcd').style.getPropertyValue('--lcd')));
await p.emulateMedia({ reducedMotion: 'reduce' });
await p.waitForTimeout(400);
const before = await size();
await p.setViewportSize({ width: PH, height: PW - 60 });
await p.waitForTimeout(900);
await p.setViewportSize({ width: PW, height: PH });
await p.waitForTimeout(2500);
ok((await size()) >= before, 'turned and back: as large as before ' + before + ' ' + (await size()));
await p.emulateMedia({ reducedMotion: 'no-preference' });
// the number on the console's own keys: the last digit is enough
for (const k of number) await p.locator(id('key-' + k)).tap();
const go = (q) => q.locator(id('remote-go-' + number));
await go(p).waitFor();
ok(/Salon/.test(await go(p).innerText()), 'the TV with its own name');
await fits(p, 'my TVs');
await shot(p, '3-free-tv');

// a free TV: choose a game on it, with the console at once
await go(p).click();
await p.locator(id('pad')).waitFor();
await on.locator(id('tv-lobby')).waitFor();
ok(true, 'a table for the TV, chosen with the console');
await on.locator('[data-point~=at]').waitFor();
await shot(p, '4-choose');
const step = async (k, n = 1) => { for (let i = 0; i < n; i++) { await p.locator(id('pad-' + k)).tap(); await p.waitForTimeout(100); } };
for (let i = 0; i < 12 && (await on.locator('.shelf-game.is-on').getAttribute('data-pick')) !== 'pick-trento'; i++) {
  await step('right');
  await step('ok');
  await p.waitForTimeout(150);
}
ok((await on.locator('.shelf-game.is-on').getAttribute('data-pick')) === 'pick-trento', 'Trento chosen on the TV');

// a second controller: the same number, straight to the table
const g = await mk('second controller', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
await g.goto(URL + 'remote/');
await g.click(id('remote-how'));
await shot(g, '5-iphone-steps');
await fits(g, 'the steps on an iPhone');
await g.click(id('remote-icon-ok'));
await g.fill(id('name'), 'Lucie');
await g.click(id('remote-named'));
await g.fill(id('remote-code'), number);
await g.click(id('remote-join'));
await g.locator('.rc-seats', { hasText: 'Martin' }).waitFor();
await shot(g, '5-guest-lobby');
ok(!(await g.locator(id('remote-get')).count()), 'the controller does not offer itself');
await p.waitForFunction(() => !/disabled/.test(document.querySelector('[data-testid=shelf-ok]')?.outerHTML ?? ''));
await step('second');
await p.locator('.game ' + id('pad')).waitFor();
await g.locator('.game ' + id('pad')).waitFor();
ok(true, 'both are consoles in the game, without a tap');
await on.locator('.tv.is-playing').waitFor();
await shot(p, '6-play');
await shot(tv, '6-play-tv');

// a page that starts again comes back to the game, as a console
await g.reload();
await g.locator('.game ' + id('pad')).waitFor();
ok(/\/remote\/\?t=/.test(g.url()), 'back in the game after a restart');

// somebody whose controller already knows the TV sees what is on
const s = await mk('third', iphone ? {} : { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36' });
await s.addInitScript((n) => (localStorage.setItem('tgos.name', 'Max'), localStorage.setItem('tgos.boxes', JSON.stringify([{ n, name: '' }, { n: '100001', name: 'Sous-sol' }]))), number);
await s.goto(URL + 'remote/');
await s.locator('.rem-tv.is-live', { hasText: 'Trento' }).waitFor();
await s.locator(id('remote-tv-100001') + '.is-off').waitFor();
await s.waitForTimeout(1500);
ok(/2/.test(await go(s).innerText()), 'what is on, and how many play: ' + (await go(s).innerText()).replace(/\n/g, ' · '));
await fits(s, 'two TVs');
await shot(s, '7-live-tv');

// the host leaves: the TV is free again
await step('menu');
await p.click(id('pad-leave'));
await p.click(id('confirm-leave'));
await p.locator(id('remote-home')).waitFor();
await tv.locator('.box-line[data-up]').waitFor();
await s.locator('.rem-tv:not(.is-live):not(.is-off)').waitFor();
ok(true, 'a closed table frees the TV');
await tv.close();
await s.locator(id('remote-tv-' + number) + '.is-off').waitFor({ timeout: 25000 });
ok(true, 'a TV that is off says so');

// the way there, from the game
await s.goto(URL);
await s.click(id('create-lettra'));
await s.click(id('remote-get'));
await fits(s, '"Get the controller"');
await s.waitForTimeout(400);
await shot(s, '8-get');
ok((iphone ? /\/remote\/$/ : /\/remote\.apk$/).test(await s.locator(id('remote-open')).getAttribute('href')), 'the game leads to the controller: our app on Android, the page on an iPhone');
// files of the site are found from the controller's folder too
const w = await s.evaluate(async () => (await fetch(new URL('../dict/fr.txt', location.origin + location.pathname + 'remote/'))).ok);
ok(w, 'word lists');

await browser.close();
if (iphone) await phones.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('controller check passed');
