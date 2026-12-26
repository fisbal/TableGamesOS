// Live check: a long run on the table fits every screen, and a lost connection never spoils a game.
//   fit    runs of 10 and 12 cards on small phone, phone, tablet and PC, in French and English: nothing wider than the screen
//   robots signalling server lost against robots: no banner, the game goes on
//   guest  the same with a guest: the guest stays at the table; a guest who is cut off sees the banner above the buttons, not over them
//   reload the host's page reloads while the server still holds the old line: back at the table at once
// Run with: node --import tsx scripts/check-line.mjs   (same servers as check-play.mjs; ONLY=fit|robots|guest|reload)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import { makeState, cardOf } from '../src/games/surpass/logic.ts';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/line';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const want = (part) => !process.env.ONLY || process.env.ONLY.split(',').includes(part);
const fail = (msg) => {
  throw new Error(msg);
};

const DEVICES = {
  small: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true },
  phone: { viewport: { width: 360, height: 700 }, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  pc: { viewport: { width: 1440, height: 900 } },
};
let n = 0;
/** A saved Surpass table, as the host's device keeps it: my turn, against a run played by the robot. */
function table(run) {
  const code = 'LINE' + process.pid.toString(36).toUpperCase().slice(-2) + (n++).toString(36).toUpperCase();
  const s = makeState(['me', 'ada'], { mode: 'family', length: 'r3' }, () => 0.4);
  s.phase = 'play';
  s.turn = s.players.findIndex((p) => p.id === 'me');
  s.leader = s.firstLeader = 1 - s.turn;
  s.top = { cards: Array.from({ length: run }, (_, i) => cardOf(i % 3, 12 - run + i + (run < 12 ? 0 : 1))), shape: { kind: 'climb', size: run, top: run < 12 ? 11 : 12, pure: false }, by: 'ada' };
  s.lastPlayer = 1 - s.turn;
  s.players.find((p) => p.id === 'ada').hand.length = 14 - run;
  const seat = (id, name, more) => ({ id, name, token: 'tok-' + id, color: id === 'me' ? 0 : 3, connected: true, isHost: id === 'me', ...more });
  return { code, gameId: 'surpass', status: 'playing', players: [seat('me', 'Martin', { avatar: 'rex' }), seat('ada', '🤖 Ada', { bot: true, avatar: 'maya' })], options: { mode: 'family', length: 'r3', level: 2 }, state: s, winners: null, rev: 1, hostId: 'me' };
}

/** A device whose link to the signalling server can be cut and mended. */
async function device(kind, lang, room, token) {
  const ctx = await browser.newContext({ ...DEVICES[kind], deviceScaleFactor: Number(process.env.SCALE || 1), locale: lang });
  await skipShow(ctx);
  const line = { cut: false, open: new Set(), heard: [], drop: () => (line.open.forEach((w) => w.close()), line.open.clear()) };
  await ctx.routeWebSocket(/peerjs/, (ws) => {
    if (line.cut) return void ws.close();
    const server = ws.connectToServer();
    line.open.add(ws);
    server.onMessage((m) => {
      line.heard.push(JSON.parse(String(m)).type);
      ws.send(m);
    });
    ws.onClose(() => {
      line.open.delete(ws);
      server.close();
    });
  });
  await ctx.addInitScript(
    ([l, r, tok]) => {
      if (localStorage.getItem('tgos.lang')) return;
      localStorage.setItem('tgos.lang', l);
      localStorage.setItem('tgos.name', 'Martin');
      localStorage.setItem('tgos.surpass.coach', '1');
      if (tok) localStorage.setItem('tgos.line.' + r.code, JSON.stringify(tok));
      if (r) {
        localStorage.setItem('tgos.host.' + r.code, JSON.stringify(r));
        localStorage.setItem('tgos.last', JSON.stringify({ code: r.code, role: 'host' }));
      }
    },
    [lang, room ?? null, token ?? null],
  );
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.goto(URL + (room ? '?t=' + room.code : ''));
  if (room) await p.waitForSelector('.sp', { timeout: 15000 });
  return { p, ctx, line };
}
const cut = (d) => ((d.line.cut = true), d.line.drop());
const mend = (d) => (d.line.cut = false);

async function fit(kind, lang, run) {
  const d = await device(kind, lang, table(run));
  await d.p.waitForSelector(`[data-testid=pile-${run - 1}]`);
  await d.p.waitForTimeout(700);
  await d.p.screenshot({ path: `${OUT}/fit-${kind}-${lang}-${run}.png` });
  const m = await d.p.evaluate(() => {
    const box = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect());
    const [t] = box('.sp-table');
    const cards = box('.sp-pile-cards .scard');
    const hand = box('.sp-hand .scard');
    return {
      page: document.documentElement.scrollWidth,
      screen: document.documentElement.clientWidth,
      view: window.innerWidth,
      pile: cards.every((c) => c.left >= t.left - 1 && c.right <= t.right + 1),
      hand: hand.every((c) => c.left >= 0 && c.right <= document.documentElement.clientWidth),
      seen: Math.round(Math.min(...cards.slice(1).map((c, i) => c.left - cards[i].left))),
    };
  });
  console.log(`fit ${kind} ${lang} run of ${run}:`, JSON.stringify(m));
  await d.ctx.close();
  if (m.page > m.screen || m.view > m.screen || !m.pile || !m.hand) fail(`run of ${run} does not fit on ${kind}`);
}

async function robots() {
  const d = await device('phone', 'fr', table(10));
  cut(d);
  await d.p.waitForTimeout(5000);
  if (await d.p.locator('.netbar').count()) fail('banner shown in a game against robots');
  await d.p.click('[data-testid=spass]');
  await d.p.waitForFunction(() => !document.querySelector('[data-testid=pile-9]'), null, { timeout: 15000 });
  await d.p.screenshot({ path: `${OUT}/robots-offline.png` });
  await d.ctx.close();
  console.log('robots: no banner, the game goes on without a connection');
}

async function guest() {
  const h = await device('pc', 'en');
  await h.p.click('[data-testid=create-surpass]');
  const code = (await h.p.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).trim();
  const g = await device('phone', 'fr');
  await g.p.goto(URL + '?t=' + code);
  await g.p.fill('[data-testid=name]', 'Léa');
  await g.p.click('[data-testid=join]');
  await g.p.waitForSelector('[data-testid=room-code]', { timeout: 20000 });
  await h.p.click('[data-testid=start]');
  await Promise.all([h.p.waitForSelector('.sp'), g.p.waitForSelector('.sp')]);
  // the host loses the server only: the direct link to the guest must live on
  cut(h);
  await h.p.waitForTimeout(6000);
  for (const d of [h, g]) if (await d.p.locator('.netbar').count()) fail('banner although both are at the table');
  mend(h);
  await h.p.waitForTimeout(3000);
  // the guest is really cut off: the banner comes, and the buttons stay in view below it
  await h.p.goto(URL + 'icon-192.png');
  await g.p.waitForSelector('.netbar', { timeout: 30000 });
  await g.p.evaluate(() => window.scrollTo(0, 200));
  await g.p.waitForTimeout(300);
  const [bar, back] = await g.p.evaluate(() => ['.netbar', '[data-testid=back]'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
  await g.p.screenshot({ path: `${OUT}/guest-cut-off.png` });
  if (back.top < bar.bottom || bar.top !== 0) fail(`banner covers the buttons: ${bar.bottom} > ${back.top}`);
  await h.ctx.close();
  await g.ctx.close();
  console.log('guest: stays at the table when the host loses the server; banner above the buttons');
}

async function reload() {
  // the line of the phone as it was before: still open for the server, nobody behind it any more
  const room = table(10);
  const ghost = new WebSocket(`${process.env.PEER_URL || 'ws://127.0.0.1:9000/tgos'}/peerjs?key=peerjs&id=tgos-${room.code}&token=before&version=1.5.5`);
  await new Promise((ok, no) => ((ghost.onmessage = ok), (ghost.onerror = () => no(new Error('no signalling server')))));
  const at = Date.now();
  const d = await device('phone', 'en', room, 'before');
  // a friend can come in with the code again: only possible once the line is really back
  const g = await device('tablet', 'fr');
  await g.p.goto(URL + '?t=' + room.code);
  await g.p.fill('[data-testid=name]', 'Ada');
  await d.p.waitForTimeout(5000);
  const lost = await d.p.locator('.netbar').count();
  const s = (Date.now() - at) / 1000;
  await g.p.click('[data-testid=join]');
  // the game has started, so the table answers "already started": the answer itself proves the link
  const answer = await g.p.waitForFunction(() => document.querySelector('.notice[role=alert]')?.innerText, null, { timeout: 15000 }).then((x) => x.jsonValue(), () => '');
  ghost.close();
  await g.ctx.close();
  await d.ctx.close();
  console.log(`reload: asked after ${s.toFixed(1)} s, server said "${[...new Set(d.line.heard)]}", table said "${answer}"`);
  if (lost || d.line.heard.includes('ID-TAKEN') || !answer || /^Aucune/.test(answer)) fail('the old line blocked the host');
}

const jobs = [];
if (want('fit')) for (const kind of Object.keys(DEVICES)) for (const run of [10, 12]) jobs.push(() => fit(kind, run === 10 ? 'fr' : 'en', run), () => fit(kind, run === 10 ? 'en' : 'fr', run));
if (want('robots')) jobs.push(robots);
if (want('guest')) jobs.push(guest);
if (want('reload')) jobs.push(reload);
let bad = 0;
const next = async () => {
  for (let j; (j = jobs.shift()); ) await j().catch((e) => (bad++, console.log('FAILED', e.message)));
};
await Promise.all([next(), next(), next()]);
await browser.close();
if (bad) process.exit(1);
