// Modest phones (light.ts), and a page that stops (Rescue.tsx). Same servers as check-play.mjs.
// - the list of games on a phone with little memory keeps to a few layers (it once had 57: trails on a Tecno Spark 20);
// - browsers are told not to translate, and if one does all the same the player comes back to the same game instead of a black screen;
// - when that does not help, the page says so; a 3D board that loses its graphics is built again.
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/', SHOTS = process.env.SHOTS;
const id = (x) => `[data-testid=${x}]`;
const must = (ok, what) => {
  if (!ok) throw new Error('check-light: ' + what);
  console.log('ok:', what);
};
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const phone = async (name, lang = 'fr', light = '1') => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: lang + '-CA' });
  await skipShow(ctx);
  await ctx.addInitScript(([n, l, k]) => (localStorage.setItem('tgos.lang', l), localStorage.setItem('tgos.name', n), localStorage.setItem('tgos.light', k)), [name, lang, light]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  await p.goto(URL);
  await p.waitForSelector('.game-card');
  return p;
};
const shot = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
/** what Chrome does to a page that it translates: every text moves into a <font> */
const translate = (p) =>
  p.evaluate(() => {
    const w = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT), all = [];
    while (w.nextNode()) if (w.currentNode.data.trim() && w.currentNode.parentNode.nodeName !== 'FONT') all.push(w.currentNode);
    for (const n of all) {
      const f = document.createElement('font');
      f.textContent = n.data;
      n.parentNode.replaceChild(f, n);
    }
  }).catch(() => {});

async function layers() {
  const p = await phone('Lea');
  const cdp = await p.context().newCDPSession(p);
  let now = [];
  cdp.on('LayerTree.layerTreeDidChange', (e) => e.layers && (now = e.layers));
  await cdp.send('DOM.enable');
  await cdp.send('LayerTree.enable');
  await p.locator('.game-card').nth(1).tap({ position: { x: 20, y: 20 } }); // a finger on a card must not make layers either
  await p.evaluate(() => document.body.append(Object.assign(document.createElement('i'), { style: 'position:fixed;width:1px;height:1px;will-change:transform' })));
  await p.waitForTimeout(1200);
  const n = now.filter((l) => l.drawsContent).length;
  must(n > 0 && n <= 6, `list of games: ${n} layers`);
  must((await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)) === 0, 'nothing moves for ever in the list');
  await shot(p, 'light-home');
}

async function black() {
  const host = await phone('Ana'), guest = await phone('Bob');
  must(await guest.evaluate(() => !document.documentElement.translate && document.documentElement.lang === 'fr'), 'the page asks not to be translated and tells its language');
  await host.click(id('create-cascade'));
  const code = (await host.locator(id('room-code')).innerText()).replace(/\W/g, '');
  await guest.fill(id('code'), code);
  await guest.click(id('join'));
  await host.click(id('start'));
  await guest.waitForSelector('.felt');
  let loads = 0;
  guest.on('load', () => loads++);
  const upset = async (done) => {
    for (let i = 0; i < 40 && !(await done()); i++) {
      await translate(guest);
      for (const p of [host, guest]) {
        await p.locator('.my-hand .card.is-clickable').first().click({ timeout: 600 }).catch(() => {});
        await p.locator('.is-target').first().click({ timeout: 600 }).catch(() => {});
      }
    }
  };
  await upset(() => loads > 0);
  must(loads > 0, 'the broken page loads itself again');
  await guest.waitForSelector('.felt .my-hand');
  must((await guest.locator('body').innerText()).includes(code), 'back in the same game');
  await guest.evaluate(() => sessionStorage.setItem('tgos.rescue', JSON.stringify([Date.now(), Date.now()])));
  await upset(() => guest.locator(id('rescue-ask')).count());
  await guest.waitForSelector(id('rescue-ask'));
  await shot(guest, 'rescue');
  await guest.click(id('rescue-again'));
  await guest.waitForSelector('.felt .my-hand');
  must(true, 'after three times it asks, and its button leads back to the game');
}

async function graphics() {
  const p = await phone('Zoe', 'en');
  await p.click(id('create-chess'));
  if (!(await p.locator(id('start')).count())) await p.click(id('add-bot'));
  await p.click(id('start'));
  const canvas = p.locator('.board3d canvas');
  await canvas.waitFor();
  await p.waitForTimeout(1500);
  await canvas.evaluate((c) => ((window.oldBoard = c), (c.getContext('webgl2') ?? c.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext()));
  await p.waitForFunction(() => { const c = document.querySelector('.board3d canvas'); return c && c !== window.oldBoard && !c.getContext('webgl2').isContextLost(); });
  must((await canvas.count()) === 1, 'a board that lost its graphics is built again');
  await p.waitForTimeout(1000);
  await shot(p, 'board-again');
}

try {
  await Promise.all([layers(), black(), graphics()]);
} finally {
  await browser.close();
}
