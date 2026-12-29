// Live check: a round ends, the players go on, and the TV goes on with them. Nobody can press a button on the TV: no window may stay there
// (2026-12-29, Martin: the TV stood still at "Fin de la manche 1"). A phone presses whatever it can against one robot until a round has ended.
// GAMES=finalo,jokero,surpass · SECS=130 (at most, per game, side by side: with random taps a round of Finalo took 21 to 74 s). Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/', OUT = process.env.SHOTS || 'screens/tvround';
const SECS = Number(process.env.SECS || 130);
const id = (x) => `[data-testid=${x}]`;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];

async function check(game) {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-CA' });
  const room = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'fr-CA' });
  for (const c of [phone, room]) {
    await c.addInitScript((g) => (localStorage.setItem('tgos.lang', 'fr'), localStorage.setItem(`tgos.${g}.coach`, '1')), game);
    await skipShow(c);
  }
  const p = await phone.newPage(), tv = await room.newPage();
  for (const [q, who] of [[p, 'phone'], [tv, 'tv']]) q.on('pageerror', (e) => /localStorage/.test(e.message) || errors.push(`${game} ${who}: ${e.message}`));
  p.setDefaultTimeout(20000);
  await p.goto(URL);
  await p.fill(id('name'), 'Martin');
  await p.click(id('create-' + game));
  const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  while (!(await p.locator(id('start')).isEnabled().catch(() => false))) await p.click(id('add-bot')), await p.waitForTimeout(300);
  await tv.goto(`${URL}?tv=${code}`);
  const f = tv.frameLocator('iframe');
  await f.locator(id('tv-lobby')).waitFor();
  await p.click(id('start'));
  await f.locator('.tv.is-playing').waitFor();
  const t0 = Date.now();
  let seen = 0, closed = 0, since = 0, longest = 0, round = '';
  while (Date.now() - t0 < SECS * 1000 && !(closed && Date.now() - closed > 3000)) {
    await p.evaluate(() => {
      const win = [...document.querySelectorAll('.felt .modal-back')].at(-1);
      const all = [...(win ?? document).querySelectorAll(win ? 'button:enabled' : '.felt button:enabled')].filter((e) => e.offsetWidth);
      const good = all.filter((e) => /btn-gold|is-playable|is-hot|is-last|is-can/.test(e.className) || /^(shint|spass|summary-ok)$/.test(e.dataset.testid ?? ''));
      const from = !win && good.length && Math.random() < 0.85 ? good : all;
      from[Math.floor(Math.random() * from.length)]?.click();
    }).catch(() => {});
    // a very short round can end while the result of the one before is still there: each result ("Manche 1", "Manche 2") has its own time
    const title = (await f.locator(`${id('summary')} h2`).allTextContents())[0];
    if (title) {
      if (title !== round) round = title, since = Date.now(), seen++, await tv.screenshot({ path: `${OUT}/${game}-round.png` });
      longest = Math.max(longest, Date.now() - since);
      if (longest > 12000) break;
    } else if (since) closed = Date.now(), (since = 0), (round = '');
    await p.waitForTimeout(120);
  }
  await tv.screenshot({ path: `${OUT}/${game}-next.png` });
  if (!seen) errors.push(`${game}: no round ended in ${SECS} s`);
  else if (longest > 11000 || !closed) errors.push(`${game}: the end of the round stays on the TV (${longest} ms)`);
  else {
    console.log(`${game}: the end of the round was on the TV for ${(longest / 1000).toFixed(1)} s, then the next round`);
  }
  await phone.close();
  await room.close();
}
await Promise.all((process.env.GAMES || 'finalo,jokero,surpass').split(',').map((g) => check(g).catch((e) => errors.push(`${g}: ${String(e).split('\n')[0]}`))));
await browser.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('TV round check passed');
