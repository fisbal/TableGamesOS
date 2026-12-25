// Live check: 3D checkers against a robot (International 10×10 on PC, English 8×8 on phone, Canadian 12×12 on tablet).
// Run with: node --import tsx scripts/check-checkers.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/checkers';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));

async function open(viewport, mobile, variantRe) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', 'Martin');
  await p.click('[data-testid=create-checkers]');
  await p.waitForSelector('[data-testid=room-code]', { timeout: 15000 });
  await p.click('[data-testid=add-bot]');
  await p.getByRole('button', { name: variantRe }).click();
  await p.getByRole('button', { name: /L’hôte joue les clairs|Host plays Light/ }).click();
  await p.screenshot({ path: `${OUT}/lobby-${viewport.width}.png` });
  await p.click('[data-testid=start]');
  await p.waitForFunction(() => !!document.querySelector('[data-testid=board3d]')?.board3d);
  await p.waitForTimeout(900);
  return p;
}

async function tapSq(p, s) {
  const pt = await p.evaluate((s) => document.querySelector('[data-testid=board3d]').board3d.screenOf(s, 0.12), s);
  await p.mouse.click(pt.x, pt.y);
  await p.waitForTimeout(150);
}
/** Play `turns` of my moves (first legal move each time), tapping every square of the path. */
async function play(p, turns, label) {
  let done = 0;
  for (; done < turns; done++) {
    await p.waitForFunction(() => document.querySelector('.chess-status.is-mine') || document.querySelector('[data-over]'), null, { timeout: 30000 });
    if (await p.locator('[data-over]').count()) break;
    await p.waitForFunction(() => !document.querySelector('[data-testid=board3d]').board3d.busy);
    const before = await p.locator('[data-testid=moves] .mv').count();
    const legal = await p.evaluate(() => document.querySelector('[data-testid=board3d]').legal);
    const m = legal.find((x) => x.taken.length > 1) ?? legal[legal.length - 1];
    for (const s of m.path) await tapSq(p, s);
    await p.waitForFunction((b) => document.querySelectorAll('[data-testid=moves] .mv').length > b, before, { timeout: 10000 });
    if (m.taken.length && label) {
      await p.waitForTimeout(250);
      await p.screenshot({ path: `${OUT}/${label}-capture.png` });
      label = null;
    }
  }
  return done;
}

const pc = await open({ width: 1440, height: 900 }, false, /Internationales 10×10|International 10×10/);
await pc.screenshot({ path: `${OUT}/pc-start.png` });
// turn and zoom the board, lock it, then check a drag no longer moves it and moves still play
const cam = () => pc.evaluate(() => document.querySelector('[data-testid=board3d]').board3d.camera.position.toArray().map((x) => x.toFixed(3)).join());
const box = await pc.locator('[data-testid=board3d] canvas').boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
await pc.mouse.move(cx, cy); await pc.mouse.down(); await pc.mouse.move(cx + 160, cy + 40, { steps: 8 }); await pc.mouse.up();
await pc.mouse.wheel(0, -100);
await pc.waitForTimeout(800);
await pc.click('[data-testid=lock]');
const lockedAt = await cam();
await pc.mouse.move(cx, cy); await pc.mouse.down(); await pc.mouse.move(cx - 200, cy, { steps: 8 }); await pc.mouse.up();
await pc.mouse.wheel(0, 400);
await pc.waitForTimeout(500);
{ const now = await cam(); if (now !== lockedAt) throw new Error('camera moved while locked: ' + lockedAt + ' -> ' + now); }
await pc.screenshot({ path: `${OUT}/pc-locked.png` });
// the moves below tap real squares, so the locked view must show all of them
const hidden = await pc.evaluate(() => {
  const el = document.querySelector('[data-testid=board3d]');
  return Array.from({ length: 100 }, (_, s) => s).filter((s) => {
    const p = el.board3d.screenOf(s, 0.12);
    return document.elementFromPoint(p.x, p.y)?.tagName !== 'CANVAS';
  });
});
if (hidden.length) throw new Error('squares out of view: ' + hidden);
const n1 = await play(pc, 12, 'pc');
await pc.waitForTimeout(600);
await pc.screenshot({ path: `${OUT}/pc-play.png` });
await pc.click('[data-testid=view]');
if (await pc.locator('[data-testid=lock][aria-pressed=true]').count()) throw new Error('top view should free the camera');
await pc.waitForTimeout(900);
await pc.screenshot({ path: `${OUT}/pc-top.png` });
console.log('checkers pc: my moves', n1, '·', await pc.locator('[data-testid=status]').innerText());

for (const [w, h, label, re] of [[390, 844, 'phone', /Anglaises 8×8|English 8×8/], [820, 1180, 'tablet', /Canadiennes 12×12|Canadian 12×12/]]) {
  const p = await open({ width: w, height: h }, true, re);
  await p.screenshot({ path: `${OUT}/${label}-start.png` });
  const k = await play(p, 6, label);
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${OUT}/${label}-play.png` });
  console.log(`checkers ${label}: my moves`, k);
}
await browser.close();
