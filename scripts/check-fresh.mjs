// The site moves to a new version by itself on the home screen, and never during a game.
// Serves the built app twice (old, then "new") with GitHub Pages' caching. Run after a build: DIST=dist-check node scripts/check-fresh.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const dist = process.env.DIST || 'dist-check';
const index = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const entry = /assets\/index-[\w-]+\.js/.exec(index)[0];
let isNew = false;
let stuck = false; // the server announces a version but the page still gets the old one
const types = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((q, r) => {
  const url = new URL(q.url, 'http://x');
  const file = url.pathname.slice(1).replace('index-new.js', path.basename(entry));
  if (!file) {
    const fresh = isNew && !(stuck && !url.searchParams.has('fresh'));
    r.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'max-age=600' });
    return r.end(fresh ? index.replace(entry, 'assets/index-new.js') : index);
  }
  const f = path.join(dist, path.normalize(file));
  if (!fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
  r.end(fs.readFileSync(f));
});
await new Promise((ok) => server.listen(4190, '127.0.0.1', ok));
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const version = (p) => p.evaluate(() => /index-[\w-]+\.js/.exec(Array.from(document.scripts, (s) => s.src).join())[0]);
const must = (ok, what) => {
  if (!ok) throw new Error('check-fresh: ' + what);
  console.log('ok:', what);
};
const url = 'http://127.0.0.1:4190/';

for (const mode of ['home', 'game', 'stuck']) {
  isNew = false;
  stuck = mode === 'stuck';
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  let loads = 0;
  p.on('load', () => loads++);
  await p.goto(url);
  await p.waitForSelector('[data-testid=name]');
  if (mode === 'game') await p.click('[data-testid=solo-klondike]');
  await p.waitForTimeout(500);
  isNew = true;
  if (mode === 'game') {
    await p.clock.install();
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForTimeout(1500);
    must(loads === 1 && (await version(p)) !== 'index-new.js', 'a game in progress is left alone');
  } else {
    const q = await ctx.newPage(); // opening the link again gets the saved copy first
    let again = 0;
    q.on('load', () => again++);
    await q.goto(url);
    await q.waitForTimeout(3000);
    if (mode === 'home') must((await version(q)) === 'index-new.js' && again === 2, 'the home screen moves to the new version once');
    else must(again <= 2, 'no reload loop when the server is behind');
  }
  await ctx.close();
}
await browser.close();
server.close();
