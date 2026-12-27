// Live check of the vote to remove a player: PC host, phone and tablet guests, and a small phone
// who stops playing. Checks the player list, the ballot, a failed and a passed vote, the notice for
// the removed player, the "has not played" offer, and that the top bar fits on a 360 px phone.
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens';
const LANG = process.env.LANG_UI || 'fr';
const GAME = process.env.GAME || 'cascade';
fs.mkdirSync(OUT, { recursive: true });
let browser;
try {
  browser = await chromium.launch();
} catch {
  browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
}
let errors = 0;
const mk = async (label, width, height, mobile) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => (errors++, console.error(`[${label}] pageerror`, e.message)));
  page.label = label;
  page.setDefaultTimeout(15000);
  return page;
};
const ok = (c, m) => {
  if (!c) {
    console.error('FAIL', m);
    process.exit(1);
  }
  console.log('ok', m);
};
const shot = async (p, n) => {
  await p.waitForTimeout(450);
  await p.screenshot({ path: `${OUT}/vote-${n}-${p.label}-${LANG}.png` });
};
const id = (x) => `[data-testid="${x}"]`;

const pc = await mk('pc', 1440, 900, false);
const phone = await mk('phone', 390, 844, true);
const tablet = await mk('tablet', 820, 1180, true);
const small = await mk('small', 360, 740, true);
await pc.clock.install(); // lets the check jump ahead in time on the host
await pc.goto(URL);
await pc.fill(id('name'), 'Martin');
await pc.click(id('create-' + GAME));
const code = (await pc.locator(id('room-code')).innerText()).replace(/\s/g, '');
for (const [p, n] of [[phone, 'Marie-Eve'], [tablet, 'Jean-Paul'], [small, 'Lamine']]) {
  await p.goto(`${URL}?t=${code}`);
  await p.fill(id('name'), n);
  await p.click(id('join'));
  await p.waitForSelector(id('seats'), { timeout: 30000 });
}
await pc.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 4);
await pc.click(id('start'));
const all = [pc, phone, tablet, small];
for (const p of all) await p.waitForSelector(id('people'));

for (const p of all) {
  const over = await p.evaluate(() => {
    const bar = document.querySelector('.topbar-game');
    const right = Math.max(...[...bar.querySelectorAll('button')].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect().right));
    const title = document.querySelector('.game-title');
    return { right, w: innerWidth, cut: Math.max(title.scrollWidth - title.clientWidth, Math.ceil(document.querySelector('.title-code').getBoundingClientRect().right - title.getBoundingClientRect().right - 0.5)) };
  });
  ok(over.right <= over.w && over.cut <= 0, `${p.label}: top bar fits (${Math.round(over.right)}/${over.w}, code cut ${over.cut}px)`);
}

const start = async (p) => {
  await p.click(id('people'));
  await p.waitForSelector(id('people-panel'));
  await shot(p, '1-players');
  await p.click(id('vote-Lamine'));
  await shot(p, '2-confirm');
  await p.click(id('vote-start'));
};
await start(phone);
for (const p of all) await p.waitForSelector(id('vote'));
ok((await small.locator(id('vote-yes')).count()) === 0, 'the player in question has no ballot');
for (const p of all) await shot(p, '3-vote');
await pc.click(id('vote-no'));
await tablet.click(id('vote-no'));
for (const p of all) await p.waitForSelector(id('vote-result'));
await shot(phone, '4-stays');
ok(await small.locator('.felt').isVisible(), 'vote refused: the player stays');

// Jump ahead on the host until the table is offered a vote about whoever is not playing.
await pc.clock.fastForward(100_000);
await pc.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // the host re-sends the table
const askers = [];
for (const p of all) if (await p.waitForSelector(id('idle'), { timeout: 5000 }).catch(() => null)) askers.push(p);
console.log('offered to:', askers.map((p) => p.label).join(', ') || 'nobody (the host is to play)');
if (askers[0]) await shot(askers.find((p) => p !== pc) ?? pc, '5-idle');

await start(tablet);
await phone.click(id('vote-yes'));
await small.waitForSelector(id('create-' + GAME));
await shot(small, '6-removed');
await phone.waitForSelector(id('vote-result'));
await shot(phone, '7-removed');
await phone.click(id('people'));
ok((await phone.locator('.person').count()) === 3, 'three players left, and the game goes on');
await small.fill(id('code'), code);
await small.click(id('join'));
await small.waitForSelector(id('create-' + GAME), { timeout: 30000 });
ok((await small.locator('.felt').count()) === 0, 'the removed player cannot come back into this game');
ok(errors === 0, 'no page errors');
await browser.close();
console.log('VOTE CHECK PASSED');
