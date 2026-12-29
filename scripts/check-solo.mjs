// Live check of the five one-player games: each is played through the real page, by tap and by drag.
// Run with: node scripts/check-solo.mjs   (needs only the web page, no signalling server)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/solo';
const LANG = process.env.LANG_UI || 'fr';
const ONLY = process.env.GAMES?.split(',');
const DEVICES = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  pc: { viewport: { width: 1440, height: 900 } },
};
const devices = (process.env.DEVICES || 'phone,tablet,pc').split(',');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const problems = [];

const state = (p, g) => p.evaluate((id) => JSON.parse(localStorage.getItem('tgos.solo.room.' + id)), g).then((r) => ({ ...r.state, status: r.status }));
const tool = (p, id) => p.click(`[data-testid=tool-${id}]`);
const ended = async (p) => (await p.locator('[data-over]').count()) > 0 && !!(await p.waitForSelector('[data-testid=end]', { timeout: 15000 }));
async function newDeal(p, opts) {
  await p.click('[data-testid=solo-level]'); // the level on top opens the same sheet as New
  for (const [k, v] of Object.entries(opts)) await p.click(`[data-testid=opt-${k}-${v}]`);
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${OUT}/${p.game}-level-${p.label}.png` });
  await p.click('[data-testid=new-deal]');
  await p.waitForTimeout(700);
}
const drawn = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function drag(p, from, to) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 2 });
  await p.mouse.move(to.x, to.y, { steps: 2 });
  await p.mouse.up();
}
/** Visible top strip of a card. */
const cardAt = async (p, uid) => {
  await drawn(p); // the saved game is ahead of the screen by a frame
  const b = await p.locator(`[data-testid=card-${uid}]`).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.width * 0.05, b };
};

async function cards(p, g, opts, limit) {
  await newDeal(p, opts);
  let n = 0;
  const seen = new Map();
  for (; n < limit && !(await ended(p)); n++) {
    if (await p.locator('[data-testid=tool-finish]').count()) {
      await tool(p, 'finish');
      await p.waitForSelector('[data-testid=end]', { timeout: 30000 });
      break;
    }
    const before = await state(p, g);
    const place = JSON.stringify([before.core.tab, before.core.stock.length]);
    if (g === 'spider' && seen.get(place) > 1) { problems.push('spider: hints go in circles'); break; }
    seen.set(place, (seen.get(place) ?? 0) + 1);
    if (before.auto) { await p.waitForTimeout(150); continue; }
    await tool(p, 'hint');
    const s = await state(p, g);
    const h = s.hint;
    if (h.t === 'undo') { if (s.core.stock.length) problems.push(`${g}: gave up with cards left to deal`); break; }
    if (h.t === 'draw') {
      if (s.core.stock.length) { const c = await cardAt(p, s.core.stock.at(-1)); await p.mouse.click(c.x, c.y + 10); } else await p.click('[data-testid=pile-stock]');
    } else if (h.t === 'deal') await tool(p, 'deal');
    else {
      let from = await cardAt(p, h.uid);
      const pile = typeof h.to === 'number' ? 't' + h.to : h.to;
      const col = pile[0] === 't' ? s.core.tab[+pile.slice(1)] : [];
      const dest = col.length ? (await cardAt(p, col.at(-1))).b : await p.locator(`[data-testid=pile-${pile}]`).boundingBox();
      // On a slow machine the last card may still be flying over this one: a card is only covered if it stays so.
      let hit;
      for (let i = 0; i < 8; i++) {
        hit = await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-uid]')?.dataset.uid, from);
        if (hit === String(h.uid)) break;
        await p.waitForTimeout(150);
        from = await cardAt(p, h.uid);
      }
      if (hit !== String(h.uid)) problems.push(`${g}: card ${h.uid} is covered by ${hit}`);
      await drag(p, from, { x: dest.x + dest.width / 2, y: dest.y + dest.width * 0.3 });
    }
    const after = await state(p, g);
    if (after.moves === s.moves) { problems.push(`${g}: a hinted move did not play (${JSON.stringify(h)})`); break; }
    // the first moves run with their animations; the rest without, so no card is grabbed in mid-flight
    if (n < 24) await p.waitForTimeout(360);
    if (n === 24) { await p.waitForTimeout(400); await shot(p, g + '-play'); await p.emulateMedia({ reducedMotion: 'reduce' }); }
  }
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  return n;
}

const LEVEL = { phone: 'easy', tablet: 'hard', pc: 'expert' };
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}-${p.label}.png` });
const GAMES = {
  async klondike(p) {
    const n = await cards(p, 'klondike', { level: LEVEL[p.label] }, 400);
    if (!(await ended(p))) problems.push('klondike: hints did not win a winnable deal');
    return n + ' moves';
  },
  async spider(p) {
    const n = await cards(p, 'spider', { level: LEVEL[p.label] }, p.label === 'phone' ? 260 : 90);
    return n + ' moves, ended ' + (await ended(p));
  },
  async mahjong(p) {
    const deal = { level: LEVEL[p.label], size: p.label === 'pc' ? 'turtle' : p.label === 'tablet' ? 'wall' : 'easy' };
    await newDeal(p, deal);
    await p.waitForTimeout(700);
    await shot(p, 'mahjong-start');
    let mixes = 0, lost = 0;
    for (let i = 0; i < 120 && !(await ended(p)); i++) {
      if ((await p.locator('.stool.is-glow').count()) > 0) { await tool(p, 'shuffle'); mixes++; await p.waitForTimeout(300); }
      await tool(p, 'hint');
      // the page saves the hint, or shows the end if the last pair has just gone
      const hinted = await p.waitForFunction(() => document.querySelector('[data-over]') || JSON.parse(localStorage.getItem('tgos.solo.room.mahjong')).state.hint, null, { timeout: 3000 }).catch(() => null);
      if (!hinted) {
        // expert has no shuffles: about one deal in ten runs out of pairs even when following the hints, so take another
        if (LEVEL[p.label] !== 'expert' || !(await p.locator('[data-testid=tool-shuffle]').isDisabled()) || ++lost > 4) { problems.push('mahjong: no hint'); break; }
        await newDeal(p, deal);
        i = -1;
        continue;
      }
      const s = await state(p, 'mahjong');
      if (!s.hint) continue;
      if (i === 8) await shot(p, 'mahjong-play');
      // a free tile has nothing over it, so a tap near its middle must reach it
      for (const id of s.hint) {
        const b = await p.locator(`[data-testid=tile-${id}]`).boundingBox();
        await p.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.4);
      }
      const a = await state(p, 'mahjong');
      if (a.moves === s.moves) { problems.push('mahjong: a hinted pair did not go'); break; }
    }
    await p.waitForSelector('[data-testid=end]', { timeout: 5000 }).catch(() => problems.push('mahjong: not cleared'));
    return `cleared, shuffles ${mixes}, dead ends ${lost}`;
  },
  async sudoku(p) {
    await newDeal(p, { level: LEVEL[p.label], check: 'on' });
    const s = await state(p, 'sudoku');
    const open = s.given.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    await p.click(`[data-testid=cell-${open[0]}]`);
    await tool(p, 'note');
    for (const k of [1, 2, 5]) await p.click(`[data-testid=key-${k}]`);
    await tool(p, 'note');
    await p.click(`[data-testid=cell-${open[3]}]`);
    const wrong = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((k) => k !== s.solution[open[3]] && s.given.filter((x) => x === k).length < 9);
    await p.click(`[data-testid=key-${wrong}]`);
    if (!(await p.locator('.sud-cell.is-wrong').count())) problems.push('sudoku: mistake not shown');
    await p.waitForTimeout(250);
    await shot(p, 'sudoku-wrong');
    await tool(p, 'undo');
    await tool(p, 'hint');
    await p.waitForTimeout(200);
    await shot(p, 'sudoku-play');
    for (const i of open) {
      if ((await state(p, 'sudoku')).grid[i]) continue;
      await p.click(`[data-testid=cell-${i}]`);
      await p.click(`[data-testid=key-${s.solution[i]}]`);
    }
    await p.waitForSelector('[data-testid=end]', { timeout: 5000 }).catch(() => problems.push('sudoku: not finished'));
    return open.length + ' squares';
  },
  async blocks(p) {
    await newDeal(p, { level: LEVEL[p.label], size: p.label === 'tablet' ? 8 : 9 });
    // a very fast flick, over before the page has redrawn, must still drop the piece
    await p.evaluate(() => {
      const el = document.querySelector('[data-testid=slot-0]');
      const [a, b] = [el, document.querySelector('[data-testid=bk-board]')].map((x) => x.getBoundingClientRect());
      const own = el.setPointerCapture;
      el.setPointerCapture = () => {}; // made-up events cannot be captured
      const fire = (t, r) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 77, button: 0, pointerType: 'mouse', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      fire('pointerdown', a);
      fire('pointermove', b);
      fire('pointerup', b);
      el.setPointerCapture = own;
    });
    if ((await state(p, 'blocks')).moves !== 1) problems.push('blocks: a fast flick was lost');
    let n = 0;
    for (; n < 30 && !(await ended(p)); n++) {
      await tool(p, 'hint');
      const s = await state(p, 'blocks');
      const { slot, cell } = s.hint;
      await p.waitForSelector('.bk.is-ghost');
      const board = await p.locator('[data-testid=bk-board]').boundingBox();
      const c = board.width / s.size;
      const from = await p.locator(`[data-testid=slot-${slot}]`).boundingBox();
      // the piece is held by its middle: find its size from the green preview of the hint
      const ghosts = await p.locator('.bk.is-ghost').evaluateAll((xs) => xs.map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
      const mid = [0, 1].map((k) => (Math.min(...ghosts.map((g) => g[k])) + Math.max(...ghosts.map((g) => g[k + 2]))) / 2);
      if (n % 3 === 2 && ghosts.length) {
        await p.click(`[data-testid=bk-${cell}]`).catch(() => {}); // tap play (may cover the cell another way)
        if ((await state(p, 'blocks')).moves > s.moves) continue;
      }
      await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await p.mouse.down();
      await p.mouse.move(mid[0] + c * 0.2, mid[1] + c * 0.2, { steps: 4 });
      if (n === 13) await shot(p, 'blocks-play');
      await p.mouse.up();
      if ((await state(p, 'blocks')).moves === s.moves) { problems.push('blocks: a dropped piece did not land'); break; }
      await p.waitForTimeout(60);
    }
    // then fill up without care until the game ends, for the end screen
    for (let i = 0; i < 300 && !(await ended(p)); i++) {
      const slot = await p.locator('.bk-slot:not(:disabled):not(.is-stuck)').first();
      if (!(await slot.count())) { await p.waitForTimeout(100); continue; }
      if (!(await p.locator('.bk-slot.is-picked').count())) await slot.click();
      const m = (await state(p, 'blocks')).moves;
      const g = (await state(p, 'blocks')).grid;
      for (let k = 0; k < g.length; k++) {
        if (g[k]) continue;
        await p.click(`[data-testid=bk-${k}]`, { timeout: 1500 }).catch(() => {});
        if ((await state(p, 'blocks')).moves > m || (await p.locator('[data-over]').count())) break;
      }
    }
    if (!(await ended(p))) problems.push('blocks: no end screen');
    return n + ' drops';
  },
};

process.on('uncaughtException', (e) => {
  console.error([...problems, e.stack].join('\n'));
  process.exit(1);
});

for (const d of devices) {
  const ctx = await browser.newContext({ ...DEVICES[d], deviceScaleFactor: Number(process.env.SCALE || 1), locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.label = d;
  p.setDefaultTimeout(8000);
  if (process.env.SLOW) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
  p.on('pageerror', (e) => problems.push(`[${d}] ${e.message}`));
  await p.goto(URL);
  await p.click('[data-testid=show-solo]');
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/home-${d}.png`, fullPage: true });
  for (const g of Object.keys(GAMES)) {
    if (ONLY && !ONLY.includes(g)) continue;
    p.game = g;
    await p.click(`[data-testid=solo-${g}]`);
    await p.waitForSelector('.solo-tools');
    await p.waitForTimeout(900);
    const over = await p.evaluate(() => [document.documentElement.scrollWidth > innerWidth, document.documentElement.scrollHeight > innerHeight + 1, [...document.querySelectorAll('.stool > span')].some((x) => x.offsetWidth > x.parentElement.clientWidth - 2), document.querySelector('.solo-facts').scrollWidth > innerWidth - 10]);
    if (over.some(Boolean)) problems.push(`${g} ${d}: something overflows ${over}`);
    await shot(p, g + '-start');
    const t0 = Date.now();
    const res = await GAMES[g](p);
    await p.waitForTimeout(500);
    await shot(p, g + '-end');
    console.log(d, g, res, Math.round((Date.now() - t0) / 1000) + 's');
    // a reload comes straight back to the same game, and leaving goes home
    if (await ended(p)) { await p.click('[data-testid=again]'); await p.waitForTimeout(400); }
    const deal = (await state(p, g)).deal;
    await p.reload();
    await p.waitForSelector('.solo-tools');
    if ((await state(p, g)).deal !== deal) problems.push(`${g}: lost after a reload`);
    await p.click('[data-testid=back]');
    await p.waitForSelector('[data-testid=show-solo]');
    await p.click('[data-testid=show-solo]');
  }
  await ctx.close();
}
await browser.close();
if (problems.length) {
  console.error('PROBLEMS\n' + problems.join('\n'));
  process.exit(1);
}
console.log('all solo games fine,', LANG);
