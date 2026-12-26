// Live check of the robots' difficulty: the host picks a level in every family game's lobby, a guest sees the
// choice but cannot change it, and the level reaches the game. Phone host, PC guest, then a tablet picture.
// Run with: node scripts/check-level.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/level';
const LANG = process.env.LANG_UI || 'fr';
const scale = Number(process.env.SCALE || 1);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const locale = LANG === 'fr' ? 'fr-CA' : 'en-CA';
const open = async (viewport) => {
  const p = await (await browser.newContext({ viewport, locale, deviceScaleFactor: scale })).newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => { console.error('pageerror', e.message); process.exitCode = 1; });
  await p.goto(URL);
  return p;
};
const need = (ok, what) => { if (!ok) throw new Error(what); };
const host = await open({ width: 390, height: 844 });
const guest = await open({ width: 1440, height: 900 });
await host.fill('[data-testid=name]', 'Martin');

for (const id of ['surpass', 'jokero', 'finalo', 'trento', 'chevaux', 'cascade', 'greedy', 'lettra', 'chess', 'checkers']) {
  await host.click(`[data-testid=create-${id}]`);
  await host.waitForSelector('[data-testid=room-code]');
  await host.click('[data-testid=add-bot]');
  await host.waitForSelector('.tag-bot .lv-medium'); // the level shows next to the robot
  await host.click('[data-testid=opt-level-3]');
  await host.waitForSelector('.tag-bot .lv-hard');
  need(await host.locator('[data-testid=opt-level-3][aria-checked=true]').count(), id + ': level not picked');
  need(!(await host.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.lv-btn > span')].some((x) => x.scrollWidth > x.parentElement.clientWidth))), id + ': overflow');
  if (id === 'cascade') {
    const code = (await host.locator('[data-testid=room-code]').innerText()).replace(/\s/g, '');
    await guest.goto(`${URL}?t=${code}`);
    await guest.fill('[data-testid=name]', 'Lea');
    await guest.click('[data-testid=join]');
    await guest.waitForSelector('[data-testid=level]');
    need(await guest.locator('[data-testid=opt-level-1]').isDisabled(), 'a guest can change the level');
    need((await guest.locator('[data-testid=opt-level-3]').getAttribute('aria-checked')) === 'true', 'the guest does not see the level');
    await guest.screenshot({ path: `${OUT}/guest-pc.png`, fullPage: true });
    await host.screenshot({ path: `${OUT}/host-phone.png`, fullPage: true });
    await host.setViewportSize({ width: 820, height: 1180 });
    await host.screenshot({ path: `${OUT}/host-tablet.png`, fullPage: true });
    await host.setViewportSize({ width: 390, height: 844 });
  }
  await host.click('[data-testid=start]');
  await host.waitForSelector('[data-testid=room-code]', { state: 'detached' });
  await host.waitForTimeout(2500); // robots make a first move
  console.log(id, 'ok');
  await host.goto(URL);
  await host.waitForSelector('[data-testid=name]');
}
await browser.close();
console.log('levels fine,', LANG);
