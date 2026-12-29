// Live check: in Lettra, letters are moved with a finger (real touches) or the mouse: along the rack, also while a robot plays, to the board,
// from square to square, onto each other and back; the page must stay still, and the order must survive a move.
// ONLY=phone|small|tablet|pc|console · LANG_UI=fr|en · ENGINE=webkit (Safari's engine, on a Mac) · Same servers as check-play.mjs
import * as pw from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';
import { setLoader, loadDictionary, dictionary } from '../src/games/lettra/dict.ts';
import { findMoves } from '../src/games/lettra/logic.ts';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/letters';
const LANG = process.env.LANG_UI || 'fr';
const WEBKIT = process.env.ENGINE === 'webkit';
fs.mkdirSync(OUT, { recursive: true });
setLoader(async (l) => fs.readFileSync(new globalThis.URL(`../public/dict/${l}.txt`, import.meta.url), 'utf8'));
await loadDictionary(LANG);
const trie = dictionary(LANG);
// apps on Android (phone and TV) never draw a letter smaller than 8 pixels: "LETTRE" was cut on Martin's TV, and nowhere here
const SMALLEST = ['--blink-settings=minimumFontSize=8,minimumLogicalFontSize=8'];
const browser = WEBKIT ? await pw.webkit.launch() : await pw.chromium.launch({ args: SMALLEST }).catch(() => pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', ...SMALLEST] }));
const errors = [];
const SIZES = { phone: [384, 832], small: [320, 568], tablet: [820, 1180], pc: [1440, 900], console: [384, 832] };

for (const [name, [width, height]] of Object.entries(SIZES)) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
  const ok = (c, m) => (c ? console.log('ok', name, m) : (errors.push(`${name}: ${m}`), console.error('FAIL', name, m)));
  const touch = name !== 'pc';
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: touch, hasTouch: touch, locale: LANG + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript((l) => {
    if (l && location.protocol !== 'about:') localStorage.setItem('tgos.lang', l);
    let on = false;
    addEventListener('pointerdown', (e) => (on = !!e.target.closest('.lrack .ltile, .is-pending')), true);
    addEventListener('pointercancel', () => on && console.error('the browser took the finger away'), true);
  }, LANG);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('console', (m) => /took the finger/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  const shot = (n) => p.screenshot({ path: `${OUT}/${name}-${n}.png` });
  try {
    await p.goto(URL);
    await p.fill('[data-testid=name]', 'Martin');
    await p.click('[data-testid=create-lettra]');
    const code = (await p.locator('[data-testid=room-code]').innerText()).replace(/\W/g, '');
    await p.click('[data-testid=add-bot]');
    await p.getByRole('button', { name: LANG === 'fr' ? /^(Français|French)$/ : /^(Anglais|English)$/ }).click();
    let tv;
    if (name === 'console') {
      tv = await browser.newPage({ viewport: { width: 1920, height: 1080 }, locale: LANG + '-CA' });
      await tv.addInitScript((l) => localStorage.setItem('tgos.lang', l), LANG);
      await tv.goto(`${URL}?tv=${code}`);
      await tv.frameLocator('iframe').locator('[data-testid=tv-lobby]').waitFor();
      await p.bringToFront();
    }
    await p.click('[data-testid=start]');
    await p.waitForFunction(() => !!document.querySelector('[data-testid=lboard]')?.view, null, { timeout: 30000 });
    if (name === 'console') {
      if (!(await p.locator('[data-testid=pad]').isVisible())) await p.click('[data-testid=pad-on]', { timeout: 4000 }).catch(() => {});
      await p.locator('[data-testid=pad]').waitFor();
      await p.waitForTimeout(800);
    }

    /* ---------- one finger ---------- */
    const cdp = touch && !WEBKIT ? await ctx.newCDPSession(p) : null;
    const point = async (type, x, y) => {
      if (cdp) return cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] });
      if (!touch) return type === 'move' ? p.mouse.move(x, y) : type === 'down' ? (await p.mouse.move(x, y), p.mouse.down()) : p.mouse.up();
      // Playwright has no finger that slides in WebKit: the same events, made by hand
      return p.evaluate(([t, x, y]) => {
        const el = t === 'down' ? (window.held = document.elementFromPoint(x, y)) : window.held;
        el.dispatchEvent(new PointerEvent('pointer' + t, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y }));
      }, [type, x, y]);
    };
    const mid = async (sel) => {
      let b = null;
      for (let last = ''; ; await p.waitForTimeout(60)) {
        b = await p.locator(sel).boundingBox();
        if (last === (last = JSON.stringify(b))) break; // stands still
      }
      return [b.x + b.width / 2, b.y + b.height / 2, b.width];
    };
    /** slides from one place to another; a letter under a finger floats above it, so the finger stops lower */
    const slide = async (from, to, { picture, square = false } = {}) => {
      const [x0, y0] = await mid(from);
      let [x1, y1] = await mid(to);
      if (touch && square) y1 += (await mid('.lrack .ltile >> nth=0'))[2] * 0.95;
      const scroll = await p.evaluate(() => scrollY);
      await point('down', x0, y0);
      for (let i = 1; i <= 12; i++) await point('move', x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12), await p.waitForTimeout(16);
      await p.waitForTimeout(200);
      if (picture) await shot(picture);
      // (on the smallest phone the page may follow a letter held right under the title bar)
      if (name !== 'small' && (await p.evaluate(() => scrollY)) !== scroll) errors.push(`${name}: the page moved under the finger`);
      await point('up', x1, y1);
      await p.waitForTimeout(80);
    };
    const shown = () => p.locator('.lrack .ltile').evaluateAll((a) => a.map((e) => e.dataset.testid));
    const letters = () => p.locator('.lrack .ltile').evaluateAll((a) => a.map((e) => e.querySelector('.ltile-l').textContent || '?').join(''));
    const placed = () => p.locator('.is-pending').evaluateAll((a) => a.map((e) => +e.parentElement.dataset.sq).sort((x, y) => x - y));
    const mine = () => p.waitForFunction(() => document.querySelector('.lettra-bar.is-mine'), null, { timeout: 60000 });
    const nth = (k) => `.lrack .ltile >> nth=${k}`;
    await mine();
    await p.locator('.lrack').scrollIntoViewIfNeeded();

    /* ---------- the words on the coloured squares stay inside them, with room to spare ---------- */
    const words = async (where, at) => {
      const out = await at.locator('.lettra-board .lsq:has(.lsq-label)').evaluateAll((a) => a.map((q) => {
        const s = q.getBoundingClientRect(), t = document.createRange();
        t.selectNodeContents(q.querySelector('.lsq-label'));
        const w = [...t.getClientRects()].filter((r) => r.width > 0.5);
        return { text: q.innerText.replace(/\s+/g, ' '), wide: (Math.max(...w.map((r) => r.right)) - Math.min(...w.map((r) => r.left))) / s.width, room: Math.min(...w.map((r) => Math.min(r.left - s.left, s.right - r.right, r.top - s.top + 1, s.bottom - r.bottom + 1))) / s.width };
      }));
      const worst = out.sort((x, y) => x.room - y.room)[0];
      ok(out.length > 40 && worst.room > 0.04, `${where}: the words fit their squares (${out.length}, tightest "${worst?.text}": ${Math.round(worst?.wide * 100)} % of the square)`);
    };
    await words('board', p);
    if (tv) {
      const f = tv.frameLocator('iframe');
      await f.locator('.lettra-board').waitFor();
      await tv.waitForTimeout(800);
      await words('TV', f);
      await tv.screenshot({ path: `${OUT}/tv-words.png` });
    }

    const bar = await p.locator('.lettra-bar').evaluate((e) => Math.round(e.getBoundingClientRect().height));

    /* ---------- along the rack ---------- */
    const a = await shown();
    await slide(nth(0), nth(4), { picture: '1-rack' });
    let b = await shown();
    ok(b[4] === a[0] && b.join() === [a[1], a[2], a[3], a[4], a[0], a[5], a[6]].join(), 'first letter to the fifth place');
    await slide(nth(6), nth(0));
    ok((await shown())[0] === a[6], 'last letter to the front');
    ok(!(await p.locator('.lrack .is-sel').count()), 'a slide is not a tap');

    /* ---------- to the board, about, and back; around the middle on an empty board, a free corner otherwise ---------- */
    const v = await p.evaluate(() => document.querySelector('[data-testid=lboard]').view);
    const plain = v.rack.map((l, i) => (l === '?' ? -1 : i)).filter((i) => i >= 0);
    const free = [];
    for (let q = 15 * 9; q < 225 && free.length < 3; q++) if (q % 15 > 3 && q % 15 < 10 && !v.board[q] && !v.board[q + 1]) free.push(q++);
    await slide(`[data-testid=rack-${plain[0]}]`, `[data-sq="${free[0]}"]`, { square: true, picture: '2-to-board' });
    ok((await placed()).join() === `${free[0]}`, 'from the rack to a square');
    await slide(`[data-sq="${free[0]}"]`, `[data-sq="${free[1]}"]`, { square: true });
    ok((await placed()).join() === `${free[1]}`, 'from square to square');
    await slide(`[data-testid=rack-${plain[1]}]`, `[data-sq="${free[0]}"]`, { square: true });
    const at = (q) => p.locator(`[data-sq="${q}"] .ltile-l`).innerText();
    const was = [await at(free[0]), await at(free[1])];
    await slide(`[data-sq="${free[0]}"]`, `[data-sq="${free[1]}"]`, { square: true });
    ok([await at(free[1]), await at(free[0])].join() === was.join(), 'two letters change places');
    await shot('3-placed');
    await slide(`[data-sq="${free[1]}"]`, nth(3));
    ok((await placed()).join() === `${free[0]}` && (await shown())[3] === `rack-${plain[1]}`, `back to the place chosen on the rack (${await placed()} / ${await shown()})`);
    ok((await at(free[0])) === v.rack[plain[0]], 'the other letter stays');
    await p.locator(`[data-sq="${free[0]}"]`)[touch ? 'tap' : 'click']();
    ok(!(await placed()).length, 'a tap still takes a letter back');
    // the corner of the board, which the finger can only reach from below
    await slide(`[data-testid=rack-${plain[0]}]`, '[data-sq="210"]', { square: true });
    if (!v.board[210]) ok((await placed()).join() === '210', 'the last row can be reached');
    await slide('[data-sq="210"]', nth(0));

    /* ---------- a word, with letters slid in; then the order stays ---------- */
    const m = findMoves(v.lang, v.board, v.rack, trie).filter((x) => x.tiles.length < 6 && !x.tiles.some((t) => t.blank)).sort((x, y) => y.score - x.score)[0];
    if (m) {
      const used = new Set();
      for (const t of m.tiles) {
        const i = v.rack.findIndex((l, k) => l === t.l && !used.has(k));
        used.add(i);
        await slide(`[data-testid=rack-${i}]`, `[data-sq="${t.sq}"]`, { square: true });
      }
      const want = m.tiles.map((t) => t.sq).sort((x, y) => x - y).join();
      if ((await placed()).join() !== want) console.error('wanted', want, 'got', await placed());
      ok((await placed()).join() === want, `a word slid onto the board: ${m.tiles.map((t) => t.l).join('')}`);
      await shot('4-word');
      const tall = () => p.locator('.lettra-bar').evaluate((e) => Math.round(e.getBoundingClientRect().height));
      ok(Math.abs((await tall()) - bar) <= 1, 'nothing under the board changed size');
      if (name === 'console') ok(/^\S+ \+\d+$/.test((await p.locator('.pad').innerText()).match(/^(?:Jouer|Play).*$/m)?.[0] ?? ''), 'the green button says the points once');
      const kept = (await p.locator('.lrack .ltile:not(.is-used) .ltile-l').allInnerTexts()).map((l) => l || '?').join('');
      await p.click('[data-testid=lplay]');
      await p.waitForFunction((n) => document.querySelector('[data-testid=lboard]').view.history.length > n, v.history.length);
      await p.waitForTimeout(60);
      ok((await letters()).startsWith(kept), `the order stays after my move (${kept} > ${await letters()})`);
      // now the robot thinks: my letters can still be sorted
      const his = await p.evaluate(() => !document.querySelector('.lettra-bar.is-mine'));
      const n = (await letters()).length;
      const c = await letters();
      await slide(nth(0), nth(n - 1));
      const d = await letters();
      ok(d === c.slice(1) + c[0], `letters are sorted${his ? ' while the robot plays' : ''} (${c} > ${d})`);
      await mine();
      await p.waitForTimeout(300);
      ok((await letters()) === d, 'and stay so after the robot’s move');
    }
    if (name === 'phone' || name === 'small') {
      /* ---------- enlarged board: it rolls when the letter comes near its edge ---------- */
      await p.locator('.lzoom').tap();
      await p.waitForTimeout(300);
      await p.locator('.lrack').scrollIntoViewIfNeeded();
      const [x0, y0] = await mid(nth(2));
      const w = await p.locator('.lettra-board-wrap').boundingBox();
      await point('down', x0, y0);
      const x1 = w.x + w.width - 12, y1 = w.y + w.height * 0.6;
      for (let i = 1; i <= 10; i++) await point('move', x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10), await p.waitForTimeout(16);
      await p.waitForTimeout(700);
      ok((await p.locator('.lettra-board-wrap').evaluate((e) => e.scrollLeft)) > 60, 'the enlarged board rolls');
      await shot('5-zoom');
      await point('up', x1, y1);
    }
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(wide <= 1 && !(await p.locator('.lghost').count()), 'nothing left behind, page not wider');
    ok((await p.locator(nth(0)).evaluate((e) => getComputedStyle(e).touchAction)) === 'none', 'the browser leaves the letters to us');
  } catch (e) {
    errors.push(`${name}: ${String(e).split('\n').slice(0, 5).join(' ')}`);
    await shot('stuck').catch(() => {});
  }
  await ctx.close();
}
await browser.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('letters check passed');
