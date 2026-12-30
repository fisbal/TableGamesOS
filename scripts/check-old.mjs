// Live check: the TV on an old web engine (Martin, 2026-12-29: a TV stick with Chrome 108 was refused). Two TVs watch the same table, an old engine and
// today's: every part must stand at the same place, with a colour where the other has one. Then the winners' show, the sounds and the TV's own number.
// ENGINE=108 (105, 94) · GAMES= · ONLY=games|show|box · SHOTS=. Same servers as check-play.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { oldEngine } from './old-engine.mjs';
import { skipShow } from './skip-show.mjs';

const U = process.env.APP_URL || 'http://localhost:5173/', OUT = process.env.SHOTS || 'screens/old', V = process.env.ENGINE || '108', only = process.env.ONLY;
const id = (x) => `[data-testid="${x}"]`, SOLO = ['klondike', 'spider', 'mahjong', 'sudoku', 'blocks'];
fs.mkdirSync(OUT, { recursive: true });
const args = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'];
const today = await chromium.launch({ args }).catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args }));
const old = await chromium.launch({ executablePath: await oldEngine(V), args: [...args, '--headless', '--use-gl=swiftshader'] });
console.log('the old TV:', old.version(), ' the other one:', today.version());
const errors = [], must = (ok, what) => (ok ? console.log('ok  ', what) : errors.push(what));

async function page(b, viewport, name, { mobile = false, show = false } = {}) {
  const c = await b.newContext({ viewport, isMobile: mobile, hasTouch: mobile, locale: 'fr-CA' });
  if (!show) await skipShow(c);
  await c.addInitScript(() => {
    localStorage.setItem('tgos.lang', 'fr');
    for (const k of ['surpass', 'jokero', 'finalo', 'trento', 'chevaux', 'loto', 'gribouille']) localStorage.setItem(`tgos.${k}.coach`, '1');
    for (const k of ['gifts', 'gold']) localStorage.setItem('tgos.trento.coach.' + k, '1');
  });
  const p = await c.newPage();
  p.setDefaultTimeout(30000);
  p.on('pageerror', (e) => /localStorage/.test(e.message) || errors.push(`${name}: ${e.message}`));
  return p;
}
const frame = (tv) => tv.frames().find((f) => /tvframe/.test(f.url()));
/** waits for something in the TV's frame; Playwright's own waiting needs Chrome 105 */
async function there(tv, sel, ms = 30000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await tv.waitForTimeout(150)) if (await frame(tv)?.evaluate((s) => !!document.querySelector(s), sel).catch(() => false)) return;
  throw new Error('not on the TV: ' + sel);
}
/** what the eye sees: where the parts of the table stand, and whether they have a colour */
const look = (tv) =>
  frame(tv).evaluate(() => {
    const out = {};
    const all = document.querySelectorAll('.topbar, .felt, .felt > *, .felt > * > *, .tvt > *, .tvt-seat, .tvt-face, .tvt-face i, .tvt-plate, .tvt-mid > *, .ch-list li, .ch-list li > *, .chess-side > *, .lo-seat, .lo-card, .lo-cell, .gr-seat, .avatar, .solo-stage, .tr-shield, .die, .shelf-game');
    all.forEach((e, i) => {
      if (e.closest('.fx, canvas') || e.getAnimations({ subtree: false }).some((a) => a.playState === 'running')) return;
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      if (r.width) out[i + ' ' + e.className] = [r.x, r.y, r.width, r.height].map(Math.round).concat(s.backgroundImage !== 'none' || s.backgroundColor !== 'rgba(0, 0, 0, 0)' ? 1 : 0);
    });
    return { n: all.length, out };
  });

async function game(g) {
  const alone = SOLO.includes(g), p = await page(today, { width: 390, height: 844 }, g + ' phone', { mobile: true });
  const a = await page(old, { width: 1280, height: 720 }, `${g} on ${V}`), b = await page(today, { width: 1280, height: 720 }, g + ' today');
  await p.goto(U);
  await p.fill(id('name'), 'Martin');
  await p.click(id(alone ? 'open-table' : 'create-' + g));
  const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  if (!alone) for (let i = 0; i < Number(process.env.BOTS || 3) && (await p.locator(id('add-bot')).isVisible()); i++) await p.click(id('add-bot')), await p.waitForTimeout(150);
  for (const tv of [a, b]) await tv.goto(U + '?tv=' + code);
  for (const tv of [a, b]) await there(tv, id('tv-lobby'));
  if (alone) {
    await p.locator(id('pad-on')).tap();
    await p.locator(id('pick-' + g)).tap();
    for (const tv of [a, b]) await there(tv, `.shelf-game.is-on[data-pick=pick-${g}]`);
    await p.locator(id('pad-second')).tap();
  } else await p.click(id('start'));
  for (const tv of [a, b]) await there(tv, '.tv.is-playing');
  await p.waitForTimeout(5000);
  // robots may move between the two looks: the best of several counts
  let bad = null, n = 0;
  for (let i = 0; i < 14 && !(bad && !bad.length); i++) {
    const [x, y] = await Promise.all([look(a), look(b)]);
    if (x.n === y.n) {
      const now = Object.keys(y.out).filter((k) => x.out[k] && y.out[k].some((v, j) => Math.abs(v - x.out[k][j]) > (j < 4 ? 4 : 0))).map((k) => `${k} ${x.out[k]} / ${y.out[k]}`);
      n = Object.keys(y.out).length;
      if (!bad || now.length < bad.length) bad = now;
    }
    if (bad?.length !== 0) await p.waitForTimeout(700);
  }
  for (const [tv, who] of [[a, V], [b, 'today']]) await tv.screenshot({ path: `${OUT}/${g}-${who}.png` });
  must(bad && !bad.length && n > 5, `${g}: ${n} parts stand as on a recent TV${bad?.length ? `, but not ${bad.length}: ${bad.slice(0, 4).join(' | ')}` : ''}`);
  must(await frame(a).evaluate(() => window.audible?.() && document.styleSheets.length > 0), `${g}: the old TV can be heard`);
  for (const x of [p, a, b]) await x.context().close();
}
/** a chess game given up: the cup, the stage and the results, in real 3D */
async function show() {
  const p = await page(today, { width: 390, height: 844 }, 'show phone', { mobile: true }), a = await page(old, { width: 960, height: 540 }, `show on ${V}`, { show: true });
  await p.goto(U);
  await p.fill(id('name'), 'Martin');
  await p.click(id('create-chess'));
  const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await p.click(id('add-bot'));
  await a.goto(U + '?tv=' + code);
  await there(a, id('tv-lobby'));
  await p.click(id('start'));
  await p.click(id('resign'));
  await p.click(id('resign-yes'));
  await there(a, '.pod-stage canvas', 60000);
  await a.waitForTimeout(9000);
  await a.screenshot({ path: `${OUT}/show-${V}.png` });
  await there(a, '[data-over]', 90000);
  await a.waitForTimeout(1500);
  await a.screenshot({ path: `${OUT}/show-end-${V}.png` });
  must((await frame(a).evaluate(() => window.heard.filter((h) => h.played).length)) > 0, `the winners' show plays, with its sounds`);
}
/** the TV app's first screen, and the page that is still refused */
async function box() {
  const a = await page(old, { width: 960, height: 540 }, `box on ${V}`), b = await page(today, { width: 960, height: 540 }, 'box today');
  for (const x of [a, b]) await x.goto(U + '?tvbox=1');
  for (const x of [a, b]) await x.waitForTimeout(3000);
  for (const [x, who] of [[a, V], [b, 'today']]) await x.screenshot({ path: `${OUT}/box-${who}.png` });
  must(!(await a.$('#too-old')), 'the TV app opens');
  must(/\d{3}\s?\d{3}/.test(await a.evaluate(() => document.body.innerText)), 'and shows its number');
}
const jobs = { box, show };
if (!only || only === 'games') {
  const all = (process.env.GAMES || 'finalo,cascade,greedy,trento,surpass,jokero,chess,checkers,chevaux,lettra,loto,gribouille,klondike,spider,mahjong,sudoku,blocks').split(',');
  const line = [...all];
  await Promise.all(Array.from({ length: Number(process.env.SIDE || 4) }, async () => { for (let g; (g = line.shift()); ) await game(g).catch((e) => errors.push(`${g}: ${e.message.slice(0, 300)}`)); }));
}
for (const [k, f] of Object.entries(jobs)) if (!only || only === k) await f().catch((e) => errors.push(`${k}: ${e.message.slice(0, 300)}`));
await old.close();
await today.close();
if (errors.length) console.error('PROBLEMS\n' + errors.join('\n')), process.exit(1);
console.log('old engine check passed');
