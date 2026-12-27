// Live multiplayer check: a host on PC, a guest on phone and one on tablet
// play a real game of Cascade over WebRTC, chat, react, and finish.
// Needs: node scripts/peer-server.mjs  and the app served at APP_URL built with
// VITE_PEER_HOST=127.0.0.1 VITE_PEER_PORT=9000 VITE_PEER_PATH=/tgos VITE_PEER_SECURE=false
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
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
const scale = Number(process.env.SCALE || 1);
const mk = async (name, viewport, mobile) => {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message));
  page.label = name;
  page.setDefaultTimeout(8000);
  return page;
};
const pc = await mk('pc', { width: 1440, height: 900 }, false);
const phone = await mk('phone', { width: 390, height: 844 }, true);
const tablet = await mk('tablet', { width: 820, height: 1180 }, true);
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}-${p.label}.png` });

await pc.goto(URL);
await shot(pc, '01-home');
await phone.goto(URL);
await shot(phone, '01-home');
await pc.fill('[data-testid=name]', 'Martin');
await pc.click('[data-testid=create-cascade]');
const code = (await pc.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).replace(/\s/g, '');
console.log('table code', code);

for (const [p, n] of [[phone, 'Lucie'], [tablet, 'Jean-Paul']]) {
  await p.goto(`${URL}?t=${code}`);
  await p.fill('[data-testid=name]', n);
  await p.click('[data-testid=join]');
  await p.waitForSelector('[data-testid=seats]', { timeout: 20000 });
}
await pc.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 3, null, { timeout: 15000 });
await pc.getByRole('button', { name: /10/ }).first().click();
await shot(pc, '02-lobby');
await shot(phone, '02-lobby');

// chat + emoji + phrase + reaction
await phone.click('[data-testid=chat-fab]');
await phone.fill('[data-testid=chat-input]', 'Bonsoir la famille ! 🎲');
await phone.click('[data-testid=chat-send]');
await pc.click('[data-testid=chat-fab]');
await pc.locator('.tool').nth(1).click();
await pc.locator('.phrases .chip').first().click();
await pc.click('[data-testid="react-🎉"]');
await tablet.waitForFunction(() => document.querySelector('.chat-unread')?.textContent === '2', null, { timeout: 10000 });
await pc.waitForTimeout(400);
await shot(pc, '03-chat');
await phone.locator('.tool').first().click();
await shot(phone, '03-chat');
await phone.locator('.emoji').nth(3).click();
await phone.click('[data-testid=chat-send]');
await phone.click('.chat-x');
await pc.click('.chat-x');

console.log('starting');
await pc.click('[data-testid=start]');
for (const p of [pc, phone, tablet]) await p.waitForSelector('.cascade', { timeout: 15000 });
await pc.waitForTimeout(500);

const pages = [pc, phone, tablet];
async function takeTurn(p) {
  // play every card the UI marks as playable, then discard
  for (let guard = 0; guard < 40; guard++) {
    if (await p.locator('[data-over]').count()) return;
    const src = p.locator('.mine .card.is-playable').first();
    if (!(await src.count())) break;
    // On a slow machine this can still be the card just played, on its way out: look again.
    if (!(await src.click({ timeout: 2000 }).then(() => true, () => false))) continue;
    const tgt = p.locator('.ladders .card.is-target').first();
    if (!(await tgt.count())) { await src.click(); break; }
    await tgt.click({ force: true });
    await p.waitForTimeout(60);
  }
  if (await p.locator('[data-over]').count()) return;
  const hand = p.locator('[data-testid^=hand-]');
  if (await hand.count()) {
    await hand.nth(Math.floor(Math.random() * (await hand.count()))).click();
    await p.click(`[data-testid=discard-${Math.floor(Math.random() * 4)}]`, { force: true });
  } else {
    await p.getByRole('button', { name: /Pass|Passer/ }).click();
  }
}
let turns = 0;
let shotMid = false;
let idle = 0;
while (turns < Number(process.env.MAX_TURNS || 600)) {
  if (await pc.locator('[data-over]').count()) break;
  let mover = null;
  for (const p of pages) if ((await p.locator('.turn-banner.is-mine').count()) > 0) mover = p;
  if (!mover) {
    if (++idle > 100) { for (const p of pages) await shot(p, 'stuck'); throw new Error('nobody can move'); }
    await pc.waitForTimeout(100);
    continue;
  }
  idle = 0;
  if (turns === 9 && !shotMid) {
    shotMid = true;
    const hand = mover.locator('[data-testid^=hand-]');
    await hand.first().click();
    for (const p of pages) await shot(p, '04-game');
    await hand.first().click();
  }
  const before = await mover.locator('[data-testid=turn-banner]').innerText();
  const t0 = Date.now();
  await takeTurn(mover);
  turns++;
  if (process.env.VERBOSE) console.log('turn', turns, mover.label, Date.now() - t0, 'ms');
  await mover.waitForFunction((b) => !document.querySelector('.turn-banner.is-mine') || document.querySelector('[data-over]'), before, { timeout: 10000 }).catch(() => {});
}
console.log('turns played', turns);
for (const p of pages) await p.waitForSelector('[data-testid=end]', { timeout: 15000 });
await pc.waitForTimeout(600);
for (const p of pages) await shot(p, '05-end');
const winner = await pc.locator('.end-title').innerText();
console.log('result:', winner);
await pc.click('[data-testid=again]');
await phone.waitForSelector('[data-testid=seats]', { timeout: 10000 });
console.log('rematch → back in lobby: OK');
await browser.close();
