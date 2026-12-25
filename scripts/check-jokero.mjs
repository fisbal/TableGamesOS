// Live check: Jokero. A phone joins a PC table (two people + a robot), then robots at a tablet (10 players).
// Plays real turns through the UI: the Hint button chooses, then the matching button is tapped.
// Run with: node scripts/check-jokero.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/jokero';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const STEP_MS = 8000;

async function open(viewport, mobile, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(STEP_MS);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', name);
  p.label = name;
  p.shots = new Set();
  return p;
}
async function host(p, robots, goalRe) {
  await p.click('[data-testid=create-jokero]');
  const code = (await p.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).replace(/[^A-Z0-9]/g, '');
  for (let i = 0; i < robots; i++) await p.click('[data-testid=add-bot]');
  await p.getByRole('button', { name: goalRe }).click();
  return code;
}
const shot = async (p, name) => {
  if (p.shots.has(name)) return;
  p.shots.add(name);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${OUT}/${p.label}-${name}.png` });
  // nothing may stick out sideways
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 1) errors.push(`${p.label} ${name}: page is ${over}px too wide`);
};
const has = (p, id) => p.locator(`[data-testid=${id}]`).count();

/** One step for this player if there is something to do. */
async function step(p) {
  if (await p.locator('[data-over]').count()) return 'end';
  if (await has(p, 'coach')) {
    await shot(p, 'coach');
    await p.click('[data-testid=coach-next]');
    return 'ui';
  }
  if (await has(p, 'summary')) {
    await shot(p, 'summary');
    await p.click('[data-testid=summary-ok]');
    return 'ui';
  }
  if (!(await has(p, 'jhint'))) return 'wait';
  const seen = await p.locator('.jk').innerText();
  await p.click('[data-testid=jhint]', { timeout: 5000 });
  await p.waitForTimeout(80);
  const target = async () => {
    if (await p.locator('.jk-pile.is-tip').count()) return ['draw', '.jk-pile.is-tip'];
    if (await has(p, 'jlay')) return ['lay', '[data-testid=jlay]'];
    if (await has(p, 'jset')) return ['set', '[data-testid=jset]'];
    if (await p.locator('.jk-meld.is-hot').count()) return ['add', '.jk-meld.is-hot'];
    if (await has(p, 'jdiscard')) return ['discard', '[data-testid=jdiscard]:not([disabled])'];
    if (await has(p, 'jtrade')) return ['trade', '[data-testid=jtrade]'];
    return ['none', null];
  };
  const [kind, sel] = await target();
  await shot(p, kind);
  if (!sel) return 'wait';
  // clear of the sticky top bar
  await p.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await p.locator(sel).first().click({ timeout: 5000 });
  await p.waitForFunction((t) => document.querySelector('[data-over]') || document.querySelector('.jk')?.innerText !== t, seen, { timeout: 10000 });
  return kind;
}
async function play(pages, label, { until = 'end', seconds = 240 } = {}) {
  const t0 = Date.now();
  let at = Date.now();
  let text = '';
  const count = {};
  while (Date.now() - t0 < seconds * 1000) {
    for (const p of pages) {
      const k = await step(p).catch((e) => {
        if (/Timeout/.test(e.message)) return 'retry'; // the table moved under the tap
        throw e;
      });
      if (k !== 'wait') count[k] = (count[k] ?? 0) + 1;
    }
    if (count.end && until === 'end') break;
    if (typeof until === 'number' && (count.discard ?? 0) >= until) break;
    const now = await pages[0].locator('.jk').innerText();
    if (now !== text) (text = now), (at = Date.now());
    if (Date.now() - at > 30000) throw new Error(`jokero ${label}: nothing moved for 30 seconds`);
    await pages[0].waitForTimeout(120);
  }
  console.log(`jokero ${label}:`, JSON.stringify(count));
  if (until === 'end' && !count.end) throw new Error(`jokero ${label}: the game did not finish`);
}

const only = process.env.ONLY;
if (!only || only === 'pc') {
  const pc = await open({ width: 1440, height: 900 }, false, 'pc');
  const phone = await open({ width: 390, height: 844 }, true, 'phone');
  const code = await host(pc, 1, /^3 ?:/);
  await phone.fill('[data-testid=code]', code);
  await phone.click('[data-testid=join]');
  await phone.waitForSelector('[data-testid=room-code]', { timeout: 30000 });
  await shot(pc, 'lobby');
  await pc.click('[data-testid=start]');
  await Promise.all([pc, phone].map((p) => p.waitForSelector('.jk', { timeout: 15000 })));
  await play([pc, phone], 'pc + phone + robot');
  await phone.waitForSelector('[data-testid=end]', { timeout: 10000 });
  await shot(phone, 'end');
}
if (!only || only === 'tablet') {
  const tab = await open({ width: 820, height: 1180 }, true, 'tablet');
  await host(tab, 9, /^7 ?:/);
  await tab.click('[data-testid=start]');
  await tab.waitForSelector('.jk', { timeout: 15000 });
  await play([tab], 'tablet, 10 players', { until: 2 });
  await shot(tab, 'later');
}
if (only === 'small') {
  const s = await open({ width: 360, height: 640 }, true, 'small');
  await host(s, Number(process.env.BOTS || 5), /^3 ?:/);
  await s.click('[data-testid=start]');
  await s.waitForSelector('.jk', { timeout: 15000 });
  await play([s], 'small phone', { until: 3 });
  await shot(s, 'later');
}
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
