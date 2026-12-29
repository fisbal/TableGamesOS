// Live check in the real Chrome of an emulated Android phone (adb) with "Desktop site" on for every site, as on Martin's Samsung: what a script
// that only pretends to be a phone does not show (the browser's own zoom, the keyboard). Starts its own servers. LIVE=1 also looks at the
// published site first, for comparison, without judging it.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';

const PKG = 'com.android.chrome', OUT = 'screens/chrome', HOME = 'http://127.0.0.1:4173/';
fs.mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8' }).replace(/\r/g, '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let shots = 0;
const photo = (n) => fs.writeFileSync(`${OUT}/${String(shots++).padStart(2, '0')}-${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
async function until(what, fn, s = 60) {
  const end = Date.now() + s * 1000;
  let last;
  while (Date.now() < end) {
    try {
      if ((last = await fn())) return last;
    } catch (e) {
      last = e.message;
    }
    await wait(500);
  }
  photo('stopped');
  throw new Error(`${what}: not after ${s} s (${last})`);
}
/** the address last opened: the other tabs sleep and give no answer */
let want = '';
/** runs code in the page that Chrome shows */
async function page(code) {
  adb('forward', 'tcp:9333', 'localabstract:chrome_devtools_remote');
  const p = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((x) => x.type === 'page' && x.url.split(/[?#]/)[0] === want);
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
const doc = `(document.querySelector('iframe')?.contentDocument ?? document)`;
const has = (q) => page(`!!${doc}.querySelector('${q}')`);
const measures = () => page(`(() => { const v = visualViewport, f = document.querySelector('iframe'), b = f?.getBoundingClientRect(); return { inner: [innerWidth, innerHeight], screen: [screen.width, screen.height], outer: [outerWidth, outerHeight], dpr: devicePixelRatio, zoom: +v.scale.toFixed(3), seen: [v.offsetLeft, v.offsetTop, v.width, v.height].map(Math.round), frame: b && [b.left, b.top, b.width, b.height].map(Math.round), in: f && [f.contentWindow.innerWidth, f.contentWindow.innerHeight] }; })()`);
/** where on the glass something stands: the page starts under Chrome's bar */
let top = 0;
async function tap(q) {
  // found by touching, not by asking for its box: before Chrome 128 the box of something under CSS zoom is told in other pixels
  const [x, y] = await page(`(() => { const f = document.querySelector('iframe'), w = f?.contentWindow ?? window, d = ${doc}, v = visualViewport, hit = []; for (let y = 2; y < w.innerHeight; y += 6) for (let x = 2; x < w.innerWidth; x += 6) if (d.elementFromPoint(x, y)?.closest('${q}')) hit.push([x, y]); if (!hit.length) return [0, 0]; let [x, y] = hit[hit.length >> 1]; if (f) { const o = f.getBoundingClientRect(), k = o.width / w.innerWidth; x = o.left + x * k; y = o.top + y * k; } const g = ${W} / v.width; return [(x - v.offsetLeft) * g, (y - v.offsetTop) * g]; })()`);
  ok(x > 0, q + ' can be touched');
  await page(`(() => { window.__hit = []; for (const [n, w] of [['top', window], ['frame', document.querySelector('iframe')?.contentWindow]]) w?.addEventListener('pointerdown', (e) => __hit.push(n + ' ' + Math.round(e.clientX) + ',' + Math.round(e.clientY) + ' ' + (e.target.dataset?.testid || e.target.className || e.target.tagName)), true); })()`);
  adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y + top)));
  await wait(1500);
  console.log('tap', q, Math.round(x), Math.round(y + top), await page('JSON.stringify(window.__hit)'));
}
/** alone: no keyboard over the page, so the frame is as high as what is seen */
async function fits(what, judge, alone = false) {
  const m = await measures();
  console.log(what, JSON.stringify(m));
  photo(what.replace(/\W+/g, '-'));
  const good = m.frame && Math.abs(m.frame[0] - m.seen[0]) <= 3 && Math.abs(m.frame[2] - m.seen[2]) <= 3 && Math.abs(m.frame[1] - m.seen[1]) <= 3 && m.frame[3] >= m.seen[3] - 3 && (!alone || m.frame[3] <= m.seen[3] + 3);
  if (judge) ok(good, what + ': the whole width on the screen');
}
const W = Number(adb('shell', 'wm', 'size').match(/(\d+)x\d+/)[1]);

const kids = [spawn('node', ['scripts/peer-server.mjs']), spawn('npx', ['vite', 'preview', '--port', '4173', '--host', '127.0.0.1'])];
try {
  await until('servers', async () => (await fetch(HOME)).ok);
  adb('root');
  await wait(3000);
  adb('wait-for-device');
  adb('reverse', 'tcp:4173', 'tcp:4173');
  adb('reverse', 'tcp:9000', 'tcp:9000');
  adb('shell', 'settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '1');
  console.log(adb('shell', 'dumpsys', 'package', PKG).match(/versionName=\S+/)?.[0]);
  adb('shell', 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; chmod 644 /data/local/tmp/chrome-command-line');
  adb('shell', 'am', 'set-debug-app', '--persistent', PKG);
  adb('shell', 'pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS'); // or Chrome asks for it over the page
  const open = async (u) => {
    want = u;
    try {
      for (const x of await (await fetch('http://127.0.0.1:9333/json')).json()) if (x.type === 'page') await fetch('http://127.0.0.1:9333/json/close/' + x.id);
    } catch {
      /* Chrome is not open yet */
    }
    adb('shell', 'am', 'start', '-n', PKG + '/com.google.android.apps.chrome.Main', '-a', 'android.intent.action.VIEW', '-d', u);
  };
  await open(HOME);
  await until('Chrome', () => has('body'), 90);
  await wait(4000);
  // "Desktop site" for every site, in Chrome's own settings
  const pref = `/data/data/${PKG}/app_chrome/Default/Preferences`;
  await until('settings', () => adb('shell', `ls ${pref} 2>/dev/null || true`).trim() !== '', 90); // written some seconds after the first page
  adb('shell', 'am', 'force-stop', PKG);
  const set = JSON.parse(adb('shell', 'cat', pref));
  ((set.profile ??= {}).default_content_setting_values ??= {}).request_desktop_site = 1;
  fs.writeFileSync('/tmp/prefs', JSON.stringify(set));
  const owner = adb('shell', 'stat', '-c', '%U:%G', pref).trim();
  adb('push', '/tmp/prefs', pref);
  adb('shell', `chown ${owner} ${pref}; restorecon ${pref}`);

  for (const [site, judge] of [...(process.env.LIVE ? [['https://fisbal.github.io/TableGamesOS/', false]] : []), [HOME, true]]) {
    const name = judge ? 'new' : 'live';
    await open(site + 'remote/');
    await until('controller', async () => (await has('[data-testid=remote-home]')), 90);
    await wait(2500);
    const m = await measures();
    if (judge) ok(m.inner[0] > 900, 'Chrome lays the page out for a computer');
    // Chrome's bar and the status bar: what the page does not have
    const H = Number(adb('shell', 'wm', 'size').match(/x(\d+)/)[1]);
    top = Number(process.env.TOP) || Math.round(await page(`(() => { const v = visualViewport; return ${H} - v.height * ${W} / v.width; })()`)) - Number(adb('shell', 'dumpsys', 'window').match(/navigationBars[^\n]*frame=\[0,(\d+)\]\[\d+,(\d+)\]/)?.slice(1).reduce((a, b) => b - a) || 0);
    console.log('bars', top);
    await fits(name + ' first', judge, true);
    await tap('[data-testid=name]');
    await wait(1500);
    await fits(name + ' keyboard', false);
    adb('shell', 'input', 'text', 'Martin');
    adb('shell', 'input', 'keyevent', '66');
    await wait(2500);
    await fits(name + ' after the name', judge);
    // two quick taps
    adb('shell', `input tap ${W / 2} ${Math.round(H * 0.3)}; input tap ${W / 2} ${Math.round(H * 0.3)}`);
    await wait(1200);
    await fits(name + ' two taps', judge);
    if (judge) {
      ok(await has('[data-testid=remote-code]'), 'the name is taken');
      await tap('[data-testid=key-1]');
      ok((await page(`${doc}.querySelector('[data-testid=remote-code]').value`)) === '1', 'a finger presses what it touches');
    }
    const board = () => page(`Number(${doc}.querySelector('.is-lcd')?.style.getPropertyValue('--lcd'))`);
    const before = await board();
    adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
    adb('shell', 'settings', 'put', 'system', 'user_rotation', '1');
    await wait(3000);
    await fits(name + ' sideways', judge, true);
    await wait(1500);
    photo(name + '-sideways-later');
    await wait(3000);
    photo(name + '-sideways-4500-later');
    adb('shell', 'settings', 'put', 'system', 'user_rotation', '0');
    await wait(3000);
    await fits(name + ' upright again', judge, true);
    await wait(1500);
    photo(name + '-upright-1500-later');
    await wait(3000);
    photo(name + '-upright-4500-later');
    console.log('board', await page(`(() => { const e = ${doc}.querySelector('.is-lcd'); if (!e) return ''; const z = e.style.getPropertyValue('--lcd'), r = []; for (const t of [0.9, 0.8, 0.7, 0.55]) { e.style.setProperty('--lcd', t); r.push([t, e.scrollHeight, e.clientHeight, e.scrollWidth, e.clientWidth]); } e.style.setProperty('--lcd', z); return JSON.stringify([r, e.style.cssText]); })()`));
    if (judge) ok((await board()) >= before, 'turned and back: as large as before ' + before + ' ' + (await board()));
    await open(site);
    await until('home', () => has('[data-testid=open-table]'));
    await wait(2000);
    await fits(name + ' whole game', judge, true);
  }
} catch (e) {
  errors.push(String(e.stack));
}
for (const k of kids) k.kill();
if (errors.length) {
  console.error('\nPROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('real Chrome check passed');
process.exit(0);
