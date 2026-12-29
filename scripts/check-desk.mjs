// Live check: a phone whose browser is set to "Desktop site" (a page 980 wide, shown very small: Martin's phone, 2026-12-29) must show the
// controller and the game as large as any phone does, and play. PHONE=384x832 · LANG_UI=fr|en. Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/', OUT = process.env.SHOTS || 'screens/desk', LANG = process.env.LANG_UI || 'en';
const [w, h] = (process.env.PHONE || '384x832').split('x').map(Number);
fs.mkdirSync(OUT, { recursive: true });
// the page is handed over by this script: without the switch, Chrome then keeps it from the test's own signalling server on this machine
const args = ['--disable-features=LocalNetworkAccessChecks'];
const browser = await chromium.launch({ args }).catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', ...args] }));
const errors = [], id = (x) => `[data-testid=${x}]`;
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const ctx = await browser.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: LANG + '-CA', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36' });
await skipShow(ctx);
await ctx.addInitScript((l) => localStorage.getItem('tgos.lang') ?? localStorage.setItem('tgos.lang', l), LANG);
// "Desktop site" = the browser takes no notice of the page's own size
await ctx.route((u) => u.href.startsWith(URL) && /\/(remote\/)?$/.test(u.pathname), async (r) => {
  if (r.request().resourceType() !== 'document') return r.continue();
  const a = await r.fetch();
  await r.fulfill({ response: a, body: (await a.text()).replace(/<meta name="viewport"[^>]*>/, '') });
});
const p = await ctx.newPage();
p.setDefaultTimeout(15000);
p.on('pageerror', (e) => errors.push(e.message));
const f = p.frameLocator('iframe');
const seen = () => p.evaluate(() => ({ page: innerWidth, frame: document.querySelector('iframe')?.contentWindow.innerWidth, k: document.querySelector('iframe')?.getBoundingClientRect().width / innerWidth, wide: document.querySelector('iframe')?.contentDocument.documentElement.scrollWidth }));

await p.goto(URL + 'remote/');
await f.locator(id('remote-home')).waitFor();
let s = await seen();
ok(s.page > 900 && s.frame === w && Math.abs(s.k - 1) < 0.01 && s.wide <= w + 1, 'the controller is as wide as the phone ' + JSON.stringify(s));
ok(await f.locator('.pad-stick').isVisible(), 'and a console at once');
await p.screenshot({ path: `${OUT}/1-who.png` });
await f.locator(id('name')).fill('Martin');
await f.locator(id('remote-named')).tap();
await p.waitForTimeout(400);
await p.screenshot({ path: `${OUT}/2-which-tv.png`, fullPage: false });

// yesterday's table: gone, said once, never offered again
await p.evaluate(() => localStorage.setItem('tgos.last', JSON.stringify({ code: 'DSKRF', role: 'guest' })));
await p.reload();
await f.locator(id('resume')).tap();
await f.locator('.tv-warn').waitFor();
ok(!(await f.locator(id('resume')).count()), 'a table that is gone is not offered again');
await p.waitForTimeout(300);
await p.screenshot({ path: `${OUT}/3-gone.png` });

// the game itself, and a table opened again after the browser closed the page
await f.locator(id('pad-menu')).tap();
await f.locator('.rem-whole').tap();
await f.locator(id('open-table')).waitFor();
s = await seen();
ok(s.frame === w && s.wide <= w + 1, 'the game is as wide as the phone');
await f.locator(id('create-trento')).tap();
const code = (await f.locator(id('room-code')).innerText()).replace(/\W/g, '');
await p.waitForTimeout(900);
ok(new globalThis.URL(p.url()).search === '?t=' + code, 'the address keeps the table');
await p.screenshot({ path: `${OUT}/4-lobby.png` });
await p.reload();
ok((await f.locator(id('room-code')).innerText()).replace(/\W/g, '') === code, 'back at the table after a reload');

// the browser zooms by itself in that mode (a field, two quick taps): whatever the zoom, all of it stays on the screen
const cdp = await ctx.newCDPSession(p);
const whole = () => p.evaluate(() => { const v = visualViewport, b = document.querySelector('iframe').getBoundingClientRect(); return { zoom: +v.scale.toFixed(2), off: Math.round(Math.max(Math.abs(b.left - v.offsetLeft), Math.abs(b.top - v.offsetTop), Math.abs(b.width - v.width), Math.abs(b.height - v.height))) }; });
for (const at of ['remote/', '']) {
  await p.goto(URL + at);
  await f.locator(at ? id('console') : id('open-table')).waitFor();
  for (const z of [1.6, 3, 1]) {
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: z });
    await p.waitForTimeout(400);
    const n = await whole();
    ok((n.zoom === z) && n.off <= 2, `${at || 'home'}: zoomed by the browser, still the whole screen ${JSON.stringify(n)}`);
    if (z === 1.6) await p.screenshot({ path: `${OUT}/zoom-${at ? 'remote' : 'home'}.png` });
  }
}
// two fingers do nothing, one finger still scrolls the page
const y = () => p.evaluate(() => document.querySelector('iframe').contentWindow.scrollY);
await cdp.send('Input.synthesizePinchGesture', { x: 190, y: 420, scaleFactor: 2, gestureSourceType: 'touch' });
ok((await whole()).zoom === 1, 'two fingers do not zoom');
const eye = await p.evaluate(() => [visualViewport.width / 2, visualViewport.height]);
const finger = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: k ? [{ x: eye[0], y: eye[1] * k }] : [] });
await finger('touchStart', 0.75);
for (let i = 1; i < 25; i++) await finger('touchMove', 0.75 - i * 0.02), await p.waitForTimeout(16);
await finger('touchEnd');
await p.waitForTimeout(300);
ok((await y()) > 100, 'one finger scrolls ' + (await y()));

// a table of one's own of which nothing was kept
await p.evaluate(() => localStorage.setItem('tgos.last', JSON.stringify({ code: 'G3MCB', role: 'host' })));
await p.goto(URL + 'remote/');
await f.locator(id('resume')).tap();
await f.locator('.tv-warn').waitFor();
ok(!(await f.locator(id('resume')).count()), 'one\'s own table that is gone: said, and not offered again');
await p.setViewportSize({ width: h, height: w });
await p.waitForTimeout(500);
s = await seen();
ok(Math.abs(s.k - 1) < 0.01, 'turned on its side: still the whole screen ' + JSON.stringify(s));
await browser.close();
if (errors.length) (console.error('\nPROBLEMS\n' + errors.join('\n')), process.exit(1));
console.log('desktop-site check passed');
