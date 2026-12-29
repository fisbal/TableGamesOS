// Live check: the family chooses a game together. A phone opens a table, a guest says what they would like, the TV shows every game; the host
// takes one, plays, then changes game without leaving the table (during the game and after it). ONLY=small,phone,side,tablet,pc · LANG_UI=fr|en · TV=1280x720
// Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/shelf';
const LANG = process.env.LANG_UI || 'fr';
const [W, H] = (process.env.TV || '1920x1080').split('x').map(Number);
const SIZES = { small: [320, 568], phone: [390, 844], side: [844, 390], tablet: [820, 1180], pc: [1440, 900] };
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const id = (x) => `[data-testid=${x}]`;

async function open([width, height], who) {
  const mobile = width < 1200;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript((l) => localStorage.setItem('tgos.lang', l), LANG);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  return p;
}

async function run(size) {
  const ok = (c, m) => (c ? console.log('ok', size, m) : (errors.push(`${size}: ${m}`), console.error('FAIL', size, m)));
  const shot = (p, name) => p.waitForTimeout(500).then(() => p.screenshot({ path: `${OUT}/${size}-${LANG}-${name}.png` }));
  const wide = async (p, what) => ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${what} fits the width`);
  const p = await open(SIZES[size], size), guest = await open(SIZES.phone, size + ' guest'), tv = await open([W, H], size + ' tv');
  await p.goto(URL);
  await p.fill(id('name'), 'Martin');
  await p.locator(id('open-table')).scrollIntoViewIfNeeded();
  await shot(p, '1-home');
  await wide(p, 'home');
  await p.click(id('open-table'));
  await p.waitForSelector(id('shelf'));
  const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await guest.goto(URL);
  await guest.fill(id('name'), 'Lucie');
  await guest.fill(id('code'), code);
  await guest.click(id('join'));
  await tv.goto(`${URL}?tv=${code}`);
  const see = tv.frameLocator('iframe');
  await see.locator(id('tv-lobby')).waitFor();
  ok((await see.locator('.shelf-game').count()) === 17, 'the TV shows the twelve family games and the five for one player');

  await guest.click(id('shelf-open')).catch(async (e) => {
    await shot(guest, 'stuck');
    throw e;
  });
  await guest.click(id('pick-loto'));
  await see.locator(id('fans-loto')).waitFor();
  await p.locator(id('fans-loto')).waitFor();
  ok(true, 'the guest would like Loto: seen on the TV and by the host');
  await shot(guest, '2-guest');
  await guest.click(id('shelf-ok'));
  await p.click(id('pick-trento'));
  await see.locator('.shelf-game.is-on', { hasText: 'Trento' }).waitFor();
  await shot(p, '3-shelf');
  await tv.waitForTimeout(600);
  await shot(tv, '4-tv');
  const cut = await tv.frames().find((f) => /tvframe/.test(f.url())).evaluate(() => {
    const m = document.querySelector('.tv-main'), out = [];
    if (m.scrollHeight > m.clientHeight + 3 || m.scrollWidth > m.clientWidth + 3) out.push('the lobby is cut');
    for (const e of document.querySelectorAll('.tv-invite, .tv-shelf, .shelf-game, .shelf-name, .tv-chosen')) if (e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 3) out.push(`${e.className} is cut: ${e.textContent.slice(0, 30)}`);
    return out;
  });
  ok(!cut.length, 'nothing is cut on the TV ' + cut);
  const names = await p.evaluate(() => [...document.querySelectorAll('.shelf-name')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  ok(!names.length, 'the names fit their tiles ' + names);
  await p.click(id('shelf-ok'));
  await shot(p, '5-lobby');
  await wide(p, 'lobby');
  await p.click(id('start'));
  await see.locator('.tv.is-playing[data-game=trento]').waitFor();

  // another game, in the middle of this one
  await p.click(id('back'));
  await shot(p, '6-stop');
  await p.click(id('another'));
  await p.waitForSelector(id('shelf'));
  await see.locator(id('tv-lobby')).waitFor();
  // the phone's back button closes the window, not the table
  await p.evaluate(() => history.back());
  await p.locator(id('shelf')).waitFor({ state: 'detached' });
  await guest.click(id('shelf-open'));
  await guest.click(id('pick-greedy'));
  await guest.click(id('shelf-ok'));
  await p.locator(id('wishes')).waitFor();
  await shot(p, '7-wish');
  await p.locator('.wish').click();
  await see.locator('.shelf-game.is-on ' + id('fans-greedy')).waitFor();
  await p.click(id('start'));
  await Promise.all([p, guest].map((q) => q.waitForSelector('.greedy')));
  await see.locator('.tv.is-playing[data-game=greedy]').waitFor();
  ok(true, 'from Trento to Greedy with the same players and the same code');
  for (const q of [p, guest, tv]) await q.context().close();
}
const sizes = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(SIZES);
for (const s of sizes) await run(s).catch((e) => errors.push(`${s}: ${e}`)); // one at a time: three screens are enough for one computer
await browser.close();
if (errors.length) console.error('\nPROBLEMS\n' + errors.join('\n'));
process.exit(errors.length ? 1 : 0);
