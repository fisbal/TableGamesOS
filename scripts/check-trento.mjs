// Live check: Trento. A phone joins a PC table (two people + a robot) and they play to the end; ten players on a
// tablet; the 3D scene of a player going out (ONLY=exit, real 3D).
// Run with: node scripts/check-trento.mjs   (same servers as check-play.mjs; ONLY=pc|rounds|tablet|small|exit)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/trento';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];

async function open(viewport, mobile, name, real3d) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  if (!real3d) await skipShow(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', name);
  p.label = name;
  p.shots = new Set();
  return p;
}
async function host(p, robots, ...choices) {
  await p.click('[data-testid=create-trento]');
  const code = (await p.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).replace(/[^A-Z0-9]/g, '');
  for (let i = 0; i < robots; i++) await p.click('[data-testid=add-bot]');
  for (const c of choices) await p.getByRole('button', { name: c }).click();
  return code;
}
const shot = async (p, name, wait = 0) => {
  if (p.shots.has(name)) return;
  p.shots.add(name);
  if (wait) await p.waitForTimeout(wait);
  await p.screenshot({ path: `${OUT}/${p.label}-${name}.png` });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 1) errors.push(`${p.label} ${name}: page is ${over}px too wide`);
};
const count = {};
let useBest = false;
/** One step for this player if there is something to do. Clicks are forced: some buttons pulse. */
async function step(p) {
  const s = await p.evaluate(() => {
    const has = (id) => !!document.querySelector(`[data-testid=${id}]`);
    return {
      over: !!document.querySelector('[data-over]'), coach: has('coach'), roll: has('tr-roll'), keep: has('tr-keep') || has('tr-best'), strike: has('tr-strike'), block: has('tr-block'), target: has('tr-target'), exit: has('tr-exit'),
      rolling: !!document.querySelector('.is-rolling'),
      say: document.querySelector('[data-testid=tr-say]')?.className.match(/is-(\w+)/)?.[1],
      dice: [...document.querySelectorAll('button.tr-die')].map((d) => +d.dataset.value),
    };
  });
  if (s.over) return 'end';
  const tap = (sel, o = {}) => p.click(sel, { force: true, timeout: 1500, ...o });
  if (s.coach) return await shot(p, 'coach'), await tap('[data-testid=coach-next]'), 'ui';
  if (s.exit) return await shot(p, 'exit', 500), 'wait';
  if (s.say && s.say !== 'plain') await shot(p, 'say-' + s.say, 250);
  // use the block one time out of two
  if (s.block) return await shot(p, 'block', 300), await tap((count.block ?? 0) % 2 ? '[data-testid=tr-noblock]' : '[data-testid=tr-block]'), 'block';
  if (s.roll) return await shot(p, 'start'), await tap('[data-testid=tr-roll]'), 'roll';
  if (s.target) return await shot(p, 'aim', 300), await tap('[data-testid=tr-target]'), 'strike';
  if (s.strike) return await shot(p, 'attack', 300), await tap('[data-testid=tr-strike]'), 'strike';
  if (s.keep && s.dice.length && !s.rolling) {
    // the dice a careful player keeps: every 5 and 6, or else the best one
    if (useBest) await tap('[data-testid=tr-best]');
    const top = Math.max(...s.dice);
    const pick = s.dice.map((d, i) => (d >= 5 ? i : -1)).filter((i) => i >= 0);
    for (const i of useBest ? [] : pick.length ? pick : [s.dice.indexOf(top)]) await tap(`[data-testid=tr-die-${i}]`);
    await shot(p, 'pick', 300);
    return await tap('[data-testid=tr-keep]'), 'keep';
  }
  return 'wait';
}
async function play(pages, label, { until = 'end', seconds = 500 } = {}) {
  const t0 = Date.now();
  let at = Date.now(), text = '';
  for (const k of Object.keys(count)) delete count[k];
  while (Date.now() - t0 < seconds * 1000) {
    for (const p of pages) {
      const k = await step(p).catch((e) => {
        if (/Timeout/.test(e.message)) return 'retry'; // the table moved under the tap
        throw e;
      });
      if (k !== 'wait') count[k] = (count[k] ?? 0) + 1;
    }
    if (count.end || (typeof until === 'number' && (count.keep ?? 0) >= until)) break;
    const now = await pages[0].evaluate(() => document.querySelector('.tr')?.innerText + [...document.querySelectorAll('.tr-die')].map((d) => d.dataset.value).join(''));
    if (now !== text) (text = now), (at = Date.now());
    if (Date.now() - at > 30000) {
      for (const p of pages) await p.screenshot({ path: `${OUT}/${p.label}-stuck.png` });
      throw new Error(`trento ${label}: nothing moved for 30 seconds`);
    }
    await pages[0].waitForTimeout(100);
  }
  console.log(`trento ${label}:`, JSON.stringify(count));
  if (until === 'end' && !count.end) throw new Error(`trento ${label}: the game did not finish`);
}

const only = process.env.ONLY;
if (!only || only === 'pc') {
  const pc = await open({ width: 1440, height: 900 }, false, 'pc');
  const phone = await open({ width: 390, height: 844 }, true, 'phone');
  const code = await host(pc, 1, /^20 \(/);
  await phone.fill('[data-testid=code]', code);
  await phone.click('[data-testid=join]');
  await phone.waitForSelector('[data-testid=room-code]', { timeout: 30000 });
  await shot(pc, 'lobby');
  await pc.click('[data-testid=start]');
  await Promise.all([pc, phone].map((p) => p.waitForSelector('.tr', { timeout: 15000 })));
  await play([pc, phone], 'pc + phone + robot');
  // the results wait for the loser to leave the table
  await phone.waitForSelector('[data-testid=end]', { timeout: 20000 });
  await shot(phone, 'end', 500);
}
if (!only || only === 'rounds') {
  // Most points after 5 rounds: two devices, the best dice kept with the button, the right winner, the same options after
  // a replay and at the next table.
  const a = await open({ width: 360, height: 780 }, true, 'rounds-host');
  const b = await open({ width: 390, height: 844 }, true, 'rounds-friend');
  const code = await host(a, 0, /^(5 tours|5 rounds)/, /^50 \(/);
  await b.fill('[data-testid=code]', code);
  await b.click('[data-testid=join]');
  await a.click('[data-testid=start]');
  await Promise.all([a, b].map((p) => p.waitForSelector('.tr', { timeout: 15000 })));
  useBest = true;
  await play([a, b], 'two phones, 5 rounds');
  for (const p of [a, b]) {
    await p.waitForSelector('[data-testid=standings]', { timeout: 20000 });
    const points = await p.evaluate(() => [...document.querySelectorAll('[data-testid=standings] b')].map((x) => +x.textContent));
    const round = await p.evaluate(() => document.querySelector('.tr-round')?.textContent);
    console.log('result', p.label, points, round);
    if (!(points.length === 2 && points[0] >= points[1])) errors.push(`${p.label}: the most points did not win (${points})`);
    if (points[1] > 0 && !/5\D+5/.test(round)) errors.push(`${p.label}: ended early (${round})`);
  }
  await shot(a, 'end', 500);
  const on = () => a.evaluate(() => [...document.querySelectorAll('.opt .chip.is-on')].map((c) => c.textContent).join('|'));
  await a.click('[data-testid=again]');
  await a.waitForSelector('.opt');
  const again = await on();
  if (!/^5 (tours|rounds).*50/.test(again)) errors.push(`replay lost the options: ${again}`);
  await a.goto(URL);
  await a.click('[data-testid=create-trento]');
  await a.waitForSelector('.opt');
  if ((await on()) !== again) errors.push(`the next table lost the options: ${await on()}`);
}
if (!only || only === 'tablet') {
  const tab = await open({ width: 820, height: 1180 }, true, 'tablet');
  await host(tab, 9, /^(5 tours|5 rounds)/);
  await tab.click('[data-testid=start]');
  await tab.waitForSelector('.tr', { timeout: 15000 });
  await play([tab], 'tablet, 10 players', { until: Number(process.env.TURNS || 4) });
  await shot(tab, 'later', 900);
}
if (only === 'small') {
  const s = await open({ width: 360, height: 640 }, true, 'small');
  await host(s, Number(process.env.BOTS || 9));
  await s.click('[data-testid=start]');
  await s.waitForSelector('.tr', { timeout: 15000 });
  await play([s], 'small phone', { until: 4 });
  await shot(s, 'later', 900);
}
if (only === 'exit') {
  const p = await open({ width: 1280, height: 800 }, false, 'solo', true);
  await host(p, 1, /^20 \(/);
  await p.click('[data-testid=start]');
  await p.waitForSelector('.tr', { timeout: 15000 });
  await play([p], 'duel with real 3D');
  await p.waitForSelector('.tr-exit-stage canvas', { timeout: 60000 });
  await p.waitForSelector('[data-testid=podium]', { timeout: 90000 });
}
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
