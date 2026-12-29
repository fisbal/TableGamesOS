// Live check: the table on the family TV. A phone hosts against robots while a TV-sized page watches with the code; the picture must fill
// the screen, nothing may stick out, and no hand may be seen. GAMES=surpass,loto · N=players · SIZE=1920x1080 · LANG_UI=fr|en · SCALE=1
// ONLY=app: the phone feeds the TV itself, through a stand-in for the Android app's TV bridge (MBTv).
// Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/tv';
const LANG = process.env.LANG_UI || 'fr';
const [W, H] = (process.env.SIZE || '1920x1080').split('x').map(Number);
const ALL = ['surpass', 'jokero', 'finalo', 'trento', 'gribouille', 'chevaux', 'cascade', 'greedy', 'lettra', 'chess', 'checkers', 'loto'];
const MOST = { chess: 2, checkers: 2, lettra: 4 };
const N = Number(process.env.N || 4);
const app = process.env.ONLY === 'app';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const id = (x) => `[data-testid=${x}]`;

for (const game of (process.env.GAMES || (app ? 'finalo' : ALL.join())).split(',')) {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: LANG + '-CA' });
  const room = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: Number(process.env.SCALE || 1), locale: LANG + '-CA' });
  for (const c of [phone, room]) await c.addInitScript((l) => (localStorage.setItem('tgos.lang', l), localStorage.setItem('tgos.loto.coach', '1'), localStorage.setItem('tgos.lotoms', '2500')), LANG);
  if (!process.env.SHOW) for (const c of [phone, room]) await skipShow(c);
  const p = await phone.newPage(), tv = await room.newPage();
  // the empty page the TV is left on has no storage
  for (const [q, who] of [[p, 'phone'], [tv, 'tv']]) q.on('pageerror', (e) => /localStorage/.test(e.message) || errors.push(`${game} ${who}: ${e.message}`));
  p.setDefaultTimeout(15000);
  tv.setDefaultTimeout(20000);
  const call = (kind, data) => p.evaluate(([k, d]) => window.__mbTv(k, d), [kind, data]).catch(() => {});
  if (app) {
    // what TvBridge.java does
    let state = 'off';
    await p.exposeFunction('tvStart', async (code) => {
      await tv.goto(`${URL}?tv=${code || 'app'}`);
      state = 'on';
      await p.evaluate(() => (window.tvState = 'on'));
      await call('status');
    });
    await p.exposeFunction('tvSend', (json) => tv.evaluate((j) => window.__mbTvIn?.(j), json).catch(() => {}));
    await p.exposeFunction('tvChoose', async () => {
      await p.evaluate(() => (window.tvState = 'found'));
      await call('status');
    });
    await p.exposeFunction('tvStop', async () => {
      await p.evaluate(() => (window.tvState = 'found'));
      await tv.goto('about:blank');
      await call('status');
    });
    await p.addInitScript(() => {
      window.tvState = 'off';
      window.MBTv = { status: () => window.tvState, choose: () => (window.tvChoose(), true), start: (c) => window.tvStart(c), stop: () => void (window.tvState === 'on' && window.tvStop()), send: (j) => window.tvSend(j) };
    });
    await tv.exposeFunction('tvSay', (json) => call('say', json));
    await tv.addInitScript(() => (window.MBTvScreen = { say: (j) => window.tvSay(j) }));
    void state;
  }
  await p.goto(URL);
  await p.fill(id('name'), 'Martin');
  await p.click(id('create-' + game));
  const code = (await p.locator(id('room-code')).innerText()).replace(/[^A-Z0-9]/g, '');
  const n = Math.min(N, MOST[game] ?? 10);
  for (let i = 1; i < n; i++) await p.click(id('add-bot'));
  if (app) {
    await p.click(id('tv'));
    await p.screenshot({ path: `${OUT}/phone-choose.png` });
    await p.click(id('tv-start'));
    await p.locator(id('tv-stop')).waitFor();
    await p.screenshot({ path: `${OUT}/phone-on.png` });
    await p.locator('[data-testid=tv-modal]').getByRole('button', { name: /^(Fermer|Close)$/ }).click();
  } else await tv.goto(`${URL}?tv=${code}`);
  const frame = tv.frameLocator('iframe');
  await frame.locator(id('tv-lobby')).waitFor();
  await tv.waitForTimeout(1200);
  const shot = async (name) => {
    await tv.screenshot({ path: `${OUT}/${game}${N === 4 ? '' : N}-${name}.png` });
    const f = tv.frames().find((x) => /tvframe/.test(x.url()));
    const bad = await f.evaluate(() => {
      const m = document.querySelector('.tv-main'), out = [];
      if (m?.querySelector('.tvt')) {
        // the round table (tv/table.tsx): dice and labels in the air may leave the picture, faces and what lies on the table may not
        const r = m.getBoundingClientRect(), mid = m.querySelector('.tvt-middle').getBoundingClientRect();
        const cut = (e, q = e.getBoundingClientRect()) => q.width && (q.left < r.left - 3 || q.right > r.right + 3 || q.top < r.top - 3 || q.bottom > r.bottom + 3);
        for (const e of m.querySelectorAll('.tvt-face, .tvt-plate, .tvt-beside, .tvt-middle > *, .tvt-middle > * > *')) if (cut(e)) out.push(`${e.className} is cut`);
        for (const e of m.querySelectorAll('.tvt-plate, .tvt-beside')) {
          const q = e.getBoundingClientRect();
          if (q.right > mid.left + 8 && q.left < mid.right - 8 && q.bottom > mid.top + 8) out.push(`${e.className} lies over the middle`);
        }
        return [...new Set(out)];
      }
      if (m && m.scrollHeight > m.clientHeight + 3) out.push(`table ${m.scrollHeight - m.clientHeight}px too tall`);
      if (m && m.scrollWidth > m.clientWidth + 3) out.push(`table ${m.scrollWidth - m.clientWidth}px too wide`);
      return out;
    });
    const box = await tv.locator('iframe').boundingBox();
    if (Math.abs(box.width - W) > 3 || Math.abs(box.height - H) > 3) bad.push(`not full screen: ${Math.round(box.width)}x${Math.round(box.height)}`);
    for (const b of bad) errors.push(`${game} ${name}: ${b}`);
    console.log(game, name, 'drawn at', await f.evaluate(() => innerWidth + 'x' + innerHeight), bad.join('; '));
  };
  if (game === 'surpass' || app) await shot('lobby');
  await p.click(id('start'));
  await frame.locator('.tv.is-playing').waitFor();
  await tv.waitForTimeout(6000);
  await shot('start');
  // the phone's owner plays a little: a robot takes the same moves as anybody
  for (const b of ['lready', 'roll', 'chroll']) if (await p.locator(id(b)).isVisible().catch(() => false)) await p.click(id(b), { force: true, timeout: 2000 }).catch(() => {});
  await tv.waitForTimeout(Number(process.env.WAIT || 6000));
  await shot('play');
  if (app) {
    await p.click(id('people'));
    await p.click(id('tv'));
    await p.click(id('tv-stop'));
    await tv.waitForURL('about:blank');
    console.log('the TV stops when asked');
  }
  await phone.close();
  await room.close();
}
await browser.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('TV check passed');
