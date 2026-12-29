// How heavy is the TV's picture, and how long does a press on the phone take to show there? A Fire TV Stick has a small processor: SLOW=6
// makes this computer's page six times slower. GAMES= · SLOW= · SECS=. Same servers as check-play.mjs. Compare before and after a change
// on the same computer: the numbers are not those of a real stick (this has no graphics chip, so drawing costs show as processor time).
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const SLOW = Number(process.env.SLOW || 6), SECS = Number(process.env.SECS || 4);
const ALL = 'shelf,surpass,jokero,finalo,trento,gribouille,chevaux,cascade,greedy,lettra,chess,checkers,loto';
const id = (x) => `[data-testid=${x}]`;
for (const game of (process.env.GAMES || ALL).split(',')) {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }).catch(() => chromium.launch());
  try {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-CA' });
    const room = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2, locale: 'fr-CA' });
    for (const c of [phone, room]) await c.addInitScript(() => (localStorage.setItem('tgos.lang', 'fr'), localStorage.setItem('tgos.loto.coach', '1'))), await skipShow(c);
    const p = await phone.newPage(), tv = await room.newPage();
    p.setDefaultTimeout(15000);
    await p.goto(URL);
    await p.fill(id('name'), 'Martin');
    await p.click(id(game === 'shelf' ? 'open-table' : 'create-' + game));
    const code = (await p.locator(id('room-code')).innerText()).replace(/\W/g, '');
    await tv.goto(`${URL}?tv=${code}${process.env.QUERY || ''}`);
    const f = tv.frameLocator('iframe');
    await f.locator(id('tv-lobby')).waitFor();
    if (game !== 'shelf') {
      if (!(await p.locator(id('start')).isEnabled().catch(() => false))) await p.click(id('add-bot'));
      await p.click(id('start'));
      await f.locator('.tv.is-playing').waitFor();
    }
    await tv.waitForTimeout(5000); // dealt, and nobody plays: it is our turn, or robots have played
    const cdp = await room.newCDPSession(tv);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    const anims = await f.locator('.tv').evaluate((el) => {
      const smooth = new Set(['transform', 'opacity', 'translate', 'scale', 'rotate', 'offset', 'composite', 'easing', 'computedOffset', 'offsetDistance']);
      const heavy = {};
      for (const a of el.ownerDocument.getAnimations()) {
        if (a.playState !== 'running' || !a.effect?.target) continue;
        const props = [...new Set(a.effect.getKeyframes().flatMap(Object.keys))].filter((k) => !smooth.has(k));
        if (props.length) heavy[(a.animationName || 'transition') + ':' + props.join('+')] = (heavy[(a.animationName || 'transition') + ':' + props.join('+')] ?? 0) + 1;
      }
      return Object.entries(heavy).map(([k, n]) => `${k} x${n}`).join(', ');
    });
    // the table at rest (nobody plays): what the page still has to do every second
    await browser.startTracing(tv, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
    await tv.waitForTimeout(SECS * 1000);
    const trace = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
    const sum = {};
    let frames = 0;
    for (const e of trace) {
      if (e.name === 'BeginMainThreadFrame') frames++;
      if (e.ph === 'X' && /^(Paint|RasterTask|Layout|UpdateLayoutTree|FunctionCall|FireAnimationFrame|TimerFire|PrePaint|Layerize|Commit)$/.test(e.name)) sum[e.name] = (sum[e.name] ?? 0) + e.dur / 1000 / SECS;
    }
    const fps = Math.round(frames / SECS);
    let press = '';
    if (['shelf', 'trento', 'greedy', 'chevaux'].includes(game)) {
      await p.evaluate(() => addEventListener('pointerdown', () => (window.pressed = Date.now()), true));
      if (await p.locator(id('pad-on')).count()) await p.click(id('pad-on'));
      await p.locator(id('pad')).waitFor();
      await p.waitForTimeout(600);
      const times = [];
      for (let i = 0; i < 8; i++) {
        const seen = f.locator('.tv').evaluate((el) => new Promise((done) => {
          const at = () => { const x = el.querySelector('[data-point~=at]'), y = el.querySelector('.tv-pad-item.is-at'); return (x?.dataset.testid ?? x?.dataset.pick ?? '') + (y?.textContent ?? ''); };
          const was = at();
          const o = new MutationObserver(() => at() !== was && (o.disconnect(), requestAnimationFrame(() => setTimeout(() => done(Date.now()), 0))));
          o.observe(el, { subtree: true, attributes: true, childList: true, characterData: true });
          setTimeout(() => done(0), 1500);
        }));
        await p.waitForTimeout(200);
        await p.locator(id(i % 2 ? 'pad-left' : 'pad-right')).tap();
        const t1 = await seen, t0 = await p.evaluate(() => window.pressed);
        if (t1) times.push(t1 - t0);
      }
      times.sort((a, b) => a - b);
      press = times.length ? ` · press to TV ${times[times.length >> 1]} ms (${times[0]} to ${times.at(-1)})` : ' · press not seen on the TV';
    }
    const busy = Object.entries(sum).sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= 1).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ');
    console.log(`${game.padEnd(10)} ${String(fps).padStart(2)} page updates/s at rest · ms of work per second: ${busy}${press}\n           repaints all the time: ${anims || 'nothing'}`);
  } catch (e) {
    console.log(game, 'failed:', String(e).split('\n')[0]);
  }
  await browser.close();
}
