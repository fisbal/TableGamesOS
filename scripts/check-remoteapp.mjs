// Live check of our Android app of the controller (remoteapp/) on an emulated phone (remoteapp-test.yml): it fills the screen, no zoom, turns, takes a
// name and a TV's number typed with fingers, Back returns from the whole game, then a table on the TV. Prints a contact sheet's pictures to screens/remoteapp.
import { chromium } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';

const OUT = 'screens/remoteapp', HOME = 'http://127.0.0.1:4173/', APP = 'com.martinb.tablegamesremote';
fs.mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 30000 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let shots = 0;
const photo = (n) => fs.writeFileSync(`${OUT}/${String(shots++).padStart(2, '0')}-${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26, timeout: 30000 }));
async function until(what, fn, s = 60) {
  const end = Date.now() + s * 1000;
  let last;
  while (Date.now() < end) {
    try {
      if ((last = await fn())) return last;
    } catch (e) {
      last = e.message;
    }
    await wait(700);
  }
  throw new Error(`${what}: not after ${s} s (${last})`);
}
/** runs code in the page that the app shows */
async function page(code) {
  const pid = adb('shell', 'pidof', APP).trim();
  adb('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid);
  const p = (await (await fetch('http://127.0.0.1:9222/json', { headers: { connection: 'close' } })).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  try {
    await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = () => no(new Error('no line')))));
    return await new Promise((ok, no) => {
      setTimeout(() => no(new Error('no answer')), 15000).unref();
      ws.onmessage = (e) => { const r = JSON.parse(e.data).result; r?.exceptionDetails ? no(new Error(r.exceptionDetails.exception?.description)) : ok(r?.result?.value); };
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, returnByValue: true, awaitPromise: true } }));
    });
  } finally {
    ws.close();
  }
}
const errors = [];
const ok = (c, m) => (c ? console.log('ok', m) : (errors.push(m), console.error('FAIL', m)));
const has = (q) => page(`!!document.querySelector('${q}')`);
/** a real finger on the glass; the app fills it, only a camera's strip may be left out */
async function tap(q) {
  const at = await page(`(() => { const hit = []; for (let y = 2; y < innerHeight; y += 5) for (let x = 2; x < innerWidth; x += 5) if (document.elementFromPoint(x, y)?.closest('${q}')) hit.push([x, y]); const h = hit[hit.length >> 1]; return h && [h[0] * devicePixelRatio, h[1] * devicePixelRatio]; })()`);
  if (!at) throw new Error(q + ' cannot be touched');
  const [x, y] = at, [W, H] = size(), v = await page('[innerWidth * devicePixelRatio, innerHeight * devicePixelRatio]');
  // Android leaves the camera's strip out at the top, or at the left when lying
  adb('shell', 'input', 'tap', String(Math.round(x + W - v[0])), String(Math.round(y + H - v[1])));
  await wait(900);
}
let lying = false;
function size() {
  const [w, h] = [...adb('shell', 'wm', 'size').matchAll(/(\d+)x(\d+)/g)].at(-1).slice(1).map(Number);
  return lying ? [h, w] : [w, h];
}
async function fills(what) {
  const m = await page(`({ w: innerWidth * devicePixelRatio, h: innerHeight * devicePixelRatio, zoom: visualViewport.scale, wide: document.documentElement.scrollWidth <= innerWidth + 1, frame: !!document.querySelector('iframe') })`);
  const [W, H] = size();
  console.log(what, JSON.stringify(m), W, H);
  photo(what.replace(/\W+/g, '-'));
  ok(m.w > W * 0.93 && m.h > H * 0.93 && Math.abs(m.zoom - 1) < 0.01 && m.wide && !m.frame, what + ': the whole screen, no zoom');
}

const kids = [spawn('node', ['scripts/peer-server.mjs']), spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'])];
// the emulated phone cannot look up the names behind which a browser hides this computer's address
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
try {
  await until('servers', async () => (await fetch(HOME)).ok);
  adb('reverse', 'tcp:4173', 'tcp:4173');
  adb('reverse', 'tcp:9000', 'tcp:9000');
  adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
  // Android's own words about the full screen, once per phone: they would take what is typed
  adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');
  adb('shell', 'settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '1');
  // On a fresh emulated phone Google's own services renew themselves in the middle of the test, and Android then ends every app that used
  // one of them, ours too (exit reason "DEPENDENCY DIED", seen on Android 14). Our app does not need them.
  adb('shell', 'pm', 'disable-user', '--user', '0', 'com.google.android.gms');
  adb('install', '-r', 'remoteapp/app/build/outputs/apk/debug/app-debug.apk');
  // the same phone with half as many dots: a whole table at full size stops the emulator itself (its software graphics)
  adb('shell', 'wm', 'size', '540x1170');
  adb('shell', 'wm', 'density', '220');
  await wait(3000);
  // a TV of this computer
  const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-CA' })).newPage();
  await tv.addInitScript(() => (window.TableTV = { name: () => 'Living room' }));
  await tv.goto(HOME + '?tvbox=1');
  await tv.locator('.box-line[data-up]').waitFor();
  const number = (await tv.locator('[data-testid=box-number]').innerText()).replace(/\D/g, '');

  adb('shell', 'am', 'start', '-n', APP + '/com.martinb.tableremote.MainActivity', '--es', 'url', HOME + 'remote/');
  await until('the controller', () => has('[data-testid=remote-home]'), 90);
  await wait(3000);
  await fills('first');
  ok(await has('.pad-stick'), 'a console at once');
  ok(!(await has('[data-testid=remote-how],[data-testid=remote-install]')), 'the app does not offer itself');
  await until('the field has the finger', async () => (await tap('[data-testid=name]'), await page(`document.activeElement?.dataset.testid === 'name'`)));
  await wait(2500);
  adb('shell', 'input', 'text', 'Martin');
  photo('keyboard');
  adb('shell', 'input', 'keyevent', '66');
  await until('the name', () => has('[data-testid=remote-code]'));
  await wait(1500);
  const [W, H] = size();
  adb('shell', `input tap ${W / 2} ${Math.round(H * 0.93)}; input tap ${W / 2} ${Math.round(H * 0.93)}`);
  await wait(1200);
  await fills('two quick taps');
  adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
  adb('shell', 'settings', 'put', 'system', 'user_rotation', '1');
  lying = true;
  await wait(5000);
  console.log(adb('shell', 'dumpsys', 'window').split('\n').filter((l) => /mCurrentAppOrientation|mUserRotation|mLastOrientation|mRotation=/.test(l)).join(' ').slice(0, 600));
  await fills('sideways');
  adb('shell', 'settings', 'put', 'system', 'user_rotation', '0');
  lying = false;
  await wait(5000);
  await fills('upright again');
  await page(`document.activeElement?.blur()`);
  for (const k of number) await tap(`[data-testid=key-${k}]`);
  await until('the TV in the list', () => has('[data-testid=remote-go-' + number + ']'));
  await wait(1500);
  await fills('my TVs');
  adb('shell', 'am', 'force-stop', APP);
  adb('shell', 'am', 'start', '-n', APP + '/com.martinb.tableremote.MainActivity', '--es', 'url', HOME + 'remote/');
  await until('its TVs', () => has('[data-testid=remote-home]'), 60);
  await wait(3000);
  ok(await page(`document.body.innerText.includes('Living room')`), 'opened again: it knows the TV');
  await fills('opened again');
  // the whole game and back
  await tap('[data-testid=pad-menu]');
  await wait(800);
  await tap('.rem-whole');
  await until('the whole game', () => has('[data-testid=open-table]'));
  await wait(2000);
  await fills('whole game');
  adb('shell', 'input', 'keyevent', '4');
  await until('back on the controller', () => has('[data-testid=remote-home]'));
  ok(true, 'Back returns to the controller');

  // Last, a table for the TV. Several emulated phones stopped by themselves here (their software graphics): said, and not held against the app.
  try {
    await tap('[data-testid=remote-go-' + number + ']');
    await until('the console with a table', () => has('[data-testid=pad]'));
    await tv.frameLocator('iframe').locator('[data-testid=tv-lobby]').waitFor({ timeout: 90000 });
    ok(true, 'the TV shows the choice of games');
    await wait(5000);
    await fills('table for the TV');
    await tv.screenshot({ path: `${OUT}/${String(shots++).padStart(2, '0')}-the-tv.png` });
    // the app comes back where it was
    adb('shell', 'input', 'keyevent', '3');
    await wait(3000);
    adb('shell', 'am', 'start', '-n', APP + '/com.martinb.tableremote.MainActivity');
    await wait(2000);
    ok(await page(`!!document.querySelector('.pad-stick')`), 'still at the table after a look at something else');
  } catch (e) {
    if (adb('devices').includes('\tdevice')) throw e;
    console.log('NOT CHECKED: the table on the TV, the emulated phone stopped by itself');
  }
} catch (e) {
  errors.push(String(e.stack));
  try { if (!adb('devices').includes('\tdevice')) fs.writeFileSync('emulator-stopped', ''); } catch { /* no phone */ }
  try { photo('stopped'); } catch { /* no phone */ }
  // how the app ended, when it is gone: its crash, or what the system says of it
  try { console.log('HOW IT ENDED\n' + adb('shell', 'dumpsys', 'activity', 'exit-info', APP).slice(0, 5000) + adb('shell', 'cat', '/proc/meminfo').slice(0, 400)); } catch { /* no phone */ }
  // everything the phone said in the two seconds before the app was gone
  try {
    const all = adb('logcat', '-b', 'all', '-d').split('\n'), at = all.findLastIndex((x) => x.includes(APP) && /has died|app died/.test(x));
    if (at > 0) console.log('BEFORE IT ENDED\n' + all.slice(Math.max(0, at - 90), at + 3).map((x) => x.slice(6, 260)).join('\n'));
  } catch { /* no phone */ }
  try { console.log('CRASHES\n' + adb('logcat', '-b', 'crash', '-d').slice(-6000)); } catch { /* no phone */ }
  try { console.log('THE SYSTEM\n' + adb('logcat', '-d').split('\n').filter((x) => /tablegamesremote|lowmemorykiller|has died|surfaceflinger.*(died|abort)|Killing/i.test(x)).slice(-40).join('\n').slice(-7000)); } catch { /* no phone */ }
  try { console.log(adb('logcat', '-d', '-s', 'TableRemote', 'chromium', 'AndroidRuntime').slice(-3000)); } catch { /* no phone */ }
}
await browser.close();
for (const k of kids) k.kill();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('controller app check passed');
process.exit(0);
