// Live check of music and effects: the settings panel on three screens, what is heard when, that every file starts on time, and that "off" is silent.
// Same servers as check-play.mjs. ONLY=panel|games|solo|talk to run a part. SHOTS.
import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/sound';
const only = process.env.ONLY;
fs.mkdirSync(OUT, { recursive: true });
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--no-sandbox'];
const browser = await chromium.launch({ args }).catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args }));
const problems = [];
const must = (ok, what) => (ok ? console.log('ok  ', what) : problems.push(what));

async function open(label, viewport, mobile, lang) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: lang === 'fr' ? 'fr-CA' : 'en-CA', permissions: ['microphone'] });
  await ctx.addInitScript((l) => {
    localStorage.setItem('tgos.lang', l);
    localStorage.setItem('tgos.name', 'Martin');
    for (const k of ['trento.coach', 'trento.coach.gifts', 'finalo.coach', 'surpass.coach']) localStorage.setItem('tgos.' + k, '1');
    // the 3D people are too slow without a graphics chip: the painted badge plays the same sounds
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return /webgl/.test(kind) && document.querySelector('.pod-stage, .tr-exit, .brag-stage') ? null : real.call(this, kind, ...rest);
    };
    // listens to what goes to the loudspeaker
    const link = AudioNode.prototype.connect;
    window.peak = () => 0;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && to.context instanceof AudioContext) {
        const an = to.context.createAnalyser();
        an.fftSize = 32768;
        link.call(this, an);
        const buf = new Float32Array(an.fftSize);
        window.peak = () => (an.getFloatTimeDomainData(buf), buf.reduce((m, x) => Math.max(m, Math.abs(x)), 0));
      }
      return link.call(this, to, ...rest);
    };
    const dice = Math.random;
    window.dice = null;
    Math.random = () => window.dice ?? dice();
  }, lang);
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => problems.push(`${label}: ${e.message}`));
  p.label = label;
  await p.goto(URL);
  return p;
}
const id = (x) => `[data-testid="${x}"]`;
const shot = (p, n) => p.screenshot({ path: `${OUT}/${p.label}-${n}.png` });
const names = (p, since = 0) => p.evaluate((t) => window.heard.filter((h) => h.at > t && h.played).map((h) => h.name), since);
const clock = (p) => p.evaluate(() => performance.now());
const loud = async (p, ms = 700) => {
  let m = 0;
  for (let i = 0; i < ms / 100; i++) (m = Math.max(m, await p.evaluate(() => window.peak()))), await p.waitForTimeout(100);
  return m;
};
/** Waits until all these have been heard. */
const hears = async (p, what, since = 0, ms = 15000) => {
  const ok = await p.waitForFunction(([w, t]) => w.every((n) => window.heard.some((h) => h.name === n && h.at > t && h.played)), [what, since], { timeout: ms }).then(() => true, () => false);
  must(ok, `${p.label}: hears ${what.join(', ')}` + (ok ? '' : ` (only ${[...new Set(await names(p, since))].join(', ')})`));
};
const awake = async (p) => {
  await p.locator('.hero-title').click();
  await p.waitForTimeout(700);
};
const fits = async (p, where) => must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.topbar button, .sound-panel')].every((b) => ((r) => !r.width || (r.left >= -1 && r.right <= innerWidth + 1))(b.getBoundingClientRect()))), `${p.label}: ${where} fits the screen`);

const parts = {
  async panel() {
    for (const [label, w, h, mobile, lang] of [['pc', 1440, 900, false, 'en'], ['tablet', 820, 1180, true, 'fr'], ['phone', 390, 844, true, 'fr'], ['small', 344, 700, true, 'fr']]) {
      const p = await open(label, { width: w, height: h }, mobile, lang);
      await awake(p);
      await fits(p, 'home');
      await p.click(id('sound'));
      await p.waitForSelector(id('sound-panel'));
      await fits(p, 'sound panel');
      await shot(p, '1-panel');
      const t = await clock(p);
      await p.locator(id('sound-vol')).fill('100');
      await p.locator(id('sound-vol')).press('ArrowRight');
      await hears(p, ['good'], t);
      must((await loud(p)) > 0.03, `${label}: something comes out`);
      await p.click(id('sound-mute'));
      await p.waitForTimeout(1500);
      await shot(p, '2-muted');
      must((await loud(p, 300)) < 0.001, `${label}: silence when off`);
      await p.reload();
      must((await p.evaluate(() => JSON.parse(localStorage.getItem('tgos.sound')).on)) === false && (await p.locator('.sound-btn.is-off').count()) === 1, `${label}: the choice is kept`);
      // the bars of the lobby and of the longest game name
      await p.click(id('create-chevaux'));
      await p.waitForSelector(id('room-code'));
      await fits(p, 'lobby bar');
      await shot(p, '3-lobby');
      await p.context().close();
    }
  },
  async games() {
    const p = await open('phone', { width: 360, height: 740 }, true, 'fr');
    await awake(p);
    await p.click(id('create-greedy'));
    await p.click(id('add-bot'));
    await hears(p, ['join']);
    await p.evaluate(() => (window.dice = 0));
    await p.click(id('start'));
    await p.waitForSelector(id('roll'));
    await fits(p, 'game bar');
    await shot(p, '4-game');
    await hears(p, ['turn']);
    await p.evaluate(() => (window.dice = 0.01));
    await p.click(id('roll'));
    await p.waitForFunction(() => document.querySelectorAll('[data-testid^=die-].is-clickable').length === 6);
    await p.evaluate(() => (window.dice = null));
    await p.waitForTimeout(800);
    for (let i = 0; i < 6; i++) await p.click(id('die-' + i), { force: true });
    const t = await clock(p);
    await p.click(id('bank'));
    await hears(p, ['gain', 'kiss', 'stars'], t);
    await p.waitForSelector('.brag[data-beat=party]');
    const song = (await names(p, t)).find((n) => ['shake', 'twist', 'disco', 'robot', 'salsa'].includes(n));
    must(song, `phone: dances to music (${song})`);
    must((await loud(p, 500)) > 0.1, 'phone: the music is really heard');
    await shot(p, '5-dance');
    await p.click(id('mute'));
    await p.waitForTimeout(2200);
    must((await loud(p, 300)) < 0.001, 'phone: one tap during the show silences it');
    await p.context().close();

    const q = await open('pc', { width: 1280, height: 800 }, false, 'en');
    await awake(q);
    await q.click(id('create-trento'));
    await q.click(id('add-bot'));
    await q.evaluate(() => (window.dice = 0));
    await q.click(id('start'));
    await q.evaluate(() => (window.dice = null));
    await q.click(id('tr-roll'));
    await hears(q, ['turn', 'dice']);
    await q.click(id('tr-best'));
    await hears(q, ['dice']);
    await q.context().close();
  },
  async solo() {
    const p = await open('tablet', { width: 820, height: 1180 }, true, 'en');
    await awake(p);
    await p.click(id('solo-klondike'));
    await p.waitForSelector(id('ctable'));
    await hears(p, ['deal']);
    await p.waitForTimeout(900);
    const t = await clock(p);
    const at = await p.locator(id('pile-stock')).boundingBox();
    await p.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
    await hears(p, ['card'], t);
    await p.context().close();
  },
  async talk() {
    const p = await open('pc', { width: 1280, height: 800 }, false, 'en');
    await awake(p);
    await p.click(id('create-greedy'));
    await p.click(id('add-bot'));
    const measure = async () => {
      await p.click(id('sound'));
      await p.locator(id('sound-vol')).fill('100');
      await p.locator(id('sound-vol')).press('ArrowRight');
      const m = await loud(p, 900);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(1200);
      return m;
    };
    const free = await measure();
    await p.click(id('chat-fab'));
    await p.click(id('voice-talk'));
    await p.waitForSelector(id('voice-leave'));
    await p.click('.chat-x');
    await p.waitForTimeout(600);
    const calls = await measure();
    must(calls < free * 0.65 && calls > 0.005, `pc: quieter during a call (${free.toFixed(3)} then ${calls.toFixed(3)})`);
    await p.context().close();
  },
};
for (const [k, f] of Object.entries(parts)) if (!only || only === k) await f().catch((e) => problems.push(`${k}: ${e.message.split('\n')[0]}`));
await browser.close();
if (problems.length) {
  console.error('FAIL\n' + problems.join('\n'));
  process.exit(1);
}
