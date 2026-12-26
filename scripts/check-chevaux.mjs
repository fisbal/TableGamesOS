// Live check: Petits Chevaux. A phone joins a PC table (two people + a robot) and they play to the end; four horses on a
// phone, with taps on the board; ten players on a tablet.
// Run with: node scripts/check-chevaux.mjs   (same servers as check-play.mjs; ONLY=pc|phone|small|tablet, LANG_UI=fr|en)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/chevaux';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];

async function open(viewport, mobile, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', name === 'phone' ? 'Lucie' : 'Martin');
  p.label = name;
  p.shots = new Set();
  p.count = {};
  return p;
}
async function host(p, robots, ...choices) {
  await p.click('[data-testid=create-chevaux]');
  const code = (await p.locator('[data-testid=room-code]').innerText()).replace(/[^A-Z0-9]/g, '');
  for (let i = 0; i < robots; i++) await p.click('[data-testid=add-bot]');
  for (const c of choices) await p.getByRole('button', { name: c }).click();
  return code;
}
const shot = async (p, name, wait = 0) => {
  if (p.shots.has(name)) return;
  p.shots.add(name);
  if (wait) await p.waitForTimeout(wait);
  await p.screenshot({ path: `${OUT}/${p.label}-${name}.png` });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 1) errors.push(`${p.label} ${name}: page is ${over}px too wide`);
};
/** The board has to be in sight together with the die and its button. */
const inView = async (p) => {
  const low = await p.evaluate(() => {
    const b = document.querySelector('[data-testid=ch-roll]')?.getBoundingClientRect(), r = document.querySelector('[data-testid=race]').getBoundingClientRect();
    return b && (b.bottom > innerHeight + 1 || r.top < 0) ? Math.round(b.bottom - innerHeight) : null;
  });
  if (low !== null) errors.push(`${p.label}: the roll button is ${low}px below the screen`);
};

/** One step for this player if there is something to do. */
async function step(p) {
  const s = await p.evaluate(() => {
    const has = (id) => !!document.querySelector(`[data-testid=${id}]`);
    return { over: !!document.querySelector('[data-over]'), coach: has('coach'), roll: has('ch-roll'), moves: [...document.querySelectorAll('[data-testid^=ch-move-]')].map((x) => +x.dataset.testid.slice(8)), say: document.querySelector('[data-testid=ch-say]')?.className.match(/is-(\w+)/)?.[1] };
  });
  const did = (k) => ((p.count[k] = (p.count[k] ?? 0) + 1), k);
  // the board moves all the time while you choose: without a graphics card one click can take several seconds
  const tap = (sel) => p.click(sel, { force: true, timeout: 8000 });
  if (s.over) return 'end';
  if (s.coach) return await shot(p, 'coach'), await tap('[data-testid=coach-next]'), did('ui');
  if (s.say && s.say !== 'plain') await shot(p, 'say-' + s.say, 200);
  if (s.moves.length) {
    await shot(p, 'choose', 400);
    // one time out of two, tap the horse itself on the board
    const n = p.count.board ?? 0;
    if (n < 6 && n <= (p.count.button ?? 0)) {
      const horse = s.moves[0];
      const at = await p.evaluate((h) => {
        const b = document.querySelector('[data-testid=race]').race, m = b.picks.find((x) => x.horse === h)?.mesh.position;
        return m && b.screen(m.x, m.y + 0.55, m.z);
      }, horse);
      if (!at) return 'wait';
      const before = await p.locator('.ch-moves').count();
      await (p.context()._options?.hasTouch ? p.touchscreen.tap(at.x, at.y) : p.mouse.click(at.x, at.y));
      await p.waitForFunction(() => !document.querySelector('.ch-moves'), null, { timeout: 4000 }).catch(() => errors.push(`${p.label}: tapping horse ${horse} on the board did nothing (${before})`));
      return did('board');
    }
    await tap(`[data-testid=ch-move-${s.moves[0]}]`);
    return did('button');
  }
  if (s.roll) return await shot(p, 'start', 300), await inView(p), await tap('[data-testid=ch-roll]'), did('roll');
  return 'wait';
}
/** What the page and the host know, to understand a game that stands still. */
const tableState = (p) =>
  p.evaluate(() => {
    const all = (q) => [...document.querySelectorAll(q)];
    const key = Object.keys(localStorage).find((k) => k.startsWith('tgos.host.'));
    const r = key && JSON.parse(localStorage[key]);
    return {
      status: document.querySelector('[data-testid=ch-status]')?.innerText,
      buttons: all('[data-testid^=ch-move-], [data-testid=ch-roll]').map((x) => [x.dataset.testid, Math.round(x.getBoundingClientRect().top)]),
      picks: document.querySelector('[data-testid=race]')?.race?.picks.map((x) => x.horse),
      over: all('.brag, .modal, .toast').map((x) => x.className),
      height: innerHeight,
      host: r && { rev: r.rev, status: r.status, turn: r.state?.turn, phase: r.state?.phase, die: r.state?.die, ev: r.state?.ev, players: r.state?.players?.map((x) => x.horses) },
    };
  });
async function play(pages, label, { rolls = 0, seconds = 420 } = {}) {
  const t0 = Date.now();
  let at = Date.now(), last = '', over = false;
  while (Date.now() - t0 < seconds * 1000 && !over) {
    for (const p of pages) {
      const t1 = Date.now();
      const k = await step(p).catch((e) => {
        if (/Timeout/.test(e.message)) return 'retry ' + e.message.split('\n')[0]; // the table moved under the tap
        throw e;
      });
      if (Date.now() - t1 > 4000) console.log(`chevaux ${label}: slow step (${k}), ${Date.now() - t1} ms`);
      if (k === 'end') over = true;
    }
    if (rolls && (pages[0].count.roll ?? 0) >= rolls) break;
    const now = await pages[0].evaluate(() => document.querySelector('.ch-side')?.innerText + document.querySelector('[data-testid=ch-die]')?.outerHTML);
    if (now !== last) (last = now), (at = Date.now());
    if (Date.now() - at > 30000) {
      for (const p of pages) {
        console.log(`chevaux ${label}: stuck`, p.label, JSON.stringify(p.count), JSON.stringify(await tableState(p)));
        await p.screenshot({ path: `${OUT}/${p.label}-stuck.png` }).catch(() => {});
      }
      throw new Error(`chevaux ${label}: nothing moved for 30 seconds`);
    }
    await pages[0].waitForTimeout(80);
  }
  console.log(`chevaux ${label}:`, pages.map((p) => p.label + ' ' + JSON.stringify(p.count)).join(' '), over ? 'finished' : '', Math.round((Date.now() - t0) / 1000) + ' s');
  if (!rolls && !over) throw new Error(`chevaux ${label}: the game did not finish`);
}

const only = process.env.ONLY;
const QUICK = /^(Rapides|Quick)$/;
if (!only || only === 'pc') {
  const pc = await open({ width: 1440, height: 900 }, false, 'pc');
  const phone = await open({ width: 390, height: 844 }, true, 'phone');
  const code = await host(pc, 1, /^1 \(/, QUICK);
  await phone.fill('[data-testid=code]', code);
  await phone.click('[data-testid=join]');
  await phone.waitForSelector('[data-testid=room-code]', { timeout: 30000 });
  await shot(pc, 'lobby');
  await pc.click('[data-testid=start]');
  await Promise.all([pc, phone].map((p) => p.waitForFunction(() => document.querySelector('[data-testid=race]')?.race, null, { timeout: 30000 })));
  await play([pc, phone], 'pc + phone + robot');
  await phone.waitForSelector('[data-testid=standings]', { timeout: 20000 });
  await shot(phone, 'end', 500);
  await phone.click('[data-testid=peek]');
  await phone.waitForTimeout(600);
  await shot(phone, 'board-after');
}
for (const [id, size, robots, choices, rolls] of [
  ['phone', [390, 844], 3, [/^4 \(/, QUICK], 14],
  ['small', [360, 640], 1, [/^2$/, QUICK], 8],
  ['tablet', [820, 1180], 9, [/^2$/, QUICK], 5],
]) {
  if (only && only !== id) continue;
  const p = await open({ width: size[0], height: size[1] }, true, id + (robots + 1));
  await host(p, robots, ...choices);
  await p.click('[data-testid=start]');
  await p.waitForFunction(() => document.querySelector('[data-testid=race]')?.race, null, { timeout: 30000 });
  await play([p], id, { rolls });
  await p.waitForTimeout(1500);
  await shot(p, 'later');
  await p.click('[data-testid=view]');
  await p.waitForTimeout(1200);
  await shot(p, 'top');
}
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
