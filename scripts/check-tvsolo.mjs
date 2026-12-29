// Live check: the one-player games at a family table (Martin, 2026-12-29). The host plays with the console, the TV shows what is pointed at,
// a guest looks on. Sudoku is played to its end, then another game is chosen. GAMES=klondike,spider,mahjong,sudoku,blocks · SIDE=1 · LANG_UI=fr|en
// Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/', OUT = process.env.SHOTS || 'screens/tvsolo', LANG = process.env.LANG_UI || 'fr';
const id = (x) => `[data-testid=${x}]`;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];

async function check(game) {
  const ok = (c, m) => (c ? console.log('ok', game, m) : errors.push(`${game}: ${m}`));
  const all = [];
  const open = async (who, width, height, isMobile) => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile, hasTouch: isMobile, locale: LANG + '-CA' });
    await ctx.addInitScript((l) => localStorage.setItem('tgos.lang', l), LANG);
    await skipShow(ctx);
    const q = await ctx.newPage();
    q.setDefaultTimeout(15000);
    q.on('pageerror', (e) => /localStorage/.test(e.message) || errors.push(`${game} ${who}: ${e.message}`));
    all.push(ctx);
    return q;
  };
  const p = await open('phone', ...(process.env.SIDE ? [844, 390] : [390, 844]), true), guest = await open('guest', 360, 640, true), tv = await open('tv', 1280, 720, false);
  const f = tv.frameLocator('iframe');
  await p.goto(URL);
  await p.fill(id('name'), 'Martin');
  await p.click(id('open-table'));
  const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await tv.goto(`${URL}?tv=${code}`);
  await guest.goto(URL);
  await guest.fill(id('name'), 'Lucie');
  await guest.fill(id('code'), code);
  await guest.click(id('join'));
  await f.locator('.tv-seats li').nth(1).waitFor();
  await p.click(id('pad-on'));
  await p.locator(id('pick-' + game)).tap();
  await f.locator(`.shelf-game.is-on[data-pick=pick-${game}]`).waitFor();
  await p.locator(id('pad-second')).tap();
  await f.locator('.solo').waitFor();
  await guest.locator(id('solo-watch')).waitFor();
  ok(await guest.locator('main.felt').evaluate((x) => x.inert), 'the guest looks on');
  await p.waitForTimeout(1300);

  const press = async (k, n = 1) => {
    for (let i = 0; i < n; i++) await p.locator(id('pad-' + k)).tap(), await p.waitForTimeout(230);
  };
  const here = () => p.evaluate(() => document.querySelector('.is-lcd [data-point~=at]')?.dataset.testid ?? '');
  const same = async (what) => {
    let a, b;
    for (let i = 0; i < 12; i++) {
      a = await here();
      b = (await f.locator('[data-point~=at]').evaluateAll((x) => x.map((e) => e.dataset.testid))).join();
      if (a && a === b) break;
      await p.waitForTimeout(150);
    }
    ok(a && a === b, `${what}: the TV glows where the phone points (${a} / ${b})`);
    return a;
  };
  const facts = () => f.locator('.solo-stage').innerHTML();
  const first = await same('start');
  ok(!/^tool-/.test(first), 'starts on the board, not on a button');
  const before = await facts();
  if (game === 'klondike' || game === 'spider') {
    await press('second'); // draw, or ten cards
    await same('after the green button');
    await press('ok');
    await press('ok');
  } else if (game === 'mahjong') {
    await press('second'); // the hint shows a pair: OK on the one, OK on the other
    ok(/^tile-/.test(await same('hint')), 'the hint is pointed at');
    await press('ok');
    const n = await f.locator('.mj').count();
    await press('ok');
    await p.waitForTimeout(400);
    const m = await f.locator('.mj').count();
    ok(m === n - 2, `a pair goes away with two presses (${n} > ${m})`);
  } else if (game === 'blocks') {
    await press('ok');
    ok(/^bk-/.test(await same('piece in hand')), 'the piece is over the board');
    ok((await f.locator('.bk.is-ghost').count()) > 0, 'the TV shows the piece before it is put down');
    await press('down');
    await press('ok');
    ok((await f.locator('.bk-board .bk:not(.is-ghost)').count()) > 0, 'the piece is down');
    ok(/^slot-/.test(await here()), 'on to the next piece');
  } else {
    while (/is-given/.test(await p.locator(id(await here())).getAttribute('class'))) await press('right');
    await press('ok');
    ok(/^key-/.test(await same('square chosen')), 'OK goes from the square to the numbers');
    await press('ok');
    ok(/^cell-/.test(await same('number chosen')), 'and back to the square');
  }
  await p.waitForTimeout(500);
  ok((await facts()) !== before, 'the TV follows the game');
  // nothing beyond the edges of the console's screen, nor of the TV
  const out = await p.evaluate(() => {
    const g = document.querySelector('.pad-glass').getBoundingClientRect();
    return [...document.querySelectorAll('.is-lcd .stool, .is-lcd .pc, .is-lcd .mj, .is-lcd .sud-board, .is-lcd .sud-key, .is-lcd .bk-frame, .is-lcd .bk-slot')].filter((e) => ((r) => r.width && (r.left < g.left - 3 || r.right > g.right + 3 || r.bottom > g.bottom + 3 || r.top < g.top - 8))(e.getBoundingClientRect())).length;
  });
  ok(!out, `everything is inside the console's screen (${out} outside)`);
  const cut = await f.locator('.solo').evaluate((s) => [...s.querySelectorAll('.stool, .pc, .mj, .sud-board, .sud-key, .bk-frame, .bk-slot, .solo-fact')].filter((e) => ((r) => r.width && (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || r.top < 40))(e.getBoundingClientRect())).length);
  ok(!cut, `nothing is cut on the TV (${cut})`);
  await p.screenshot({ path: `${OUT}/${game}-phone.png` });
  await tv.screenshot({ path: `${OUT}/${game}-tv.png` });
  await guest.screenshot({ path: `${OUT}/${game}-guest.png` });

  if (game === 'sudoku') {
    const hint = () => p.evaluate(() => document.querySelector('.is-lcd [data-testid=tool-hint]')?.click());
    for (let i = 0; i < 260 && !(await p.locator(id('end')).count()); i++) await hint(), await p.waitForTimeout(25);
    await p.locator(id('end')).waitFor();
    await f.locator(id('tv-end')).waitFor();
    await guest.locator(id('end')).waitFor();
    await p.screenshot({ path: `${OUT}/end-phone.png` });
    await tv.screenshot({ path: `${OUT}/end-tv.png` });
    await guest.screenshot({ path: `${OUT}/end-guest.png` });
    await p.click(id('end-another'));
    await p.locator(id('shelf')).waitFor();
    await f.locator(id('tv-lobby')).waitFor();
    ok((await f.locator('.tv-seats li').count()) === 2, 'finished, and another game is chosen with the same players');
  }
  for (const c of all) await c.close();
}
await Promise.all((process.env.GAMES || 'klondike,spider,mahjong,sudoku,blocks').split(',').map((g) => check(g).catch((e) => errors.push(`${g}: ${String(e).slice(0, 300)}`))));
await browser.close();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('TV one-player check passed');
