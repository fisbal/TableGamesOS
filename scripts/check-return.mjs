// Live check: guests who look at something else on their phone come back to their own seat by themselves (Martin, 2026-12-29: "every time you switch
// to another page of your phone and back your game stuck", "Could we make it stable"). Nobody touches the page: no code, no name, no button.
//   games   every game: a guest goes away again and again, and each time every link dies without a word (what Wi-Fi to mobile data, or a sleeping
//           phone, does). What they say or tap on their return must arrive.   GAMES=trento,loto TIMES=3
//   glance  a short look at another app: the same link goes on, no banner
//   twice   the first try to come back fails as well
//   asleep  the whole browser is stopped, as Android and the iPhone do, long enough for the links to be given up (SLEEP=45 seconds; Linux and Mac)
//   killed  the phone throws the page away, or closes the installed game, and opens it again
//   told    the others read who is expected back, on small phone, tablet and PC
//   host    the phone that runs the table goes away: the guests are told, and go on when it is back
//   tv      a TV finds the table again although nobody touches it
// Run with: node scripts/check-return.mjs   (same servers as check-play.mjs; ONLY=games,glance,twice,asleep,killed,told,host,tv  ENGINE=webkit on a Mac)
import { chromium, webkit } from 'playwright';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/return';
const LANG = process.env.LANG_UI || 'fr';
const TIMES = Number(process.env.TIMES || 3);
const SLEEP = Number(process.env.SLEEP || 45);
/** how long somebody who comes back may have to wait */
const SOON = Number(process.env.SOON || 9000);
const want = (x) => !process.env.ONLY || process.env.ONLY.split(',').includes(x);
fs.mkdirSync(OUT, { recursive: true });
const start = () => chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const browser = await start();
const phones = process.env.ENGINE === 'webkit' ? await webkit.launch() : browser;
const errors = [];
const id = (x) => `[data-testid=${x}]`;
const fail = (m) => {
  throw new Error(m);
};
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** On the page: `phone.hide()` = another app is in front; `phone.kill()` = every link of now is dead, and nobody says so. */
const phoneTricks = () => {
  let hidden = false;
  Object.defineProperty(Document.prototype, 'hidden', { get: () => hidden });
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
  document.hasFocus = () => !hidden;
  const all = new Set(), dead = new WeakSet();
  for (const C of [window.RTCDataChannel, window.WebSocket]) {
    const send = C.prototype.send;
    C.prototype.send = function (d) {
      all.add(this);
      if (!dead.has(this)) return send.call(this, d);
    };
    // PeerJS reads its messages this way
    const listen = C.prototype.addEventListener;
    C.prototype.addEventListener = function (type, f, ...rest) {
      all.add(this);
      return listen.call(this, type, (e) => !dead.has(this) && f.call(this, e), ...rest);
    };
    for (const on of ['onmessage', 'onclose', 'onerror']) {
      const p = Object.getOwnPropertyDescriptor(C.prototype, on);
      Object.defineProperty(C.prototype, on, {
        configurable: true,
        get: p.get,
        set(f) {
          all.add(this);
          p.set.call(this, f && ((e) => !dead.has(this) && f.call(this, e)));
        },
      });
    }
  }
  const turn = (on) => {
    hidden = on;
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    window.dispatchEvent(new Event(on ? 'blur' : 'focus'));
  };
  window.phone = { hide: () => turn(true), show: () => turn(false), kill: () => all.forEach((x) => dead.add(x)) };
};

const device = async (b, name, size = { width: 390, height: 844 }) => {
  const ctx = await b.newContext({ viewport: size, isMobile: size.width < 900, hasTouch: size.width < 900, locale: LANG + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript(phoneTricks);
  await ctx.addInitScript(([l, n]) => {
    localStorage.setItem('tgos.lang', l);
    localStorage.setItem('tgos.name', n);
  }, [LANG, name]);
  return page(ctx, name);
};
const page = async (ctx, name) => {
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.label = name;
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  return p;
};
const host = async (game, size) => {
  const p = await device(browser, 'Martin', size);
  await p.goto(URL);
  await p.click(id('create-' + game));
  p.code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await p.waitForFunction((c) => localStorage.getItem('tgos.host.' + c), p.code);
  return p;
};
const join = async (h, b, name) => {
  const p = await device(b, name);
  await p.goto(`${URL}?t=${h.code}`);
  await p.click(id('join'));
  await p.locator(id('room-code')).waitFor();
  return p;
};
const room = (h) => h.evaluate((c) => JSON.parse(localStorage.getItem('tgos.host.' + c)), h.code);
const seat = async (h, name) => (await room(h)).players.find((p) => p.name === name);
let word = 0;
/** says something with the page's own button; true once the host's table has it */
const says = async (h, g, limit) => {
  const text = 'mot ' + ++word, t0 = Date.now();
  if (!(await g.locator(id('chat') + '.is-open').count())) await g.locator(id('chat-fab')).evaluate((b) => b.click());
  await g.fill(id('chat-input'), text);
  await g.locator(id('chat-send')).evaluate((b) => b.click());
  await h
    .waitForFunction(([c, w]) => JSON.parse(localStorage.getItem('tgos.host.' + c)).chat?.some((m) => m.text === w), [h.code, text], { timeout: limit })
    .catch(() => fail(`${g.label} is back, but what they say does not arrive (${limit / 1000} s)`));
  // and the other way: the table's answer is on their screen
  await g.waitForFunction((w) => document.querySelector('[data-testid=chat-list]')?.innerText.includes(w), text, { timeout: limit }).catch(async () => (await g.screenshot({ path: `${OUT}/stuck-${word}.png` }), fail(`${g.label} no longer sees the table move`)));
  return Date.now() - t0;
};
const same = async (h, was, name) => {
  const now = await seat(h, name);
  if (now?.id !== was.id || !now.connected) fail(`${name} is not on the same seat`);
  if ((await room(h)).players.length !== was.n) fail('one seat too many');
};
const keep = async (h, name) => ({ ...(await seat(h, name)), n: (await room(h)).players.length });
const begin = async (h) => {
  await h.click(id('start'));
  await h.locator('.game .felt').waitFor();
};

async function game(g) {
  const h = await host(g), p = await join(h, phones, 'Lucie');
  try {
    await begin(h);
    await p.locator('.game .felt').waitFor();
    const was = await keep(h, 'Lucie'), took = [];
    for (let i = 0; i < TIMES; i++) {
      await p.evaluate(() => phone.hide());
      await sleep(300);
      await p.evaluate(() => phone.kill());
      await sleep(500 + 900 * i);
      await p.evaluate(() => phone.show());
      took.push(await says(h, p, SOON));
      await same(h, was, 'Lucie');
      if (!(await p.locator('.game .felt').count())) fail('the game is no longer on the screen');
    }
    await p.waitForTimeout(400);
    // the chat covers the table: close it to see the game
    await p.locator('.chat-x').evaluate((b) => b.click());
    await p.waitForTimeout(400);
    if (await p.locator(id('netbar')).count()) fail('the banner stays');
    await p.screenshot({ path: `${OUT}/game-${g}.png` });
    console.log(`ok ${g}: away ${TIMES} times, back in ${took.map((x) => (x / 1000).toFixed(1)).join(', ')} s`);
  } catch (e) {
    await p.screenshot({ path: `${OUT}/stuck-${g}.png` }).catch(() => {});
    throw e;
  } finally {
    await h.context().close();
    await p.context().close();
  }
}

async function glance() {
  const h = await host('finalo'), p = await join(h, phones, 'Lucie');
  await begin(h);
  const was = await keep(h, 'Lucie');
  let left = 0;
  for (let i = 0; i < 10; i++) {
    await p.evaluate(() => phone.hide());
    await sleep(150);
    await p.evaluate(() => phone.show());
    await sleep(150);
    if (await p.locator(id('netbar')).count()) left++;
  }
  const ms = await says(h, p, 3000);
  await same(h, was, 'Lucie');
  if (left) fail('a banner for a short look at another app');
  console.log(`ok glance: ten short looks at another app, no banner, ${ms} ms`);
  await h.context().close();
  await p.context().close();
}

/** The network goes away again while the page finds its way back: what was written on the return must not get lost. */
async function twice() {
  const h = await host('finalo'), p = await join(h, phones, 'Lucie');
  await begin(h);
  const was = await keep(h, 'Lucie');
  await p.evaluate(() => (phone.hide(), phone.kill()));
  await sleep(600);
  await p.evaluate(() => {
    phone.show();
    // the first new line is dead too, from its first word on
    const again = setInterval(() => phone.kill(), 5);
    setTimeout(() => clearInterval(again), 6000);
  });
  const ms = await says(h, p, 25000);
  await same(h, was, 'Lucie');
  console.log(`ok twice: the first way back failed too, the message still arrived (${(ms / 1000).toFixed(1)} s)`);
  await h.context().close();
  await p.context().close();
}

/** Stops every process of a browser, as a phone does with an app that is not in front. */
const tree = (b) => {
  const kids = execSync('ps -A -o pid=,ppid=').toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const out = [b];
  for (let i = 0; i < out.length; i++) for (const [pid, parent] of kids) if (parent === out[i]) out.push(pid);
  return out;
};
/** a browser of its own, with the number of its first process */
const own = async () => {
  const before = new Set(tree(process.pid));
  const b = await start();
  const mine = tree(process.pid).filter((x) => !before.has(x));
  return { b, all: () => [...new Set(mine.flatMap((x) => tree(x)))] };
};
const signal = (list, s) => list.forEach((x) => {
  try {
    process.kill(x, s);
  } catch {
    /* it has ended */
  }
});

async function asleep() {
  const h = await host('finalo'), o = await own(), p = await join(h, o.b, 'Lucie');
  await begin(h);
  const was = await keep(h, 'Lucie');
  for (const s of [12, SLEEP]) {
    await p.evaluate(() => phone.hide());
    const all = o.all();
    signal(all, 'SIGSTOP');
    const stopped = await Promise.race([p.evaluate(() => 1), sleep(1500)]);
    if (stopped) fail(`the browser did not stop (${all.length} processes)`);
    await h.waitForTimeout(6000);
    await h.screenshot({ path: `${OUT}/asleep-host.png` });
    await sleep(s * 1000 - 6000);
    const gone = !(await seat(h, 'Lucie')).connected;
    signal(all, 'SIGCONT');
    await p.evaluate(() => phone.show());
    const lost = gone ? ', its link given up meanwhile' : '';
    const ms = await says(h, p, SOON);
    await same(h, was, 'Lucie');
    console.log(`ok asleep: phone stopped for ${s} s, back in ${(ms / 1000).toFixed(1)} s${lost}`);
  }
  await h.context().close();
  await o.b.close();
}

async function killed() {
  const h = await host('cascade'), p = await join(h, phones, 'Lucie');
  await begin(h);
  const was = await keep(h, 'Lucie'), ctx = p.context();
  // the browser threw the page away, and loads the same address again
  const at = p.url();
  await p.close();
  const q = await page(ctx, 'Lucie');
  await q.goto(at);
  await q.locator('.game .felt').waitFor({ timeout: SOON });
  await says(h, q, SOON);
  await same(h, was, 'Lucie');
  // the installed game opens without an address
  await q.close();
  const r = await page(ctx, 'Lucie');
  await r.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (m) => (/display-mode: standalone/.test(m) ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(m));
  });
  await r.goto(URL);
  await r.locator('.game .felt').waitFor({ timeout: SOON });
  await says(h, r, SOON);
  await same(h, was, 'Lucie');
  // who left on purpose stays on the first page
  await r.locator(id('back')).evaluate((b) => b.click());
  await r.locator(id('confirm-leave')).evaluate((b) => b.click());
  await r.goto(URL);
  await r.locator(id('create-finalo')).waitFor();
  await r.waitForTimeout(1200);
  if (await r.locator('.game .felt').count()) fail('back at the table after leaving on purpose');
  console.log('ok killed: the page or the installed game is opened again, straight back at the table');
  await h.context().close();
  await ctx.close();
}

/** The others see who is expected, on every size of screen, and only when the table waits for them. */
async function told(kind, size) {
  // Loto starts when everybody is ready: the table waits for the guest. The longest name there is.
  const h = await host('loto', size), p = await join(h, phones, 'Marie-Claudine');
  await begin(h);
  await p.evaluate(() => phone.hide());
  await sleep(2500);
  if (await h.locator(id('expected')).count()) fail('a word about a very short look at another app');
  await h.locator(id('expected')).waitFor({ timeout: 5000 });
  const cut = await h.locator(id('expected')).evaluate((e) => (e.firstChild.scrollWidth > e.firstChild.clientWidth ? 'cut' : document.documentElement.scrollWidth > innerWidth ? 'too wide' : ''));
  const off = await h.locator(id('expected')).evaluate((e) => {
    const t = document.createRange();
    t.selectNodeContents(e);
    const a = t.getBoundingClientRect(), b = e.getBoundingClientRect();
    return Math.abs(a.left + a.right - b.left - b.right) / 2;
  });
  await h.screenshot({ path: `${OUT}/expected-${kind}.png` });
  await p.evaluate(() => phone.kill());
  await p.evaluate(() => phone.show());
  await says(h, p, SOON);
  await h.locator(id('expected')).waitFor({ state: 'detached', timeout: 3000 });
  if (cut || off > 1) fail(`the line about ${p.label} on ${kind}: ${cut}, ${off} px off the middle`);
  console.log(`ok told, ${kind}: the table reads who is expected back`);
  await h.context().close();
  await p.context().close();
}

async function away() {
  const h = await host('finalo'), p = await join(h, phones, 'Lucie');
  await begin(h);
  const was = await keep(h, 'Lucie');
  await h.evaluate(() => (phone.hide(), phone.kill()));
  await p.locator(id('netbar')).waitFor({ timeout: 20000 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/host-away.png` });
  const text = await p.locator(id('netbar')).innerText();
  if (!text.includes('Martin')) fail(`the guest is not told whose phone is away: "${text}"`);
  await sleep(12000);
  await h.evaluate(() => phone.show());
  // the phone that runs the table first needs its own line back
  await p.locator(id('netbar')).waitFor({ state: 'detached', timeout: 20000 }).catch(() => fail('the guest does not come back to the table of a host who came back'));
  await says(h, p, SOON);
  await same(h, was, 'Lucie');
  console.log(`ok host: the guest reads "${text}", and goes on when the phone is back`);
  await h.context().close();
  await p.context().close();
}

async function tv() {
  const h = await host('finalo'), p = await join(h, phones, 'Lucie');
  const t = await device(browser, 'TV', { width: 1280, height: 720 });
  await t.goto(`${URL}?tv=${h.code}`);
  const on = t.frameLocator('iframe');
  await on.locator(id('tv-lobby')).waitFor();
  await begin(h);
  await on.locator('.felt').waitFor();
  const frame = t.frames().find((f) => f !== t.mainFrame());
  for (let i = 0; i < TIMES; i++) {
    // nobody comes back to a TV: it has to notice by itself
    await frame.evaluate(() => phone.kill());
    const gone = Date.now();
    // the host waves until the TV shows it
    const seen = on.locator('.floater').first().waitFor({ timeout: 40000 }).then(() => true, () => false);
    let done = null;
    void seen.then((x) => (done = x));
    while (done === null) {
      await h.locator(id('react-👏')).evaluate((b) => b.click());
      await sleep(1000);
    }
    if (!done) fail('the TV stays on the old picture');
    await sleep(2800);
    console.log(`ok tv: a silent link, and the table moves again after ${((Date.now() - gone) / 1000).toFixed(0)} s`);
  }
  await h.context().close();
  await p.context().close();
  await t.context().close();
}

const jobs = [];
if (want('games')) {
  const p = await device(browser, 'x');
  await p.goto(URL);
  await p.locator('[data-testid^=create-]').first().waitFor();
  const all = await p.evaluate(() => [...document.querySelectorAll('[data-testid^=create-]')].map((b) => b.dataset.testid.slice(7)));
  await p.context().close();
  const pick = process.env.GAMES ? process.env.GAMES.split(',') : null;
  for (const g of all) if (!pick || pick.includes(g)) jobs.push([g, () => game(g)]);
}
if (want('glance')) jobs.push(['glance', glance]);
if (want('twice')) jobs.push(['twice', twice]);
if (want('killed')) jobs.push(['killed', killed]);
if (want('told')) for (const [k, w, h] of [['small', 320, 640], ['tablet', 820, 1180], ['pc', 1440, 900]]) jobs.push(['told ' + k, () => told(k, { width: w, height: h })]);
if (want('host')) jobs.push(['host', away]);
if (want('asleep') && process.env.ENGINE !== 'webkit') jobs.push(['asleep', asleep]);
if (want('tv')) jobs.push(['tv', tv]);
if (!jobs.length) fail('nothing to check');
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let j; (j = jobs.shift()); )
      await j[1]().catch((e) => {
        errors.push(`${j[0]}: ${e.message.split('\n')[0]}`);
        console.error('FAIL', j[0], e.message.split('\n')[0]);
      });
  }),
);
await phones.close();
await browser.close().catch(() => {});
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('everybody comes back');
