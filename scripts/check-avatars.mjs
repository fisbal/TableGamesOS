// Live check of the painted people: choosing one, seeing it at the table, and the show after a very good move (Greedy: 8,000 points in one turn).
// ONLY=duo: PC host in English and phone guest in French. ONLY=tablet: one player and a robot, without movement. Run like check-greedy.mjs. SHOTS.
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/avatars';
const only = process.env.ONLY;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const problems = [];
const must = (ok, what) => ok || problems.push(what);

async function open(label, viewport, mobile, lang, reducedMotion = 'no-preference') {
  const ctx = await browser.newContext({ viewport, reducedMotion, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: lang === 'fr' ? 'fr-CA' : 'en-CA' });
  // the page rolls what the check decides: `dice` = the next value of Math.random, null = chance
  await ctx.addInitScript(() => {
    const real = Math.random;
    window.dice = null;
    Math.random = () => window.dice ?? real();
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  p.on('pageerror', (e) => problems.push(`${label}: ${e.message}`));
  p.label = label;
  p.moves = reducedMotion !== 'reduce';
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), lang);
  await p.reload();
  return p;
}
const shot = (p, n) => p.screenshot({ path: `${OUT}/${p.label}-${n}.png` });
const wide = async (p, what) => must(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${p.label}: ${what} is wider than the screen`);

async function choose(p, id, name) {
  await p.fill('[data-testid=name]', name);
  await shot(p, '1-home');
  await wide(p, 'home');
  await p.click('[data-testid=avatar-open]');
  must((await p.locator('.ava-card').count()) === 20, `${p.label}: twenty people to choose from`);
  await p.click('[data-testid=ava-her]');
  must((await p.locator('.ava-card').count()) === 10, `${p.label}: ten of them are women`);
  await p.click('[data-testid=ava-all]');
  await p.click(`[data-testid=avatar-${id}]`);
  must((await p.evaluate(() => localStorage.getItem('tgos.avatar'))) === id, `${p.label}: the choice is kept`);
  const pics = await p.evaluate(() => Promise.all([...document.querySelectorAll('.ava-card img')].map((i) => (i.scrollIntoView(), i.decode().then(() => 1, () => 0)))).then((x) => x.reduce((a, b) => a + b)));
  must(pics === 20, `${p.label}: ${pics} of 20 portraits`);
  await p.locator(`[data-testid=avatar-${id}]`).scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  await shot(p, '2-chooser');
  const out = await p.evaluate(() => {
    const m = document.querySelector('[data-testid=avatar-modal]').getBoundingClientRect(), b = document.querySelector('[data-testid=avatar-ok]').getBoundingClientRect();
    return m.left < 0 || m.right > innerWidth || m.bottom > innerHeight || b.bottom > m.bottom;
  });
  must(!out, `${p.label}: the chooser fits`);
  await p.click('[data-testid=avatar-ok]');
}

/** Six ones, all kept and banked: the best roll there is. */
async function greatTurn(p) {
  await p.waitForSelector('[data-testid=roll]');
  await p.evaluate(() => (window.dice = 0.01));
  await p.click('[data-testid=roll]');
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^=die-].is-clickable').length === 6);
  await p.evaluate(() => (window.dice = null));
  await p.waitForTimeout(800);
  for (let i = 0; i < 6; i++) await p.click(`[data-testid=die-${i}]`, { force: true });
  await p.click('[data-testid=bank]');
}
async function seesShow(p, id, says) {
  const show = p.locator(`[data-testid=brag][data-avatar=${id}]`);
  await show.waitFor({ timeout: 30000 });
  await p.waitForSelector('.brag-bubble.is-on', { timeout: 60000 });
  await p.waitForTimeout(400);
  must((await p.locator('.brag-bubble').innerText()).includes(says), `${p.label}: "${says}"`);
  await shot(p, '5-show');
  if (p.moves) {
    await p.waitForSelector('.brag[data-beat=kiss]', { timeout: 20000 });
    await p.waitForTimeout(500);
    await shot(p, '6-kiss');
    await p.waitForSelector('.brag[data-beat=party]', { timeout: 20000 });
    // full bodies, or the painted badge when this machine draws 3D too slowly
    console.log(p.label, (await p.locator('.brag.is-walk').count()) ? 'saw them dance in 3D' : 'saw the badge (slow 3D)');
    await p.waitForTimeout(900);
    await shot(p, '7-dance');
  }
  await show.waitFor({ state: 'detached', timeout: 90000 });
}
const start = (p) => p.evaluate(() => (window.dice = 0)).then(() => p.click('[data-testid=start]')).then(() => p.waitForSelector('.greedy')).then(() => p.evaluate(() => (window.dice = null)));

async function duo() {
  const pc = await open('pc', { width: 1440, height: 900 }, false, 'en');
  const phone = await open('phone', { width: 390, height: 844 }, true, 'fr');
  await choose(pc, 'rex', 'Martin');
  await pc.click('[data-testid=create-greedy]');
  const code = (await pc.locator('[data-testid=room-code]').innerText()).replace(/\s/g, '');
  await choose(phone, 'luna', 'Lucie');
  await phone.fill('[data-testid=code]', code);
  await phone.click('[data-testid=join]');
  await pc.waitForSelector('.seat [data-face=luna]');
  // a change of mind in the lobby reaches everyone
  await phone.click('.seat [data-testid=avatar-open]');
  await phone.click('[data-testid=avatar-nova]');
  await phone.click('[data-testid=avatar-ok]');
  await pc.waitForSelector('.seat [data-face=nova]');
  await pc.click('[data-testid=add-bot]');
  await pc.waitForFunction(() => new Set([...document.querySelectorAll('.seat [data-face]')].map((x) => x.dataset.face)).size === 3);
  for (const p of [pc, phone]) await shot(p, '3-lobby'), await wide(p, 'lobby');
  await start(pc);
  for (const p of [pc, phone]) {
    await p.waitForSelector('.greedy [data-face=nova]');
    await shot(p, '4-table');
  }
  await greatTurn(pc);
  await Promise.all([seesShow(pc, 'rex', 'I’m the best!'), seesShow(phone, 'rex', 'Je suis le meilleur !')]);
  console.log('duo: chosen, changed, seen by both, show over');
}

async function tablet() {
  const p = await open('tablet', { width: 820, height: 1180 }, true, 'fr', 'reduce');
  await choose(p, 'regina', 'Lucie');
  await p.click('[data-testid=create-greedy]');
  await p.click('[data-testid=add-bot]');
  await shot(p, '3-lobby');
  await start(p);
  await greatTurn(p);
  await seesShow(p, 'regina', 'Je suis la meilleure !');
  await p.reload();
  await p.waitForSelector('.greedy [data-face=regina]');
  console.log('tablet: chosen, show without movement, kept after a reload');
}

for (const [k, f] of Object.entries({ duo, tablet })) if (!only || only === k) await f();
await browser.close();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
