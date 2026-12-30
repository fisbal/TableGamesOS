// Live check of the invitation, /play/ (src/invite): it fits every screen in both languages, sitting down picks a character that the game then opens with,
// a signed link brings the person who invites to the table, and the picture for messages is there. ONLY=phone,small,... · SCALE=2 · ENGINE=webkit (on a Mac). Needs only the built site.
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';

const URL_ = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/invite';
fs.mkdirSync(OUT, { recursive: true });
const apple = process.env.ENGINE === 'webkit';
const b = apple ? await webkit.launch() : await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const id = (x) => `[data-testid=${x}]`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const SIZES = {
  phone: [390, 844, 'fr', IPHONE],
  android: [412, 780, 'en'],
  small: [320, 568, 'fr'],
  side: [844, 390, 'fr'],
  tablet: [820, 1180, 'en'],
  pc: [1440, 860, 'fr'],
};
const only = process.env.ONLY?.split(',');
// every screen at the same time
await Promise.all(Object.entries(SIZES).map(async ([name, [width, height, lang, userAgent]]) => {
  if (only && !only.includes(name)) return;
  const touch = name !== 'pc';
  const ctx = await b.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: lang + '-CA', deviceScaleFactor: Number(process.env.SCALE || 1), ...(userAgent ? { userAgent } : {}) });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('response', (r) => r.status() >= 400 && errors.push(`${name}: ${r.status()} ${r.url()}`));
  const shot = (n) => p.screenshot({ path: `${OUT}/${name}-${n}.png` });
  const fits = async (what) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${what} fits the width`);
  const seen = async (what, sel) => {
    const r = await p.locator(sel).boundingBox();
    ok(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1, `${name}: ${what} is on the first screen`);
  };
  await p.goto(URL_ + 'play/');
  await p.locator('body[data-ready]').waitFor();
  await p.waitForTimeout(1900);
  await fits('the invitation');
  await seen('the free seat', id('seat'));
  await seen('Play', id('play'));
  ok(await p.evaluate(() => [...document.querySelectorAll('.btn, .title, .lead, .tiles span')].every((e) => e.scrollWidth <= e.clientWidth + 1)), name + ': no cut words');
  await shot('1-open');
  // sit down
  await p.locator(id('seat')).click({ force: true });
  await p.locator('.seat-me.is-taken:not(.is-turning)').waitFor();
  const who = await p.evaluate(() => localStorage.getItem('tgos.avatar'));
  ok(!!who && (await p.locator(id('title')).innerText()).length > 8, `${name}: a character is yours (${who})`);
  await p.waitForTimeout(900);
  await fits('sitting');
  await shot('2-sat');
  await p.locator('.more').scrollIntoViewIfNeeded();
  await p.evaluate(() => scrollTo(0, 1e5));
  await p.waitForTimeout(500);
  await fits('the games');
  await shot('3-games');
  ok((await p.locator('.tiles .soon').innerText()).length > 5, name + ': more games are coming');
  // the two windows
  await p.evaluate(() => scrollTo(0, 0));
  await p.locator(id('send')).click();
  await p.locator(id('sign')).fill('Mamie Lucie');
  await p.locator('.qr svg').waitFor();
  await p.waitForTimeout(400);
  const signed = await p.locator('.qr').getAttribute('data-url');
  ok(signed === `https://fisbal.github.io/TableGamesOS/play/?from=Mamie%20Lucie&who=${who}`, `${name}: signed link ${signed}`);
  await shot('4-send');
  await p.locator('[data-testid=send-box] .btn').last().click();
  if (userAgent) {
    await p.locator(id('keep')).click();
    await p.waitForTimeout(400);
    await shot('5-keep');
    ok(await p.locator('.steps li').first().innerText().then((s) => /Safari/.test(s)), name + ': the steps for an iPhone');
    await p.locator('[data-testid=keep-box] .btn').last().click();
  }
  // the game opens with this character
  await p.locator(id('play')).click();
  await p.locator(id('name')).waitFor();
  ok((await p.evaluate(() => localStorage.getItem('tgos.avatar'))) === who, name + ': the game keeps the character');
  await ctx.close();

  // the other side of a signed link
  const c2 = await b.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: (lang === 'fr' ? 'en' : 'fr') + '-CA', deviceScaleFactor: Number(process.env.SCALE || 1), ...(userAgent ? { userAgent } : {}) });
  const q = await c2.newPage();
  q.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await q.goto(URL_ + 'play/' + new URL(signed).search);
  await q.locator('.bubble').waitFor();
  await q.waitForTimeout(500);
  ok((await q.locator('.kicker').innerText()).includes('Mamie Lucie') && (await q.locator('.seat-name').innerText()) === 'Mamie Lucie', name + ': Mamie Lucie invites');
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': the signed invitation fits the width');
  const cta = await q.locator(id('play')).boundingBox();
  ok(cta.y + cta.height <= height + 1, name + ': Play is on the first screen, signed too');
  await q.screenshot({ path: `${OUT}/${name}-6-signed.png` });
  // the link of a table: name and seat on the first screen
  await q.goto(URL_ + 'play/?t=ABCDE&from=Mamie%20Lucie&who=regina');
  await q.locator('body[data-ready]').waitFor();
  await q.waitForTimeout(2600);
  for (const x of ['name', 'sit']) {
    const r = await q.locator(id(x)).boundingBox();
    ok(r && r.y + r.height <= height + 1 && r.x >= 0 && r.x + r.width <= width, `${name}: ${x} is on the first screen of a table's link`);
  }
  ok((await q.locator('.free').innerText()).includes('ABCDE') && (await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), name + ": the table's link shows the code and fits");
  await q.screenshot({ path: `${OUT}/${name}-7-table.png` });
  // somebody who has the app, or the icon on an iPhone: the code, copied and explained
  if (!apple) await c2.grantPermissions(['clipboard-read', 'clipboard-write']);
  await q.locator(id('app')).click();
  await q.waitForTimeout(400);
  await q.screenshot({ path: `${OUT}/${name}-8-app.png` });
  ok(await q.evaluate(() => [...document.querySelectorAll('.btn')].every((e) => e.scrollWidth <= e.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth), name + ': the way in for the app is whole');
  await q.locator(id('copy-code')).click();
  if (!apple) ok((await q.evaluate(() => navigator.clipboard.readText())) === 'ABCDE', name + ': the code is copied');
  await q.locator('[data-testid=app-box] .btn').last().click();
  ok(await q.locator(id('sit')).isVisible(), name + ': and back to the table');
  await c2.close();
}));
// what a message shows
const r = await b.newContext().then((c) => c.request);
const html = await (await r.get(URL_ + 'play/')).text();
const og = /og:image" content="https:\/\/fisbal\.github\.io\/TableGamesOS\/([^"]+)"/.exec(html)?.[1];
const pic = await r.get(URL_ + og);
const size = (await pic.body()).length;
ok(pic.ok() && /jpeg/.test(pic.headers()['content-type']) && size < 300000, `the picture for messages, ${Math.round(size / 1024)} KB`);
await b.close();
if (errors.length) {
  console.error(errors);
  process.exit(1);
}
