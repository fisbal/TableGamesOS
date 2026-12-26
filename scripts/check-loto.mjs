// Live check: Loto. A phone joins a PC table (two people + a robot) and both play by tapping their numbers and shouting;
// then ten players on a tablet with three cards, and everyone drawing in turn on a small phone.
// Run with: node scripts/check-loto.mjs   (same servers as check-play.mjs; ONLY=pc|tablet|small, LANG_UI=fr|en, SCALE=2)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/loto';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const id = (x) => `[data-testid=${x}]`;

async function open(width, height, mobile, name, pace = 1700, robots = 0) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript(([l, ms, bot]) => (localStorage.setItem('tgos.lang', l), localStorage.setItem('tgos.lotoms', ms), bot && localStorage.setItem('tgos.botms', bot)), [LANG, String(pace), robots && String(robots)]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL);
  await p.fill(id('name'), name);
  p.label = name;
  p.shots = new Set();
  p.count = { mark: 0, shout: 0 };
  return p;
}
async function host(p, robots, ...choices) {
  await p.click(id('create-loto'));
  const code = (await p.locator(id('room-code')).innerText({ timeout: 15000 })).replace(/[^A-Z0-9]/g, '');
  for (let i = 0; i < robots; i++) await p.click(id('add-bot'));
  for (const c of choices) await p.getByRole('button', { name: c }).click();
  return code;
}
const shot = async (p, name, wait = 500) => {
  if (p.shots.has(name)) return;
  p.shots.add(name);
  await p.waitForTimeout(wait);
  await p.screenshot({ path: `${OUT}/${p.label}-${name}.png` });
  const bad = await p.evaluate(() => {
    const out = [];
    const over = document.documentElement.scrollWidth - innerWidth;
    if (over > 1) out.push(`page ${over}px too wide`);
    for (const e of document.querySelectorAll('.lo-seat small, .lo-prizes b, .lo-status, .lo-shout, .lo-say em')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`"${e.textContent}" is cut`);
    return out;
  });
  for (const b of bad) errors.push(`${p.label} ${name}: ${b}`);
};
/** Tips, a new card, ready. */
async function begin(p) {
  await p.waitForSelector('.lo', { timeout: 20000 });
  for (let i = 0; i < 3; i++) {
    if (i < 1) await shot(p, 'tip');
    await p.click(id('coach-next'));
  }
  const first = () => p.locator(id('card-0')).innerText();
  const before = await first();
  await p.click(id('swap-0'));
  await p.waitForFunction((t) => document.querySelector('[data-testid=card-0]').innerText !== t, before);
  await shot(p, 'ready');
  await p.click(id('lready'));
}
/** Places a token on every number that was called, and shouts. */
async function step(p) {
  if (await p.locator('[data-over]').count()) return true;
  if (await p.locator(id('lwin')).count()) await shot(p, 'win-' + (await p.locator('.lo-prizes .is-done').count()), 700);
  if (await p.locator(id('lshout')).count()) {
    await shot(p, 'shout', 200);
    await p.click(id('lshout'), { force: true, timeout: 1500 }).then(() => p.count.shout++, () => {});
  }
  const bag = p.locator('.lo-bag.is-on');
  if (await bag.count()) await bag.click({ force: true, timeout: 1500 }).catch(() => {});
  const n = await p.locator(id('lsay')).getAttribute('data-last', { timeout: 500 }).catch(() => null);
  if (n) {
    const cell = p.locator(`.lo-cards button[data-n="${n}"]:not(.is-on)`);
    if (await cell.count()) await cell.evaluate((e) => e.scrollIntoView({ block: 'center' })).then(() => cell.click({ timeout: 1500 })).then(() => p.count.mark++, () => {});
    if (p.count.mark === 6) await shot(p, 'play');
    if (p.count.mark === 16) await shot(p, 'later');
  }
  // numbers missed while a picture was taken
  const late = p.locator('.lo-cards .is-blink');
  if (await late.count()) await late.first().evaluate((e) => (e.scrollIntoView({ block: 'center' }), e.click())).then(() => (p.count.late = (p.count.late ?? 0) + 1), () => {});
  return false;
}
async function play(pages, label, seconds) {
  const t0 = Date.now();
  while (Date.now() - t0 < seconds * 1000) {
    const done = [];
    for (const p of pages) done.push(await step(p));
    if (done.every(Boolean)) break;
    await pages[0].waitForTimeout(90);
  }
  console.log(`loto ${label}:`, Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(pages.map((p) => p.count)));
  if (!(await pages[0].locator('[data-over]').count())) {
    for (const p of pages) await p.screenshot({ path: `${OUT}/${p.label}-stuck.png` });
    throw new Error(`loto ${label}: the game did not finish`);
  }
  for (const p of pages) if (p.count.mark < 5) errors.push(`${p.label}: hardly any token was placed`);
}

const only = process.env.ONLY;
const runs = {
  async pc() {
    const pc = await open(1440, 900, false, 'pc');
    const phone = await open(390, 844, true, 'phone');
    const code = await host(pc, 1);
    await phone.fill(id('code'), code);
    await phone.click(id('join'));
    await phone.waitForSelector(id('room-code'), { timeout: 30000 });
    await shot(pc, 'lobby');
    await pc.click(id('start'));
    await Promise.all([begin(pc), begin(phone)]);
    // a wrong tap says so and changes nothing
    await phone.waitForSelector(id('lstatus'), { timeout: 15000 });
    await phone.locator('.lo-cards button[data-n]:not(.is-on)').last().click();
    await phone.waitForSelector('.lo-status.is-bad');
    // a pause on one side holds the other
    await phone.click(id('lpause'));
    await pc.waitForSelector(id('paused'));
    await shot(pc, 'paused');
    await pc.click(id('lresume'));
    await play([pc, phone], 'pc + phone + robot', 420);
    await phone.waitForSelector(id('end'), { timeout: 10000 });
    await shot(phone, 'end');
  },
  async tablet() {
    const tab = await open(820, 1180, true, 'tablet', 1300, 60);
    await host(tab, 9, /^3 (cartons|cards)$/);
    await tab.click(id('start'));
    await begin(tab);
    await play([tab], 'tablet, 10 players, 3 cards', 420);
  },
  async small() {
    const s = await open(360, 640, true, 'small', 1300, 450);
    await host(s, 9, /Chacun tire|Each player draws/, /partie rapide|quick game/, /^3 (cartons|cards)$/);
    await s.click(id('start'));
    await begin(s);
    await play([s], 'small phone, everyone draws', 420);
  },
};
await Promise.all(Object.entries(runs).map(([k, f]) => (!only || only.split(',').includes(k)) && f().catch((e) => errors.push(`${k}: ${e.message}`))));
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
