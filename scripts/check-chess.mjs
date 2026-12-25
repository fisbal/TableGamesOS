// Live check: a 3D chess game against a robot on PC, plus phone and tablet screenshots.
// Run with: node --import tsx scripts/check-chess.mjs   (same servers as check-play.mjs)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/chess';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const sq = (n) => 'abcdefgh'.indexOf(n[0]) + (Number(n[1]) - 1) * 8;

async function open(viewport, mobile) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', 'Martin');
  await p.click('[data-testid=create-chess]');
  await p.waitForSelector('[data-testid=room-code]', { timeout: 15000 });
  await p.click('[data-testid=add-bot]');
  await p.getByRole('button', { name: /L’hôte joue les Blancs|Host plays White/ }).click();
  await p.screenshot({ path: `${OUT}/lobby-${viewport.width}.png` });
  await p.click('[data-testid=start]');
  await p.waitForSelector('[data-testid=board3d] canvas');
  await p.waitForFunction(() => !!document.querySelector('[data-testid=board3d]')?.board3d);
  await p.waitForTimeout(900);
  return p;
}

async function tap(p, name) {
  const pt = await p.evaluate((s) => document.querySelector('[data-testid=board3d]').board3d.screenOf(s), sq(name));
  await p.mouse.click(pt.x, pt.y);
  await p.waitForTimeout(120);
}
async function myMove(p, from, to) {
  await p.waitForSelector('.chess-status.is-mine', { timeout: 20000 });
  await p.waitForFunction(() => !document.querySelector('[data-testid=board3d]').board3d.busy);
  await tap(p, from);
  await tap(p, to);
}

// PC: play a few opening moves, select a piece for a screenshot, turn to top view, resign.
const pc = await open({ width: 1440, height: 900 }, false);
await pc.screenshot({ path: `${OUT}/pc-start.png` });
await myMove(pc, 'e2', 'e4');
await pc.waitForFunction(() => document.querySelectorAll('[data-testid=moves] li').length >= 1);
await myMove(pc, 'g1', 'f3');
await pc.waitForTimeout(300);
await pc.screenshot({ path: `${OUT}/pc-mid-move.png` });
await myMove(pc, 'f1', 'c4');
await pc.waitForSelector('.chess-status.is-mine', { timeout: 20000 });
await pc.waitForTimeout(700);
await tap(pc, 'd2');
await pc.waitForTimeout(400);
await pc.screenshot({ path: `${OUT}/pc-selected.png` });
await tap(pc, 'd2');
const moves = await pc.locator('[data-testid=moves] li').count();
if (moves < 3) throw new Error('chess: moves did not register, rows=' + moves);
await pc.click('[data-testid=view]');
await pc.waitForTimeout(900);
await pc.screenshot({ path: `${OUT}/pc-top.png` });
await pc.click('[data-testid=resign]');
await pc.click('[data-testid=resign-yes]');
await pc.waitForSelector('[data-testid=end]', { timeout: 10000 });
await pc.screenshot({ path: `${OUT}/pc-end.png` });
console.log('chess pc:', await pc.locator('.end-title').innerText(), '·', await pc.locator('.end-reason').innerText(), '· rows', moves);
await pc.click('[data-testid=peek]');
await pc.waitForTimeout(300);
await pc.screenshot({ path: `${OUT}/pc-peek.png` });

// Phone and tablet: layout and first move
for (const [w, h, label] of [[390, 844, 'phone'], [820, 1180, 'tablet']]) {
  const p = await open({ width: w, height: h }, true);
  await p.screenshot({ path: `${OUT}/${label}-start.png` });
  await myMove(p, 'd2', 'd4');
  await p.waitForFunction(() => document.querySelectorAll('[data-testid=moves] .mv').length >= 2 && document.querySelectorAll('[data-testid=moves] .mv')[1].textContent, null, { timeout: 20000 });
  await p.waitForSelector('.chess-status.is-mine', { timeout: 20000 });
  await p.waitForTimeout(800);
  await tap(p, 'c1');
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/${label}-play.png` });
  console.log(`chess ${label}: ok`);
}
await browser.close();
