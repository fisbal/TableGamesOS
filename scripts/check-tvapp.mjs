// Live check of our TV app (tvapp/, debug build) on an emulated Android TV (adb): it opens from the TV's home row, shows its number, a phone page
// sends it a table and starts a game, the remote's Back returns to the number, and once more leaves the app. Starts its own servers.
// ONLY=number stops before the table.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';

const PKG = 'com.martinb.tablegamestv', OUT = 'screens/tvapp', URL = 'http://127.0.0.1:4173/';
fs.mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 27 }).replace(/\r/g, '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const photo = (n) => fs.writeFileSync(`${OUT}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
const id = (x) => `[data-testid=${x}]`;
async function until(what, fn, s = 60) {
  const end = Date.now() + s * 1000;
  let last;
  while (Date.now() < end) {
    try {
      if ((last = await fn())) return last;
    } catch (e) {
      last = e.message;
    }
    await wait(600);
  }
  throw new Error(`${what}: not after ${s} s (${last})`);
}
/** runs code in the TV's page */
async function tv(code) {
  const pid = adb('shell', 'pidof', PKG).trim().split(' ')[0];
  adb('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid);
  const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((p) => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = () => no(new Error('no line')))));
    return await new Promise((ok, no) => {
      setTimeout(() => no(new Error('no answer')), 15000).unref();
      ws.onmessage = (e) => ok(JSON.parse(e.data).result?.result?.value);
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, returnByValue: true } }));
    });
  } finally {
    ws.close();
  }
}

const kids = [spawn('node', ['scripts/peer-server.mjs']), spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'])];
let browser;
try {
  await until('servers', async () => (await fetch(URL)).ok);
  adb('reverse', 'tcp:4173', 'tcp:4173');
  adb('reverse', 'tcp:9000', 'tcp:9000');
  // A fresh Android TV restarts Google's Play services a few seconds after it started, and Android then ends every app that has asked them for a font (any web
  // page does): "Killing com.martinb.tablegamestv: depends on provider ... FontsProvider in dying proc". A Fire TV stick has no Play services at all.
  // (The plain Android of the "table" check keeps them: without them it covers the page with notices.)
  if (adb('shell', 'pm', 'list', 'features').includes('android.software.leanback')) console.log(adb('shell', 'pm', 'disable-user', '--user', '0', 'com.google.android.gms').trim());
  adb('install', '-r', 'tvapp/app/build/outputs/apk/debug/app-debug.apk');
  const row = adb('shell', 'cmd', 'package', 'query-activities', '--brief', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LEANBACK_LAUNCHER');
  if (!row.includes(PKG)) throw new Error('not in the TV’s row of apps');
  adb('shell', 'am', 'start', '-n', `${PKG}/com.martinb.tabletv.MainActivity`, '--es', 'url', `${URL}?tvbox=1`);
  console.log('browser of the TV:', await until('page', () => tv('navigator.userAgent')));
  const waiting = () => tv(`document.querySelector('.box-line[data-up]') && document.querySelector('.box-number').textContent.replace(/\\D/g, '')`);
  const number = await until('number', waiting, 90).catch(async (e) => {
    photo('no-number');
    throw new Error(e.message + ' · the TV says: ' + (await tv('document.body.innerText').catch(() => '')));
  });
  await wait(1500);
  photo('1-number');
  console.log('number', number, 'drawn at', await tv('innerWidth + "x" + innerHeight'));

  if (process.env.ONLY !== 'number') {
    browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-CA' });
    await skipShow(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    await p.goto(URL);
    await p.fill(id('name'), 'Martin');
    // Finalo: the emulator's software graphics (the emulator, not the app) stop when they draw Greedy's table
    await p.click(id('create-finalo'));
    await p.click(id('add-bot'));
    await p.click(id('tv'));
    await p.fill(id('tv-number'), number);
    await p.click(id('tv-send'));
    await p.locator(`${id('tv-box-' + number)}[aria-pressed=true]`).waitFor();
    console.log('the phone calls this TV:', (await p.locator(id('tv-box-' + number)).innerText()).split('\n')[0]);
    const inside = (css) => tv(`!!document.querySelector('iframe')?.contentDocument?.querySelector('${css}')`);
    await until('table on the TV', () => inside('[data-testid=tv-lobby]'), 90);
    await until('pictures on the TV', () => tv(`[...document.querySelector('iframe').contentDocument.images].every((i) => i.complete && i.naturalWidth)`));
    await wait(4000);
    photo('2-lobby');
    console.log('the table is on the TV');

    await tv(`(() => { const f = window.__tvBack; window.heard = 0; window.__tvBack = () => (window.heard++, f()); return true })()`);
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    const again = await until('number again', waiting).catch(async (e) => {
      throw new Error(`${e.message} · Back reached the page ${await tv('window.heard').catch(() => '?')} times`);
    });
    if (again !== number) throw new Error('another number');
    console.log('Back returns to the number');
    // the phone still has this TV in its list: one tap lets it go, one more sends the table again
    await p.click(id('tv-box-' + number));
    await p.locator(`${id('tv-box-' + number)}[aria-pressed=false]:enabled`).waitFor();
    await p.click(id('tv-box-' + number));
    await until('table again', () => inside('[data-testid=tv-lobby]'), 90);
    console.log('one tap brings the table back');
    await p.locator(id('tv-modal')).getByRole('button', { name: 'Fermer' }).click();
    await p.click(id('start'));
    await until('game on the TV', () => inside('.tv.is-playing'));
    await wait(6000);
    photo('3-game');
    console.log('the game is on the TV');

    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    await until('number after the game', waiting);
    console.log('Back returns to the number after a game too');
  }
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await until('the app is left', () => !adb('shell', 'dumpsys', 'activity', 'activities').match(/ResumedActivity.*tablegamestv/));
  console.log('Back leaves the app\nTV app check passed');
} catch (e) {
  // the emulator itself stopped (its software graphics): the workflow starts another one, once
  if (!adb('devices').includes('\tdevice')) fs.writeFileSync('emulator-stopped', '');
  try {
    photo('problem');
    // how the app ended, when it is gone: its crash (Android needs a moment to write it down), or what the system says of it
    await wait(5000);
    console.error('CRASHES\n' + adb('logcat', '-b', 'crash', '-d').slice(-5000));
    console.error('OUR APP\n' + adb('logcat', '-b', 'all', '-d').split('\n').filter((x) => /tablegamestv|TableTV|lowmemorykiller|surfaceflinger.*(died|abort)|Fatal signal|F DEBUG|am_(kill|proc_died|crash)|has died|webviewupdate/i.test(x)).slice(-80).join('\n').slice(-12000));
    console.error(adb('logcat', '-d', '-s', 'TableTV', 'chromium', 'AndroidRuntime').slice(-3000));
  } catch {}
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  kids.forEach((k) => k.kill());
}
process.exit();
