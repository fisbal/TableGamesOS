// Live check: the phone is a pocket console and the TV shows the table. Every game is played with the console only, against a robot. In open
// games what it points at must be seen on the TV; in games with a hand of cards the TV must know nothing of it.
// GAMES=shelf,trento,greedy,chevaux,chess,checkers,surpass,jokero,finalo,cascade,lettra,loto,gribouille · SIDE=1 (phone on its side) · LANG_UI=fr|en
// Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/pad';
const LANG = process.env.LANG_UI || 'fr';
const [w, h] = process.env.SIZE ? process.env.SIZE.split('x').map(Number) : process.env.SIDE ? [844, 390] : [390, 844];
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const TWIN = !!process.env.TWIN;
const errors = [];
const HAND = new Set(['surpass', 'jokero', 'finalo', 'cascade', 'lettra', 'loto', 'gribouille']);
const id = (x) => `[data-testid=${x}]`;

async function run(game) {
  const ok = (c, m) => (c ? console.log('ok', game, m) : (errors.push(`${game}: ${m}`), console.error('FAIL', game, m)));
  const phone = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, locale: LANG + '-CA' });
  const room = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: LANG + '-CA' });
  for (const c of [phone, room]) {
    await skipShow(c);
    await c.addInitScript((l) => {
      localStorage.setItem('tgos.lang', l);
      localStorage.setItem('tgos.botms', '1500'); // quick robots: this is about the pad
      for (const k of ['trento.coach', 'trento.coach.gifts', 'trento.coach.gold', 'chevaux.coach']) localStorage.setItem('tgos.' + k, '1');
    }, LANG);
  }
  if (HAND.has(game)) await phone.addInitScript(() => localStorage.setItem('tgos.pad', '1'));
  let p = await phone.newPage();
  const tv = await room.newPage();
  let me = p;
  for (const [q, who] of [[p, 'phone'], [tv, 'tv']]) q.on('pageerror', (e) => errors.push(`${game} ${who}: ${e.message}`));
  p.setDefaultTimeout(12000);
  const see = tv.frameLocator('iframe');
  const shot = async (name) => {
    await p.screenshot({ path: `${OUT}/${game}-${name}-phone.png` });
    await tv.screenshot({ path: `${OUT}/${game}-${name}-tv.png` });
  };
  const press = async (k, n = 1, p = me) => {
    for (let i = 0; i < n; i++) {
      await p.locator(id('pad-' + k)).tap();
      await p.waitForTimeout(90);
    }
  };
  // TWIN=1: Martin opened the table in the game, and plays it from his seat with the controller (/remote/), from the first press to the last
  const home = TWIN ? await phone.newPage() : p;
  home.setDefaultTimeout(12000);
  await home.goto(URL);
  await home.fill(id('name'), 'Martin');
  await home.click(id(game === 'shelf' ? 'open-table' : 'create-' + game));
  const code = (await home.locator(id('room-code')).innerText()).replace(/\W/g, '');
  if (TWIN) {
    await home.evaluate(() => (document.hasFocus = () => false)); // it lies on the table, nobody looks at it
    const own = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, locale: LANG + '-CA' });
    await skipShow(own);
    await own.addInitScript(() => ['name=Martin', 'botms=1500', 'trento.coach=1', 'trento.coach.gifts=1', 'trento.coach.gold=1', 'chevaux.coach=1'].forEach((x) => localStorage.setItem('tgos.' + x.split('=')[0], x.split('=')[1])));
    p = await own.newPage();
    p.on('pageerror', (e) => errors.push(`${game} controller: ${e.message}`));
    p.setDefaultTimeout(12000);
    me = p;
    await p.goto(URL + 'remote/');
    await p.fill(id('remote-code'), code);
    await p.click(id('remote-join'));
    await p.locator(id('room-code')).waitFor();
    ok((await home.locator('.seat:not(.seat-empty)').count()) === 1, 'the controller has his own seat');
  }
  await tv.goto(`${URL}?tv=${code}`);
  await see.locator(id('tv-lobby')).waitFor();

  if (game === 'shelf') {
    await p.click(id('pad-on'));
    // opened again with the console already on: every game inside its screen, not all over the page (Martin's photo, 2026-12-29)
    for (const again of [false, true]) {
      if (again) await p.keyboard.press('Escape'), await p.locator(id('shelf')).waitFor({ state: 'detached' }), await p.click(id('shelf-open'));
      await p.locator('.shelf-body').waitFor();
      await p.waitForTimeout(900);
      const out = await p.evaluate(() => {
        const g = document.querySelector('.pad-glass').getBoundingClientRect(), r = document.querySelector('.shelf-body').getBoundingClientRect();
        const wide = [...document.querySelectorAll('.shelf-body .shelf-game')].some((x) => x.getBoundingClientRect().right > g.right + 2 || x.getBoundingClientRect().left < g.left - 2);
        return wide || Math.abs(r.height - g.height) > 6 || Math.abs(r.top - g.top) > 6;
      });
      ok(!out, `the games are inside the console's screen${again ? ', opened again too' : ''}`);
    }
    await shot('again');
    await see.locator('[data-point~=at][data-pick=pick-surpass]').waitFor();
    // the light goes 24 px beyond the tile: whatever cuts it on the way up to the page is a fault (Martin's photo, 2026-12-29)
    const whole = async () => {
      const cut = await see.locator('[data-point~=at]').evaluate((x) => {
        const r = x.getBoundingClientRect(), bad = [];
        for (let e = x.parentElement; e; e = e.parentElement) {
          const c = getComputedStyle(e), q = e.getBoundingClientRect();
          if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
          const room = Math.min(r.top - q.top, r.left - q.left, q.right - r.right, q.bottom - r.bottom);
          if (room < 24) bad.push(`${e.className} ${Math.round(room)}`);
        }
        return bad.join();
      });
      ok(!cut, 'the light around the game is whole on the TV ' + cut);
    };
    await tv.waitForTimeout(400);
    await whole();
    await shot('0');
    await press('right', 3);
    await tv.waitForTimeout(400);
    await whole();
    await shot('corner');
    await see.locator('[data-point~=at][data-pick=pick-trento]').waitFor();
    await press('down');
    await see.locator('[data-point~=at][data-pick=pick-greedy]').waitFor();
    await shot('1');
    await press('ok');
    await see.locator('.shelf-game.is-on[data-pick=pick-greedy]').waitFor();
    await press('second'); // "Play Greedy"
    await p.locator(id('shelf')).waitFor({ state: 'detached' });
    await p.click(id('start')).catch(() => {});
    ok(true, 'a game is chosen on the TV with the arrows');
  } else {
    // chess: two phones, two gamepads. The others: against robots.
    let g2 = null;
    if (game === 'chess') {
      const second = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: LANG + '-CA' });
      await skipShow(second);
      g2 = await second.newPage();
      g2.on('pageerror', (e) => errors.push(`${game} guest: ${e.message}`));
      await g2.goto(URL);
      await g2.fill(id('name'), 'Lucie');
      await g2.fill(id('code'), code);
      await g2.click(id('join'));
      await p.locator('.seat, .rc-seats', { hasText: 'Lucie' }).first().waitFor();
    } else for (let i = 1; i < (game === 'checkers' ? 2 : 3); i++) await p.locator(`${id('add-bot')}, ${id('need-bot')}`).first().click();
    // on the controller the game takes the button's place while it is being pressed
    await p.click(id('start'), TWIN ? { force: true } : {}).catch((e) => TWIN || Promise.reject(e));
    if (TWIN) await p.locator('.game ' + id('pad')).waitFor();
    if (!HAND.has(game) && !TWIN) await p.click(id('pad-on')); // in the others it is on before the first steps are shown
    await p.locator(id('pad')).waitFor();
    if (g2) {
      await g2.click(id('pad-on'));
      // the one who has the white pieces starts
      await p.waitForFunction(() => document.querySelector('[data-testid=board3d]')?.pad);
      if (await p.evaluate(() => document.querySelector('[data-testid=board3d]').pad.start !== 12)) me = g2;
    }
    const fits = await p.evaluate(() => {
      const bad = [];
      for (const e of document.querySelectorAll('.pad-stick, .pad-ok, .pad-second, .pad-pill, .chat-dock, .pad-screen, .is-lcd')) {
        const b = e.getBoundingClientRect();
        if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight + 1) bad.push(e.className);
      }
      const a = document.querySelector('.pad-glass').getBoundingClientRect(), b = document.querySelector('.is-lcd').getBoundingClientRect();
      if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height) > 3) bad.push('the board is not on the screen');
      if (document.documentElement.scrollHeight > innerHeight + 2) bad.push('the page scrolls');
      return bad;
    });
    ok(!fits.length, 'the whole pad is in sight ' + fits);
    const state = () => p.evaluate(() => document.querySelector('.felt').textContent);
    if (HAND.has(game)) {
      const at = () => p.evaluate(() => { const b = document.querySelector('.is-lcd [data-point]'); return b && (b.dataset.testid ?? b.textContent); });
      const inSight = () => p.evaluate(() => {
        const b = document.querySelector('.is-lcd [data-point]')?.getBoundingClientRect(), s = document.querySelector('.is-lcd')?.getBoundingClientRect();
        // a game that ends at this very moment has left the console's screen
        return !b || !s || (b.top > s.top - 8 && b.bottom < s.bottom + 8 && b.left > s.left - 8 && b.right < s.right + 8);
      });
      await p.locator('.pad.is-live').waitFor({ timeout: 60000 });
      if (game === 'lettra') {
        await p.waitForFunction(() => document.querySelector('.lettra-bar.is-mine') && /^rack-/.test(document.querySelector('.is-lcd [data-point]')?.dataset.testid ?? ''), null, { timeout: 60000 });
        await press('ok');
        await p.waitForFunction(() => document.querySelector('.is-lcd [data-point]')?.dataset.sq);
        ok(true, 'from the letter straight to the board');
        await press('ok');
        const blank = p.locator('.is-lcd .modal-back');
        await p.waitForTimeout(200);
        if (await blank.count()) await press('ok');
        await p.locator('.lsq .is-pending').waitFor();
        await p.waitForFunction(() => /^rack-/.test(document.querySelector('.is-lcd [data-point]')?.dataset.testid ?? ''));
        ok(true, 'the letter is on the board, and back to the others');
        await shot('0');
      }
      const was = new Set(), start = await state();
      let hidden = 0, moved = 0, acts = 0, last = null;
      const ways = ['right', 'right', 'up', 'left', 'down'];
      for (let i = 0, end = Date.now() + 50000; Date.now() < end && acts < 40; i++) {
        if (await p.locator(id('end')).isVisible()) break;
        if (!(await p.locator('.pad.is-live').isVisible())) { await p.waitForTimeout(250); continue; }
        // the first steps are read and left with OK
        // OK on a card jumps to where it can go: every other time OK is pressed again there, as a player does. Moving away each time
        // can walk in a circle for ever: take the card, move off, take it, put it back
        const jumped = i % 2 && (await p.locator('.is-lcd [data-point~=at][data-pad-start]').count());
        if (!jumped && !(await p.locator('.is-lcd .modal-back').count())) await press(ways[i % ways.length]);
        const k = await at();
        if (k && k !== last && last) moved++;
        last = k;
        was.add(k);
        await p.waitForTimeout(420);
        if (!(await inSight())) hidden++;
        if (acts === 6) await shot('1');
        // in Loto a wrong number is only refused; in Lettra never pass
        // the game can end at this very moment, and the console leaves with it: only then may the button be missing
        if (k !== 'lpass' && k !== 'lswap') {
          try { await press('ok'); } catch (e) { if (await p.locator(id('end')).isVisible()) break; await shot('stuck'); console.error('no OK button, the phone shows', (await p.evaluate(() => document.body.innerText)).slice(0, 400)); throw e; }
        }
        acts++;
        if (i % 3 === 2 && (await p.locator(id('pad-second')).isEnabled())) await press('second').catch(() => {});
        await p.waitForTimeout(120);
      }
      await shot('2');
      if (game !== 'gribouille') ok(moved > 3, // there, one may only have to guess
        `the joystick moves about (${was.size} places)`);
      ok((await state()) !== start, `the game goes on with the console only (${acts} presses)`);
      ok(hidden <= 1, 'what is pointed at is in sight ' + hidden);
      ok(!(await see.locator('[data-point], .tv-pad').count()), 'the TV is told nothing of the hand');
    } else if (game === 'chess' || game === 'checkers') {
      await me.locator('.pad.is-live').waitFor({ timeout: 30000 });
      await p.waitForTimeout(800);
      const pad = () => me.evaluate(() => {
        const b = document.querySelector('[data-testid=board3d]').pad;
        return b.state();
      });
      if (game === 'chess') {
        await press('ok'); // e2
        ok((await pad()).targets.length === 2, 'the pawn is taken');
        await press('up', 2);
        await tv.waitForTimeout(500);
        await shot('1');
        await press('second'); // undo
        ok((await pad()).sel === null, 'and put back');
        await press('down', 2);
        await press('ok');
        await press('up', 2);
        await press('ok');
        await p.waitForFunction(() => /e4/.test(document.querySelector('[data-testid=moves]')?.textContent ?? ''));
        await see.locator(id('moves')).getByText('e4').waitFor();
        ok(true, 'e2 to e4 with the arrows, seen on the TV');
        const other = me === p ? g2 : p;
        await other.locator('.pad.is-live').waitFor({ timeout: 30000 });
        await other.waitForTimeout(900);
        await press('ok', 1, other);
        await press('down', 2, other);
        await press('ok', 1, other);
        await see.locator(id('moves')).getByText('e5').waitFor();
        ok(true, 'the other phone answers e7 to e5');
        await me.locator('.pad.is-live').waitFor();
        await press('down', 4); // off the board, to the buttons under it
        ok((await me.locator(id('pad-text')).innerText()).length > 3, 'the buttons under the board can be reached');
        await g2.context().close();
      } else {
        const legal = await p.evaluate(() => document.querySelector('[data-testid=board3d]').legal.map((m) => m.path));
        const n = Math.round(Math.sqrt(await p.evaluate(() => document.querySelector('[data-testid=board3d]').pad.n ** 2)));
        const at = await p.evaluate(() => document.querySelector('[data-testid=board3d]').pad.start);
        ok((Math.floor(at / n) + (at % n)) % 2 === 0, 'starts on a dark square');
        const walk = async (from, to) => {
          let sq = from;
          for (let i = 0; i < 40 && sq !== to; i++) {
            const r = Math.floor(sq / n), c = sq % n, tr = Math.floor(to / n), tc = to % n;
            if (r !== tr) { const d = Math.sign(tr - r); await press(d > 0 ? 'up' : 'down'); sq = (r + d) * n + c + (r % 2 ? -1 : 1); }
            else { const d = Math.sign(tc - c); await press(d > 0 ? 'right' : 'left'); sq = r * n + c + 2 * d; }
          }
        };
        const m = legal[Math.floor(legal.length / 2)];
        await walk(at, m[0]);
        await press('ok');
        ok((await pad()).sel === m[0], 'the piece is taken');
        await walk(m[0], m[1]);
        await tv.waitForTimeout(500);
        await shot('1');
        await press('ok');
        await see.locator(id('moves')).waitFor();
        ok(true, 'moved with the arrows, seen on the TV');
      }
    } else {
      // twenty presses or so: the thing pointed at, or the next one, then the large button
      let dice = 0, bars = 0, live = 0, moved = false;
      const start = await state();
      for (let i = 0, end = Date.now() + 45000; live < 9 && Date.now() < end; i++) {
        if (await p.locator(id('end')).isVisible()) break;
        if (!(await p.locator('.pad.is-live').isVisible())) { await p.waitForTimeout(250); continue; }
        live++;
        moved ||= (await state()) !== start;
        await tv.waitForTimeout(250);
        if (await see.locator('.tv-main [data-point~=at]').count()) dice++;
        if (await see.locator('.tv-pad-item.is-at').count()) bars++;
        if (live === 1) await shot('1');
        await press('ok');
        if (await p.locator('.pad.is-live').isVisible()) {
          await press('right');
          await press('ok');
          await tv.waitForTimeout(250);
          if (dice && !fs.existsSync(`${OUT}/${game}-2-tv.png`)) await shot('2');
          await press('second').catch(() => {});
        }
      }
      if (!live) console.log(await p.evaluate(() => document.querySelector('.pad')?.className + ' | ' + document.querySelector('.felt').className + ' | ' + document.querySelector('.felt').textContent.slice(0, 300)), await p.locator('.modal-back').count());
      ok(live >= 3 && moved, `played ${live} steps with the pad`);
      ok(bars > 0, 'the buttons are written on the TV');
      if (game !== 'chevaux') ok(dice > 0, 'the dice pointed at glow on the TV');
      await shot('3');
    }
    // the thumb lands anywhere on the left and slides to the right, held: several steps
    if (game === 'finalo' && (await p.locator('.pad.is-live').isVisible())) {
      const z = await p.locator('.pad-zone').boundingBox();
      const cdp = await phone.newCDPSession(p);
      const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: z.y + z.height / 2 }] });
      await touch('touchStart', z.x + z.width / 2);
      for (const d of [8, 20, 12]) await touch('touchMove', z.x + z.width / 2 + d);
      await p.waitForTimeout(150);
      ok(!(await p.locator('.pad-stick.is-right').count()), 'a small move of the thumb is no push');
      for (const d of [25, 40]) await touch('touchMove', z.x + z.width / 2 + d);
      ok(await p.locator('.pad-stick.is-right').waitFor({ timeout: 1000 }).then(() => true, () => false), 'the joystick follows the thumb');
      await p.waitForTimeout(700);
      await touch('touchEnd');
      ok(!(await p.locator('.pad-stick.is-right').count()), 'and lets go');
    }
    if (game === 'finalo' && !(await p.locator('[data-over]').count())) {
      // the TV loses the table for a moment (Wi-Fi): the console stays in the hands
      await tv.goto(URL);
      let gone = 0;
      for (let i = 0; i < 12; i++) {
        await p.waitForTimeout(250);
        if (!(await p.locator(id('pad')).count()) && !(await p.locator('[data-over]').count())) gone++;
      }
      await tv.goto(`${URL}?tv=${code}`);
      ok(!gone, 'the TV is away for a moment, the console stays ' + gone);
    }
    // a short game may be over by now: the console leaves by itself for the winners' show
    if (!(await p.locator('[data-over]').count())) {
      await p.click(id('pad-menu'));
      await p.click(id('pad-off'));
    }
    await p.locator(id('pad')).waitFor({ state: 'detached' });
    ok(await p.locator('.felt').isVisible(), 'the table comes back to the phone');
  }
  await phone.close();
  await room.close();
}
for (const g of (process.env.GAMES || 'shelf,trento,greedy,chevaux,chess,checkers,surpass,jokero,finalo,cascade,lettra,loto,gribouille').split(',')) await run(g).catch((e) => errors.push(`${g}: ${e}`));
await browser.close();
if (errors.length) console.error('\nPROBLEMS\n' + errors.join('\n'));
process.exit(errors.length ? 1 : 0);
