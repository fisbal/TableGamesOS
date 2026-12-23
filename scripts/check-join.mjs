// Live check of joining and leaving: the host copies the code, a guest pastes the
// whole invite message on the home screen and joins, the phone's back gesture
// leaves the lobby, and the ← button in a game asks before leaving.
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
let browser;
try {
  browser = await chromium.launch();
} catch {
  browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
}
const origin = new globalThis.URL(URL).origin;
const mk = async (name, viewport, mobile) => {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  // RELAY_ONLY=1: links may only go through the TURN relay (proves the relay works).
  if (process.env.RELAY_ONLY) await ctx.addInitScript(() => localStorage.setItem('tgos.relay', 'only'));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message));
  page.label = name;
  page.setDefaultTimeout(10000);
  return page;
};
const ok = (c, m) => {
  if (!c) {
    console.error('FAIL', m);
    process.exit(1);
  }
  console.log('ok', m);
};
const shot = async (p, n) => { await p.waitForTimeout(400); return p.screenshot({ path: `${OUT}/join-${n}-${p.label}-${LANG}.png` }); };

const pc = await mk('pc', { width: 1440, height: 900 }, false);
const phone = await mk('phone', { width: 390, height: 844 }, true);
const tablet = await mk('tablet', { width: 820, height: 1180 }, true);

await pc.goto(URL);
await pc.fill('[data-testid=name]', 'Martin');
await pc.click('[data-testid=create-surpass]');
const code = (await pc.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).replace(/\s/g, '');
await pc.click('[data-testid=copy]');
const clip = await pc.evaluate(() => navigator.clipboard.readText());
ok(clip === code, `copy button copies the code only (${clip})`);
await shot(pc, 'lobby');

for (const [p, n] of [[phone, 'Lucie'], [tablet, 'Jean']]) {
  await p.goto(URL);
  const msg = LANG === 'fr' ? `Rejoins ma table sur Table Games OS ! Code : ${code}\nOuvre l’app… https://fisbal.github.io/TableGamesOS/?t=${code}` : `Join my table! Code: ${code} https://x.y/?t=${code}`;
  await p.evaluate((m) => navigator.clipboard.writeText(m), msg);
  await p.fill('[data-testid=name]', n);
  await p.click('[data-testid=paste]');
  await p.waitForTimeout(300);
  const got = await p.inputValue('[data-testid=code]');
  console.log('pasted', got);
  ok(got === code, `${p.label}: paste fills the code from the invite message`);
  await shot(p, 'home-pasted');
  await p.click('[data-testid=join]');
  await p.waitForSelector('[data-testid=seats]', { timeout: 30000 });
  await shot(p, 'lobby');
}
await pc.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 3, null, { timeout: 15000 });

// Phone back gesture in the lobby: a guest leaves straight to home.
await tablet.goBack();
await tablet.waitForSelector('[data-testid=create-surpass]', { timeout: 10000 });
ok(true, 'tablet: back gesture in the lobby returns to home');
await pc.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 2, null, { timeout: 15000 });

// Start a game, then back on the phone asks first.
await pc.click('[data-testid=start]');
await phone.waitForSelector('.felt', { timeout: 15000 });
await pc.click('.topbar [data-testid=back]');
await pc.waitForSelector('[data-testid=confirm-leave]');
await shot(pc, 'leave-ask');
await pc.click('[data-testid=stay]');
await phone.goBack();
await phone.waitForSelector('[data-testid=stay]');
await shot(phone, 'leave-ask');
await phone.click('[data-testid=stay]');
ok(await phone.locator('.felt').isVisible(), 'phone: Stay keeps you at the table');
await phone.click('.topbar [data-testid=back]');
await phone.click('[data-testid=confirm-leave]');
await phone.waitForSelector('[data-testid=create-surpass]');
ok(true, 'phone: ← then Leave returns to home');
await browser.close();
console.log(process.env.RELAY_ONLY ? 'JOIN CHECK PASSED THROUGH THE RELAY' : 'JOIN CHECK PASSED');
