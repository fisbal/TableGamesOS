// Live check of the winners' show. PC: a chess game lost to a robot, the whole show, watch again, see the board, play again.
// Phone and tablet: a one-player win. Run like check-chess.mjs. LANG_UI, ONLY=pc|phone|tablet, SHOTS.
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/podium';
const LANG = process.env.LANG_UI || 'fr';
const only = process.env.ONLY;
// machines without a graphics chip draw the first picture very slowly
const SLOW = 90000;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const problems = [];
const must = (ok, what) => ok || problems.push(what);

async function open(viewport, mobile, reducedMotion = 'no-preference') {
  const ctx = await browser.newContext({ viewport, reducedMotion, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(SLOW);
  p.on('pageerror', (e) => problems.push(e.message));
  // Martin's TV, 2026-12-30: the picture stopped when the cup went up, because shaders and shapes were made at that moment
  await p.addInitScript(() => {
    const G = WebGL2RenderingContext.prototype;
    window.lateWork = [];
    for (const n of ['linkProgram', 'bufferData']) {
      const real = G[n];
      G[n] = function (...a) {
        const s = document.querySelector('.pod-stage')?.show;
        if (s?.ready && s.time > s.T.raise - 0.5 && s.renderer.getContext() === this) window.lateWork.push(`${n} at ${s.time.toFixed(1)} s`);
        return real.apply(this, a);
      };
    }
  });
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  return p;
}
/** Nothing in the results may be cut off or lie outside the screen, and the main button is in sight. */
async function fits(p, what) {
  await p.waitForTimeout(900);
  const bad = await p.evaluate(() => {
    const m = document.querySelector('[data-testid=end]');
    const r = m.getBoundingClientRect();
    const b = m.querySelector('[data-testid=again]').getBoundingClientRect();
    return [r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.top < 0, b.bottom > r.bottom + 1 || b.top < r.top, m.scrollWidth > m.clientWidth + 1, document.documentElement.scrollWidth > innerWidth];
  });
  must(!bad.some(Boolean), `${what}: the results do not fit (${bad})`);
}

async function chess() {
  const p = await open({ width: 1440, height: 900 }, false);
  await p.fill('[data-testid=name]', 'Martin');
  await p.click('[data-testid=create-chess]');
  await p.click('[data-testid=add-bot]', { timeout: 15000 });
  await p.click('[data-testid=start]');
  await p.waitForFunction(() => !!document.querySelector('[data-testid=board3d]')?.board3d);
  await p.click('[data-testid=resign]');
  await p.click('[data-testid=resign-yes]').catch(() => {});
  await p.waitForSelector('[data-testid=podium]', { timeout: SLOW });
  must(!(await p.locator('[data-testid=end]').count()), 'the results came before the show');
  await p.waitForSelector('.pod-cap.is-2', { timeout: SLOW });
  must((await p.locator('.pod-name').innerText()).includes('Martin'), 'the loser gets the silver medal');
  await p.screenshot({ path: `${OUT}/pc-medal.png` });
  await p.waitForSelector('.pod-cap.is-1 .pod-name', { timeout: SLOW });
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${OUT}/pc-cup.png` });
  await p.waitForSelector('[data-testid=end]', { timeout: SLOW });
  await fits(p, 'pc');
  const late = await p.evaluate(() => window.lateWork);
  must(!late.length, `made while the cup goes up: ${late.slice(0, 5)}`);
  await p.screenshot({ path: `${OUT}/pc-results.png` });
  await p.click('[data-testid=pod-replay]');
  await p.waitForSelector('.pod-stage canvas');
  await p.waitForFunction(() => document.querySelector('.pod-stage').show);
  await p.click('[data-testid=pod-skip]');
  await p.click('[data-testid=peek]');
  must(!(await p.locator('[data-testid=podium]').count()), 'the board can be seen again');
  await p.click('.end-chip');
  await p.waitForSelector('[data-testid=end]', { timeout: SLOW });
  await p.click('[data-testid=again]');
  await p.waitForSelector('[data-testid=podium]', { state: 'detached', timeout: SLOW });
  console.log('chess: show, replay, board, new game');
}

async function solo(label, viewport, reduced) {
  const p = await open(viewport, true, reduced);
  await p.locator('[data-testid=name]').pressSequentially('Grand-maman Lucie');
  // a name longer than the cup allows is cut while typing, and the page says why
  must((await p.inputValue('[data-testid=name]')).length <= 14 && (await p.locator('[data-testid=name-max]').isVisible()), 'the name must fit on the cup');
  await p.screenshot({ path: `${OUT}/${label}-name.png` });
  await p.click('[data-testid=show-solo]');
  await p.click('[data-testid=solo-mahjong]');
  await p.waitForSelector('.solo-tools');
  await p.click('[data-testid=tool-new]');
  await p.click('[data-testid=opt-size-easy]');
  await p.click('[data-testid=new-deal]');
  await p.waitForTimeout(700);
  for (let i = 0; i < 120 && !(await p.locator('[data-over]').count()); i++) {
    if (await p.locator('.stool.is-glow').count()) await p.click('[data-testid=tool-shuffle]');
    await p.click('[data-testid=tool-hint]', { timeout: 1500 }).catch(() => {});
    for (const el of await p.locator('.mj.is-hint').all()) {
      const b = await el.boundingBox().catch(() => null);
      if (b) await p.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.4);
    }
  }
  await p.waitForSelector('[data-testid=podium]', { timeout: SLOW });
  await p.waitForSelector('[data-testid=end]', { timeout: SLOW });
  await fits(p, label);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${OUT}/${label}-results.png` });
  console.log(`${label}: solo win`);
}

const jobs = { pc: chess, phone: () => solo('phone', { width: 360, height: 640 }), tablet: () => solo('tablet', { width: 820, height: 1180 }, 'reduce') };
for (const [k, f] of Object.entries(jobs)) if (!only || only === k) await f();
await browser.close();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
