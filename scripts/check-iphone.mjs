// Live check: an iPhone (Safari's engine) and an Android phone at the same table, in both directions. The iPhone opens the link of the QR code,
// plays with the pocket console, then has a table of its own, sent to our TV app's page with the 6-digit number. Needs a WebKit with direct
// links between players: the one of macOS (the job "iPhone with Android" in build.yml). ENGINE=chromium tries the script itself anywhere.
// RELAY_ONLY=1: every link through the relay, as between two homes that cannot reach each other. Same servers as check-play.mjs.
import { chromium, webkit, devices } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/iphone';
const LANG = process.env.LANG_UI || 'fr';
const MODEL = process.env.MODEL || 'iPhone 15';
fs.mkdirSync(OUT, { recursive: true });
const local = { executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] };
const chrome = await chromium.launch().catch(() => chromium.launch(local));
const safari = process.env.ENGINE === 'chromium' ? chrome : await webkit.launch();
const errors = [];
const id = (x) => `[data-testid=${x}]`;
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const mk = async (browser, who, o) => {
  const { defaultBrowserType, ...rest } = o;
  const ctx = await browser.newContext({ ...rest, locale: LANG + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript(([l, relay]) => {
    localStorage.setItem('tgos.lang', l);
    for (const g of ['finalo', 'trento']) localStorage.setItem(`tgos.${g}.coach`, '1');
    if (relay) localStorage.setItem('tgos.relay', 'only');
  }, [LANG, process.env.RELAY_ONLY]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  p.label = who;
  return p;
};
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
/** the page neither slides nor zooms, and nothing to press is out of reach */
const still = async (p, where) => {
  const bad = await p.evaluate(() => {
    const out = [], e = document.documentElement;
    if (e.scrollWidth > innerWidth + 1) out.push(`page ${e.scrollWidth} wide on ${innerWidth}`);
    if (visualViewport.scale > 1.01) out.push('zoomed ' + visualViewport.scale);
    const pad = document.querySelector('.pad');
    if (pad) {
      if (scrollY) out.push('scrolled ' + scrollY);
      const c = getComputedStyle(pad);
      if ((c.userSelect || c.webkitUserSelect) !== 'none') out.push('text can be selected under the thumb');
      if (c.touchAction !== 'none') out.push('the page may slide under the thumb');
      for (const b of pad.querySelectorAll('button, .pad-stick')) {
        const r = b.getBoundingClientRect();
        if (r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) out.push(`${b.dataset.testid ?? b.className} out of the screen`);
      }
      const glass = document.querySelector('.pad-glass')?.getBoundingClientRect(), board = document.querySelector('.is-lcd')?.getBoundingClientRect();
      if (!board) out.push('no picture on the console');
      else if (Math.abs(board.left - glass.left) > 3 || Math.abs(board.top - glass.top) > 3 || Math.abs(board.width - glass.width) > 4 || Math.abs(board.height - glass.height) > 4) out.push(`the picture is not on the glass: ${[board, glass].map((r) => [r.left, r.top, r.width, r.height].map(Math.round)).join(' / ')}`);
    }
    return out;
  });
  ok(!bad.length, `${p.label}, ${where}: everything in place ${bad.join(' | ')}`);
};
const join = async (p, name, code) => {
  await p.goto(`${URL}play/?t=${code}`); // what the QR code and the invitation open
  await p.locator('body[data-ready]').waitFor();
  await p.waitForTimeout(1500);
  await p.locator(id('seat')).tap({ force: true });
  await p.locator('.seat-me.is-taken:not(.is-turning)').waitFor();
  await p.fill(id('name'), name);
  await still(p, 'invitation');
  await shot(p, `0-link-${p.label}`);
  await p.click(id('sit'));
  await p.locator(id('room-code')).waitFor();
};
/** one real touch on the edge of the joystick */
const stick = async (p, d) => {
  const b = await p.locator('.pad-stick').boundingBox();
  const at = { left: [0.1, 0.5], right: [0.9, 0.5], up: [0.5, 0.1], down: [0.5, 0.9] }[d];
  await p.touchscreen.tap(b.x + b.width * at[0], b.y + b.height * at[1]);
  await p.waitForTimeout(160);
};
const pointed = (p) => p.evaluate(() => { const b = document.querySelector('.is-lcd [data-point~=at]'); return b && (b.dataset.testid ?? b.textContent); });
/** plays with the console only, and counts what was pressed */
const play = async (p, n) => {
  let done = 0;
  for (let i = 0; i < n; i++) {
    if (await p.locator('.pad.is-live').count()) {
      await stick(p, i % 3 ? 'right' : 'left');
      await p.locator(id('pad-ok')).tap();
      done++;
    }
    await p.waitForTimeout(350);
  }
  return done;
};

const android = await mk(chrome, 'android', { viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true });
const iphone = await mk(safari, 'iphone', devices[MODEL]);
const tv = await mk(chrome, 'tv', { viewport: { width: 1280, height: 720 } });
try {
  /* ---------- the Android phone has the table ---------- */
  await android.goto(URL);
  await android.fill(id('name'), 'Martin');
  await android.click(id('create-finalo'));
  let code = (await android.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await join(iphone, 'Lucie', code);
  await android.locator('.seat', { hasText: 'Lucie' }).waitFor();
  ok(true, 'the iPhone joins a table of the Android phone');
  await still(iphone, 'lobby');
  await shot(iphone, '1-lobby');
  await tv.goto(`${URL}?tv=${code}`);
  await tv.frameLocator('iframe').locator(id('tv-lobby')).waitFor();
  await android.click(id('start'));
  for (const p of [iphone, android]) if (!(await p.locator(id('pad')).isVisible().catch(() => false))) await p.locator(id('pad-on')).click({ timeout: 4000 }).catch(() => {});
  await iphone.locator(id('pad')).waitFor();
  await iphone.waitForTimeout(1200);
  await still(iphone, 'console, hand of cards');
  await shot(iphone, '2-console');
  const before = await android.locator(id('fpile')).getAttribute('data-top');
  let mine = 0;
  for (let i = 0; i < 14; i++) mine += await play(iphone, 2), await play(android, 2);
  ok(mine > 0 && (await android.locator(id('fpile')).getAttribute('data-top')) !== before, `the iPhone plays Finalo with the console (${mine} presses)`);
  await still(iphone, 'console after playing');
  await shot(iphone, '3-console-later');
  await iphone.setViewportSize({ width: 734, height: 343 }); // Safari, on its side
  await iphone.waitForTimeout(900);
  await still(iphone, 'console on its side');
  await shot(iphone, '4-console-side');
  await iphone.context().close();
  await android.context().close();

  /* ---------- the iPhone has the table, and sends it to the TV with its number ---------- */
  const host = await mk(safari, 'iphone', devices[MODEL]), guest = await mk(chrome, 'android', { viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true });
  await host.goto(URL);
  await host.fill(id('name'), 'Lucie');
  await host.click(id('create-trento'));
  code = (await host.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await join(guest, 'Martin', code);
  await host.locator('.seat', { hasText: 'Martin' }).waitFor();
  ok(true, 'the Android phone joins a table of the iPhone');
  await tv.goto(`${URL}?tvbox=1`);
  await tv.locator('.box-line[data-up]').waitFor();
  const number = (await tv.locator(id('box-number')).innerText()).replace(/\D/g, '');
  await host.click(id('tv'));
  await host.waitForTimeout(500);
  if (await host.locator(id('tv-box')).count()) await host.click(id('tv-box'));
  await shot(host, '5-tv-ways');
  if (!(await host.locator(id('tv-number')).isVisible())) await host.locator('.tv-modal details summary, .tv-modal .tv-way').first().click().catch(() => {});
  await host.fill(id('tv-number'), number);
  await still(host, 'typing the TV’s number');
  await host.click(id('tv-send'));
  await tv.frameLocator('iframe').locator(id('tv-lobby')).waitFor();
  ok(true, 'the iPhone’s table shows on the TV');
  await host.locator(id('tv-modal')).getByRole('button', { name: /^(Fermer|Close)$/ }).click();
  await host.click(id('start'));
  // the first game explains itself: a tap for each step, on both phones
  await host.waitForTimeout(700);
  for (const p of [host, guest]) for (let i = 0; i < 6 && (await p.locator(id('coach-next')).count()); i++) await p.locator(id('coach-next')).first().tap(), await p.waitForTimeout(250);
  for (const p of [host, guest]) await p.click(id('pad-on')), await p.locator(id('pad')).waitFor();
  await host.waitForTimeout(1000);
  await still(host, 'console, dice');
  const places = new Set();
  // who starts is drawn: the Android phone plays with its console too, until the iPhone has had its turns
  let turns = 0;
  for (let i = 0, end = Date.now() + 180000; turns < 14 && Date.now() < end; i++) {
    if (await host.locator('.pad.is-live').count()) {
      places.add(await pointed(host));
      await stick(host, ['right', 'down', 'right', 'up'][turns % 4]);
      if (turns++ % 3 === 2) await host.locator(id('pad-ok')).tap();
    } else if (await guest.locator('.pad.is-live').count()) {
      // the green button goes on by itself (throw, best dice, keep them); OK answers what is asked
      const green = guest.locator(id('pad-second'));
      await ((await green.isEnabled()) ? green : guest.locator(id('pad-ok'))).tap({ timeout: 1500 }).catch(() => {});
      await guest.waitForTimeout(350);
    }
    await host.waitForTimeout(300);
  }
  places.delete(null);
  ok(places.size > 1, `the joystick moves about on the iPhone (${places.size} places, ${turns} moves)`);
  await shot(host, '6-console-dice');
  await tv.screenshot({ path: `${OUT}/7-tv.png` });
} catch (e) {
  errors.push(String(e).split('\n').slice(0, 4).join(' '));
  for (const p of [...safari.contexts(), ...chrome.contexts()].flatMap((c) => c.pages())) await p.screenshot({ path: `${OUT}/stuck-${p.label ?? 'page'}.png` }).catch(() => {});
}
await safari.close();
await chrome.close().catch(() => {});
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('iPhone with Android check passed');
