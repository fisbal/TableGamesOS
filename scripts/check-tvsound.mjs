// Live check: the TV plays the sounds of the table by itself (nobody taps on a TV; Martin, 2026-12-29: "There no effect sound from TV just when avatars
// danse"), and the phones in front of it do not repeat them. Same servers as check-play.mjs. GAMES= · SECS= (per game) · ONLY=games|far|blocked
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
const U = process.env.APP_URL || 'http://localhost:5173/', id = (x) => `[data-testid="${x}"]`, only = process.env.ONLY, SECS = Number(process.env.SECS || 22);
const errors = [];
const must = (ok, what) => (ok ? console.log('ok  ', what) : errors.push(what));
// our TV app lets a page play without a tap (setMediaPlaybackRequiresUserGesture(false)); a browser on a computer does not, see `refuse`
const args = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'];
const start = () => chromium.launch({ args }).catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args }));
const [phones, app] = await Promise.all([start(), start()]);
const SOLO = ['klondike', 'spider', 'mahjong', 'sudoku', 'blocks'];
const MINE = ['pick', 'turn', 'chat', 'join'];
async function page(b, viewport, mobile, refuse) {
  const c = await b.newContext({ viewport, isMobile: mobile, hasTouch: mobile, locale: 'fr-CA' });
  await skipShow(c);
  await c.addInitScript(() => {
    localStorage.setItem('tgos.lang', 'fr');
    localStorage.setItem('tgos.lotoms', '1500');
    for (const k of ['surpass', 'jokero', 'finalo', 'trento', 'chevaux', 'loto', 'gribouille']) localStorage.setItem(`tgos.${k}.coach`, '1');
    for (const k of ['gifts', 'gold']) localStorage.setItem('tgos.trento.coach.' + k, '1');
  });
  // a browser without a window lets everything play: here it refuses, as a real one does, until the page is clicked
  if (refuse)
    await c.addInitScript(() => {
      const real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get, go = AudioContext.prototype.resume;
      const clicked = () => !!top.hit; // not `userActivation`: a script of this check counts as a finger there
      addEventListener('pointerdown', () => (top.hit = true), true);
      Object.defineProperty(BaseAudioContext.prototype, 'state', { get() { return clicked() ? real.call(this) : 'suspended'; } });
      AudioContext.prototype.resume = function () { return clicked() ? go.call(this) : new Promise(() => {}); };
    });
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => /localStorage/.test(e.message) || errors.push(e.message));
  return p;
}
const played = (p, since = 0) => p.evaluate((t) => window.heard.filter((h) => h.played && h.at > t).map((h) => h.name), since);
const now = (p) => p.evaluate(() => performance.now());
const frame = (tv) => tv.frames().find((f) => /tvframe/.test(f.url()));
/** a table of `game`, on the phone of its host and on a TV */
async function table(game, { guest, refuse } = {}) {
  const p = await page(phones, { width: 390, height: 844 }, true), tv = await page(app, { width: 1280, height: 720 }, false, refuse);
  await p.goto(U);
  await p.fill(id('name'), 'Martin');
  const alone = SOLO.includes(game);
  await p.click(id(alone ? 'open-table' : 'create-' + game));
  const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
  let q;
  if (guest) {
    q = await page(phones, { width: 390, height: 844 }, true);
    await q.goto(U);
    await q.fill(id('name'), 'Zoe');
    await q.fill(id('code'), code);
    await q.click(id('join'));
    await q.waitForSelector(id('room-code'));
  } else if (!alone) for (let i = game === 'gribouille' ? 3 : 1; i > 0 && (await p.locator(id('add-bot')).isVisible()); i--) await p.click(id('add-bot'));
  await tv.goto(U + '?tv=' + code);
  await tv.frameLocator('iframe').locator(id('tv-lobby')).waitFor();
  if (alone) {
    await p.locator(id('pad-on')).tap(); // the TV shows the table: the shelf is walked with the console
    await p.locator(id('pick-' + game)).tap();
    await tv.frameLocator('iframe').locator(`.shelf-game.is-on[data-pick=pick-${game}]`).waitFor();
  }
  return { p, tv, q };
}
/** presses whatever can be pressed, good moves first */
const play = (p) =>
  p.evaluate(async () => {
    const el = document.querySelector('[data-testid=board3d]'), board = el?.board3d, path = el?.legal?.[0]?.path;
    if (board && !board.busy) for (let i = 0; i < (path ? path.length : 40); i++) {
      board.onSquare(path ? path[i] : Math.floor(Math.random() * 64));
      await new Promise((r) => setTimeout(r, path ? 120 : 4));
    }
    const ok = [...document.querySelectorAll('.felt button:enabled, .modal button:enabled')].filter((e) => e.offsetWidth && !e.closest('.chess-actions, .draw-ask') && !/people|rules|leave|quit|resign|draw$|offer/.test(e.dataset.testid ?? ''));
    const big = ok.filter((e) => /shint|btn-gold|btn-big|is-playable|is-hot|is-target|btn-roll/.test(e.className + (e.dataset.testid ?? '')));
    const from = big.length && Math.random() < 0.7 ? big : ok;
    from[Math.floor(Math.random() * from.length)]?.click();
  }).catch(() => {});

/** one-player games: the console's own buttons, the green one gives a hint or a card */
/** one-player games, on the console. Mahjong: the green button shows a pair, two OK take it; anything else may never find one */
const WALK = { mahjong: ['pad-second', 'pad-ok', 'pad-ok'] }, ROUND = ['pad-second', 'pad-ok', 'pad-right', 'pad-ok', 'pad-down', 'pad-ok'], step = {};
const press = (p, g) => {
  const way = WALK[g] || ROUND;
  return p.locator(id(way[(step[g] = (step[g] ?? -1) + 1) % way.length])).tap({ timeout: 1500 }).catch(() => {});
};

const parts = {
  async games() {
    const all = (process.env.GAMES || 'finalo,cascade,greedy,trento,surpass,jokero,chess,checkers,chevaux,lettra,loto,gribouille,klondike,spider,mahjong,sudoku,blocks').split(',');
    await Promise.all(all.map(async (g) => {
      const { p, tv } = await table(g);
      const f = frame(tv);
      const up = await f.waitForFunction(() => window.audible?.(), null, { timeout: 8000 }).then(() => true, () => false);
      must(up, `${g}: the TV can be heard without a tap`);
      await p.waitForTimeout(900);
      const t = await now(p);
      await (SOLO.includes(g) ? p.locator(id('pad-second')).tap() : p.click(id('start')));
      for (const end = Date.now() + SECS * (g === 'gribouille' ? 2.6 : 1) * 1000; Date.now() < end; ) await (SOLO.includes(g) ? press(p, g) : play(p)), await p.waitForTimeout(260);
      const a = await played(f), b = await played(p, t);
      const missed = await f.evaluate(() => window.heard.filter((h) => !h.played).map((h) => h.name));
      must(a.some((n) => !MINE.includes(n)), `${g}: the TV plays ${[...new Set(a)].join(', ')} (${a.length})`);
      must(!missed.length, `${g}: nothing is missed on the TV${missed.length ? ' but ' + missed : ''}`);
      // what the fingers of this phone do is its own business (letters, tiles, a wrong tap)
      const twice = b.filter((n) => !MINE.includes(n) && !['no', 'token', 'tile', 'pencil', 'card', 'deal'].includes(n));
      must(!twice.length, `${g}: the phone keeps ${[...new Set(b)].join(', ') || 'quiet'}${twice.length ? ', but repeats ' + [...new Set(twice)] : ''}`);
      await p.context().close();
      await tv.context().close();
    }).map((x) => x.catch((e) => errors.push(e.message.slice(0, 400)))));
  },
  /** somebody at another house does not hear that TV: their phone goes on as before, until they say otherwise */
  async far() {
    const { p, tv, q } = await table('greedy', { guest: true });
    await frame(tv).waitForFunction(() => window.audible?.());
    await p.click(id('start'));
    const t = await now(q), roll = async () => { for (const x of [p, q]) if (await x.locator(id('roll')).isEnabled().catch(() => false)) await x.click(id('roll')); };
    await p.waitForTimeout(1500);
    await roll();
    await q.waitForTimeout(1500);
    must((await played(q, t)).includes('dice'), 'a guest without the console keeps the sounds of the table');
    must(!(await played(p)).includes('dice') && (await played(frame(tv))).includes('dice'), 'the TV has the dice, the phone that sent the table there does not');
    await p.click(id('sound'));
    must((await p.locator(id('sound-here')).getAttribute('aria-checked')) === 'false', 'the sound panel says that the TV plays the table');
    await p.waitForTimeout(500);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/panel.png' });
    await p.click(id('sound-here'));
    must((await p.locator(id('sound-here')).getAttribute('aria-checked')) === 'true', 'and can bring the sounds back to the phone');
    await tv.close();
    await p.locator(id('sound-tv')).waitFor({ state: 'detached', timeout: 40000 });
    console.log('ok   the TV is gone: the phone has every sound again');
  },
  /** a computer whose browser keeps the page silent: the phones must not go silent too */
  async blocked() {
    const { p, tv } = await table('greedy', { refuse: true });
    await tv.waitForTimeout(2500);
    must(!(await frame(tv).evaluate(() => window.audible())), 'a browser that refuses sound says so');
    await p.click(id('start'));
    await p.click(id('roll'));
    await p.waitForTimeout(800);
    must((await played(p)).includes('dice'), 'then the phone keeps the dice');
    await tv.mouse.click(640, 400);
    await frame(tv).waitForFunction(() => window.audible(), null, { timeout: 6000 }).then(() => console.log('ok   one click on the TV page is enough'), () => errors.push('a click on the TV page does not start the sound'));
  },
};
await Promise.all(Object.entries(parts).filter(([k]) => !only || only === k).map(([k, f]) => f().catch((e) => errors.push(k + ': ' + e.message.split('\n')[0]))));
await phones.close();
await app.close();
if (errors.length) {
  console.error('PROBLEMS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('TV sound check passed');
