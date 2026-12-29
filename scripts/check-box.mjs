// Live check: our TV app's page (?tvbox) and the phones. The TV shows its number; a phone types it and its table appears; the phone remembers the
// TV; "stop", the remote's Back and a closed table bring the number back; a wrong number is explained; a guest can send the table too.
// LANG_UI=fr|en · SIZE=1920x1080 (the TV) · PHONE=390x844 · SCALE=1. Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/box';
const LANG = process.env.LANG_UI || 'fr';
const [W, H] = (process.env.SIZE || '1920x1080').split('x').map(Number);
const [PW, PH] = (process.env.PHONE || '390x844').split('x').map(Number);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const id = (x) => `[data-testid=${x}]`;
const scale = Number(process.env.SCALE || 1);
const mk = async (who, o) => {
  // the TV speaks the other language, until a phone sends it a table
  const ctx = await browser.newContext({ deviceScaleFactor: scale, ...o });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  return p;
};
const phoneSize = { viewport: { width: PW, height: PH }, isMobile: PW < 900, hasTouch: PW < 900, locale: LANG + '-CA' };
const tv = await mk('tv', { viewport: { width: W, height: H }, locale: (LANG === 'fr' ? 'en' : 'fr') + '-CA' });
const p = await mk('phone', phoneSize);
const fits = async (page, what) => {
  const bad = await page.evaluate(() => {
    const out = [], e = document.documentElement;
    if (e.scrollWidth > innerWidth + 1) out.push(`page ${e.scrollWidth}px wide on ${innerWidth}`);
    for (const x of document.querySelectorAll('.box, .box *, .tv-modal *')) {
      const r = x.getBoundingClientRect();
      if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.push(`${x.className || x.tagName} sticks out`);
      if (x.closest('.box') && r.bottom > innerHeight + 1) out.push(`${x.className || x.tagName} below the screen`);
    }
    return out.slice(0, 4);
  });
  for (const b of bad) errors.push(`${what}: ${b}`);
};
const waiting = () => tv.locator('.box-line[data-up]').waitFor();
const shown = () => tv.frameLocator('iframe').locator(id('tv-lobby')).waitFor();
const closeModal = (q) => q.locator(id('tv-modal')).getByRole('button', { name: /^(Fermer|Close)$/ }).click();

await tv.goto(URL + 'tv/index.html');
await waiting();
const number = (await tv.locator(id('box-number')).innerText()).replace(/\D/g, '');
if (!/^\d{6}$/.test(number)) errors.push('no number: ' + number);
await fits(tv, 'tv number');
await tv.screenshot({ path: `${OUT}/tv-number.png` });

await p.goto(URL);
await p.fill(id('name'), 'Martin');
await p.click(id('create-greedy'));
const code = (await p.locator(id('room-code')).innerText()).replace(/[^A-Z0-9]/g, '');
await p.click(id('tv'));
await p.waitForTimeout(500);
await fits(p, 'phone, first time');
await p.screenshot({ path: `${OUT}/phone-first.png` });
await p.click(id('tv-get'));
await fits(p, 'phone, how to');
await p.screenshot({ path: `${OUT}/phone-how.png` });
await p.click(id('tv-get'));
await p.fill(id('tv-number'), number === '111111' ? '222222' : '111111');
await p.click(id('tv-send'));
await p.locator('.tv-warn').waitFor();
await p.screenshot({ path: `${OUT}/phone-absent.png` });
await p.fill(id('tv-number'), number);
await p.click(id('tv-send'));
await p.locator(id('tv-stop')).waitFor();
await shown();
console.log('the number brings the table to the TV');
const said = await tv.frameLocator('iframe').locator('.tv-name').innerText();
if (/game|play/i.test(said) === (LANG === 'fr')) errors.push('TV does not speak the phone’s language: ' + said);
await tv.waitForTimeout(1500);
await tv.screenshot({ path: `${OUT}/tv-table.png` });
await p.screenshot({ path: `${OUT}/phone-on.png` });

await p.click(id('tv-stop'));
await waiting();
await p.click(id('tv'));
await p.locator(id('tv-box-' + number)).waitFor();
await p.waitForTimeout(500);
await p.screenshot({ path: `${OUT}/phone-again.png` });
await p.click(id('tv-box-' + number));
await shown();
await closeModal(p);
console.log('stop, then again with one tap');

await tv.goBack();
await waiting();
console.log('the remote’s Back button returns to the number');

const g = await mk('guest', phoneSize);
await g.goto(`${URL}?t=${code}`);
await g.fill(id('name'), 'Lea');
await g.click(id('join'));
await g.click(id('tv'));
await g.fill(id('tv-number'), number);
await g.click(id('tv-send'));
await shown();
await closeModal(g);
console.log('a guest can send the table');

await tv.reload(); // the page starts again (little memory, new version)
await waiting();
if ((await tv.locator(id('box-number')).innerText()).replace(/\D/g, '') !== number) errors.push('the number changed after a restart');
await p.click(id('tv'));
if (await p.locator(id('tv-stop')).isVisible()) await p.click(id('tv-stop')), await p.click(id('tv'));
await p.click(id('tv-box-' + number));
await shown();
await closeModal(p);

await p.click(id('back'));
await p.click(id('confirm-leave'));
await tv.frameLocator('iframe').locator('.tv-plain').waitFor();
await waiting();
console.log('a closed table brings the number back');

await browser.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('TV app page check passed');
