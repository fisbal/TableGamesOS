// Live check of joining and leaving: a guest sits down with the link of the table (/play/?t=CODE), the host copies the code, a guest pastes the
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

// the link: a character, a name, and the seat, without any code to type
await pc.click('[data-testid=invite]');
const link = await pc.evaluate(() => navigator.clipboard.readText());
ok(link.endsWith(`/play/?t=${code}&from=Martin&who=${await pc.evaluate(() => localStorage.getItem('tgos.avatar'))}`), 'the invite button gives the link of this table ' + link);
const friend = await mk('friend', { width: 390, height: 780 }, true);
await friend.goto(link);
await friend.waitForSelector('body[data-ready]');
await friend.waitForTimeout(1900);
await shot(friend, 'link');
await friend.click('[data-testid=sit]');
ok((await friend.locator('[data-testid=missing]').innerText()).length > 5, 'without a name, the page asks for it');
await friend.click('[data-testid=seat]', { force: true });
await friend.waitForSelector('.seat-me.is-taken:not(.is-turning)');
const chosen = await friend.evaluate(() => localStorage.getItem('tgos.avatar'));
await friend.fill('[data-testid=name]', 'Rosalie');
await friend.waitForTimeout(300);
await shot(friend, 'link-named');
await friend.click('[data-testid=sit]');
await friend.waitForSelector('[data-testid=seats]', { timeout: 30000 });
await pc.waitForFunction(() => /Rosalie/.test(document.querySelector('[data-testid=seats]').textContent), null, { timeout: 15000 });
ok((await friend.evaluate(() => localStorage.getItem('tgos.avatar'))) === chosen && !/sit/.test(friend.url()), 'the link seats Rosalie at the table, with the character chosen');
await friend.reload();
await friend.waitForSelector('[data-testid=seats]', { timeout: 30000 });
ok((await friend.locator('.seat:not(.seat-empty)').count()) === 2, 'a reload keeps the same seat');
// the link of a table that is closed says so, on the home screen
const lost = await mk('lost', { width: 390, height: 780 }, true);
await lost.goto(link.replace(code, 'ZZZZZ'));
await lost.fill('[data-testid=name]', 'Zoe');
await lost.click('[data-testid=sit]');
await lost.waitForSelector('.notice[role=alert]', { timeout: 40000 });
await shot(lost, 'link-closed');
ok(true, 'a table that is closed says so');
await friend.click('.topbar [data-testid=back]');
await friend.waitForSelector('[data-testid=create-surpass]');
await pc.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 1, null, { timeout: 15000 });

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

// The installed Android app opened by the link: the shell hands over the code (LinkBridge.java in the hub), here a stand-in for it.
const app = await mk('app', { width: 360, height: 740 }, true);
await app.addInitScript(() => {
  window.sent = sessionStorage.getItem('sent') ?? '';
  window.MBLink = { take: () => [window.sent, (window.sent = '')][0] };
});
const tap = (c) => app.evaluate((x) => ((window.sent = x), window.MBLinkTake()), c);
await app.goto(URL);
await app.waitForSelector('[data-testid=code]');
await app.evaluate(() => localStorage.removeItem('tgos.name'));
await tap(code);
await app.waitForURL(/t=/);
ok((await app.inputValue('[data-testid=code]')) === code, 'app, first time: the link fills in the code and asks the name');
await app.fill('[data-testid=name]', 'Aline');
await app.click('[data-testid=join]');
await app.waitForSelector('[data-testid=seats]', { timeout: 30000 });
await tap(code);
ok(!(await app.locator('[data-testid=move-go]').count()), 'app: the link of the table where they sit changes nothing');
await tap('ZZZZZ');
await app.waitForSelector('[data-testid=move-go]');
await shot(app, 'link-move');
await app.click('[data-testid=move-stay]');
ok(await app.locator('[data-testid=seats]').isVisible(), 'app: the link of another table asks first, and staying is possible');
await app.click('.topbar [data-testid=back]');
await app.waitForSelector('[data-testid=create-surpass]');
await tap(code);
await app.waitForSelector('[data-testid=seats]', { timeout: 30000 });
ok(true, 'app: with a name, one tap on the link sits down');
await app.click('.topbar [data-testid=back]');
await app.waitForSelector('[data-testid=create-surpass]');
await app.close();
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
