// Live check: the controller, the TV's codes and one's own seat (Martin, 2026-12-29: "I can't leave the table we may also need the way to scan with our remote",
// "I want the table be playable with remote"). A camera that films the TV: a TV that waits gets a table, a table is joined; at a table that Martin opened in the
// game, his controller takes his seat after his yes, plays, is put down, and closes the table; a TV is freed; a TV whose phone is gone shows its number again.
// LANG_UI=fr|en · PHONE=390x844. Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/', OUT = process.env.SHOTS || 'screens/scan', LANG = process.env.LANG_UI || 'fr';
const [PW, PH] = (process.env.PHONE || '390x844').split('x').map(Number);
fs.mkdirSync(OUT, { recursive: true });
const id = (x) => `[data-testid=${x}]`;
const errors = [], browsers = [];
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const launch = async (args = []) => {
  const o = { args: ['--no-sandbox', ...args] };
  const b = await chromium.launch(o).catch(() => chromium.launch({ ...o, executablePath: '/opt/pw-browsers/chromium' }));
  browsers.push(b);
  return b;
};
const first = await launch();
const mk = async (who, b = first, o = {}) => {
  const c = await b.newContext({ viewport: { width: PW, height: PH }, isMobile: true, hasTouch: true, locale: LANG + '-CA', ...o });
  await skipShow(c);
  await c.addInitScript(() => localStorage.setItem('tgos.botms', '1200'));
  const p = await c.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  return p;
};
let shots = 0;
/** a controller whose camera films what the TV shows now */
const remote = async (who, name = 'Martin') => {
  const film = `${OUT}/film-${++shots}.mjpeg`;
  fs.writeFileSync(film, await tv.screenshot({ type: 'jpeg', quality: 80 }));
  const b = await launch(['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + film]);
  const r = await mk(who, b, { permissions: ['camera'] });
  await r.goto(URL + 'remote/');
  await r.fill(id('name'), name);
  await r.click(id('remote-named'));
  return r;
};
const waiting = (t = tv, ms = 20000) => t.locator('.box .box-line').waitFor({ timeout: ms });
const table = () => tv.frameLocator('iframe').locator(id('tv-lobby')).waitFor();

const tv = await mk('tv', first, { viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false });
await tv.goto(URL + '?tvbox=1');
await tv.locator('.box-line[data-up]').waitFor();
const number = (await tv.locator(id('box-number')).innerText()).replace(/\D/g, '');
await tv.screenshot({ path: `${OUT}/tv-number.png` });

/* a TV that waits: scanning opens a table on it at once */
{
  const r = await remote('scan 1', 'Lea');
  await r.screenshot({ path: `${OUT}/remote-number.png` });
  await r.click(id('remote-scan'));
  await r.locator('.scan-view.is-on').waitFor();
  await r.screenshot({ path: `${OUT}/remote-scan.png` });
  await table();
  await r.locator(id('shelf')).waitFor();
  await r.waitForTimeout(500);
  await r.screenshot({ path: `${OUT}/remote-shelf.png` });
  // the choice of games had no way out on the controller: his "I can't leave the table"
  await r.click(id('pad-menu'));
  await r.waitForTimeout(300);
  await r.screenshot({ path: `${OUT}/remote-shelf-menu.png` });
  await r.locator(id('shelf-leave')).waitFor();
  await r.click(id('shelf-back'));
  await r.locator(id('room-code')).waitFor();
  ok(true, 'a TV that waits: scanned, and a table is on it');
  await r.waitForTimeout(600);
  await r.screenshot({ path: `${OUT}/remote-lobby.png` });
  await tv.screenshot({ path: `${OUT}/tv-lobby.png` });
  await r.click(id('lobby-leave'));
  await r.click(id('confirm-leave'));
  await waiting();
  ok(true, 'leaving the table brings the TV back to its number');
  await r.context().browser().close();
}

/* a table that Martin opened in the game: the TV hides nothing, his controller takes his seat */
const p = await mk('game');
await p.goto(URL);
await p.fill(id('name'), 'Martin');
await p.click(id('create-greedy'));
await p.click(id('tv'));
await p.fill(id('tv-number'), number);
await p.click(id('tv-send'));
await table();
await p.locator(id('tv-modal')).getByRole('button', { name: /^(Fermer|Close)$/ }).click();
ok((await tv.frameLocator('iframe').locator(id('tv-own')).innerText()).replace(/\D/g, '') === number, 'the TV shows its number while a table is on');
await tv.waitForTimeout(1200);
const r = await remote('scan 2');
const seats = () => p.locator('.seat:not(.seat-empty)').count();
await r.click(id('remote-scan'));
await p.locator(id('twin-ask')).waitFor();
await r.locator(id('twin-hold')).waitFor();
await p.waitForTimeout(400);
await p.screenshot({ path: `${OUT}/game-ask.png` });
await r.screenshot({ path: `${OUT}/remote-hold.png` });
await p.click(id('twin-yes'));
await r.locator(id('shelf-open')).waitFor();
ok((await seats()) === 1, 'the controller sits on his own seat, there is no second Martin');
await r.click(id('add-bot'));
await p.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 2);
await r.click(id('start'));
await r.locator('.pad.is-live').waitFor({ timeout: 60000 });
await p.locator('.felt').waitFor();
await r.waitForTimeout(800);
await r.screenshot({ path: `${OUT}/remote-play.png` });
await tv.screenshot({ path: `${OUT}/tv-play.png` });
const before = await p.locator('.felt').innerText();
await r.locator(id('pad-second')).tap();
await p.waitForFunction((x) => document.querySelector('.felt').innerText !== x, before);
ok(true, 'the controller chooses robots, starts and plays; the other phone follows');
/* put down: the table stays, and the seat is taken again without a question */
await r.click(id('pad-menu'));
await r.click(id('pad-leave'));
await r.waitForTimeout(400);
await r.screenshot({ path: `${OUT}/remote-leave.png` });
await r.click(id('confirm-leave'));
await r.locator(id('remote-home')).waitFor();
await p.waitForTimeout(700);
ok(await p.locator('.felt').isVisible(), 'the controller is put down, the game goes on');
await r.locator(id('remote-go-' + number) + ':not(:disabled)').click();
await r.locator(id('pad-menu')).waitFor();
await r.locator('.felt').waitFor();
ok(!(await p.locator(id('twin-ask')).count()), 'back on the same seat without a question');
await r.click(id('pad-menu'));
await r.click(id('pad-leave'));
await r.click(id('twin-close'));
await waiting();
await p.locator(id('open-table')).waitFor();
await r.locator(id('remote-home')).waitFor();
ok(true, 'the controller closes the table: the TV shows its number, both phones are free');

/* the same name, but somebody else */
await p.click(id('open-table'));
await p.locator(id('shelf')).waitFor();
await p.keyboard.press('Escape');
await p.click(id('tv'));
await p.click(id('tv-box-' + number));
await table();
await p.locator(id('tv-modal')).getByRole('button', { name: /^(Fermer|Close)$/ }).click();
await r.locator(id('remote-free-' + number)).waitFor({ timeout: 25000 });
await r.waitForTimeout(400);
await r.screenshot({ path: `${OUT}/remote-tvs.png` });
await r.locator(id('remote-go-' + number)).click();
await p.click(id('twin-no'));
await p.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 2);
ok(true, 'the answer is no: another player with the same name');
await r.click(id('lobby-leave'));
await r.locator(id('remote-free-' + number)).click({ timeout: 25000 });
await waiting();
ok(await p.locator(id('room-code')).isVisible(), 'the TV is freed from the controller, the table stays on its phone');

/* out of sight: no question */
await p.click(id('tv'));
const line = p.locator(id('tv-box-' + number));
if ((await line.getAttribute('aria-pressed')) === 'true') await line.click();
await p.locator(`${id('tv-box-' + number)}[aria-pressed=false]`).click();
await table();
await p.evaluate(() => (document.hasFocus = () => false));
await r.locator(id('remote-go-' + number) + ':has(.is-play)').click({ timeout: 25000 });
await r.locator(id('shelf-open')).waitFor();
ok(!(await p.locator(id('twin-ask')).count()) && (await seats()) === 1, 'nobody looks at the other phone: the seat is taken at once');

/* the phone of the table is gone */
await p.context().close();
await tv.locator('.box .box-foot').waitFor({ timeout: 90000 });
await tv.waitForTimeout(300);
await tv.screenshot({ path: `${OUT}/tv-away.png` });
ok((await tv.locator(id('box-number')).innerText()).replace(/\D/g, '') === number, 'the phone of the table is gone: the TV shows its number again');

for (const b of browsers) await b.close().catch(() => {});
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('scan check passed');
