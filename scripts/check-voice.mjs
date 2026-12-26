// Live check of voice: PC host, phone and tablet guests, and a small phone on a network that blocks direct links.
// Live talking (heard and shown by the others), mute, listening only, silencing someone, leaving; voice messages
// recorded, sent and played; a refused microphone. Chrome's test microphone beeps once per second.
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens';
const LANG = process.env.LANG_UI || 'fr';
const GAME = process.env.GAME || 'cascade';
fs.mkdirSync(OUT, { recursive: true });
const args = ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=user-gesture-required'];
let browser;
try {
  browser = await chromium.launch({ args });
} catch {
  browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args });
}
let errors = 0;
const mk = async (label, width, height, mobile, init) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  if (init) await ctx.addInitScript(init);
  // Keeps every audio link, to measure the sound that really arrives.
  await ctx.addInitScript(() => {
    const Real = RTCPeerConnection;
    window.__pcs = [];
    window.RTCPeerConnection = class extends Real {
      constructor(c) {
        super(c);
        window.__pcs.push([this, c]);
      }
    };
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => (errors++, console.error(`[${label}] pageerror`, e.message)));
  page.on('console', (m) => /^voice/.test(m.text()) && (errors++, console.error(`[${label}]`, m.text())));
  page.label = label;
  page.setDefaultTimeout(15000);
  return page;
};
const ok = (c, m) => {
  if (!c) {
    console.error('FAIL', m);
    process.exit(1);
  }
  console.log('ok', m);
};
const id = (x) => `[data-testid="${x}"]`;
const shot = async (p, n) => {
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/voice-${n}-${p.label}-${LANG}.png` });
};
const person = (n) => `[data-voice-of="${n}"]`;
/** Sound energy received so far from everyone, and what it cost. */
const heard = (p) =>
  p.evaluate(async () => {
    let energy = 0, bytes = 0, links = 0, relay = 0;
    for (const [pc, cfg] of window.__pcs) {
      if (pc.connectionState === 'closed' || !pc.getTransceivers().length) continue;
      relay += JSON.stringify(cfg.iceServers).includes('turn:') ? 1 : 0;
      for (const s of (await pc.getStats()).values())
        if (s.type === 'inbound-rtp' && s.kind === 'audio') (energy += s.totalAudioEnergy ?? 0), (bytes += s.bytesReceived), links++;
    }
    return { energy, bytes, links, relay };
  });
const gain = async (p, ms = 2500) => {
  const a = await heard(p);
  await p.waitForTimeout(ms);
  const b = await heard(p);
  return { energy: b.energy - a.energy, kbps: ((b.bytes - a.bytes) * 8) / ms, links: b.links, relay: b.relay };
};

const pc = await mk('pc', 1440, 900, false);
const phone = await mk('phone', 390, 844, true);
const tablet = await mk('tablet', 820, 1180, true);
const small = await mk('small', 360, 740, true, () => localStorage.setItem('tgos.voice', 'blocked'));
await pc.goto(URL);
await pc.fill(id('name'), 'Martin');
await pc.click(id('create-' + GAME));
const code = (await pc.locator(id('room-code')).innerText()).replace(/\s/g, '');
await Promise.all([[phone, 'Marie-Eve'], [tablet, 'Jean-Paul'], [small, 'Lamine']].map(async ([p, n]) => {
  await p.goto(`${URL}?t=${code}`);
  await p.fill(id('name'), n);
  await p.click(id('join'));
  await p.waitForSelector(id('seats'), { timeout: 30000 });
}));
await pc.waitForFunction(() => document.querySelectorAll('.seat:not(.seat-empty)').length === 4);

// In the lobby: the host starts talking, the phone joins in.
await shot(phone, '1-lobby');
await pc.click(id('voice-btn'));
await shot(pc, '2-invite');
await pc.click(id('voice-talk'));
await phone.waitForSelector('.voice-count');
await phone.click(id('voice-btn'));
await phone.click(id('voice-talk'));
for (const [p, n] of [[pc, 'Marie-Eve'], [phone, 'Martin']]) await p.waitForSelector(`${person(n)}.is-live`);
for (const [p, n] of [[pc, 'Marie-Eve'], [phone, 'Martin']]) await p.waitForSelector(`${person(n)}.is-speaking`);
ok(true, 'two players hear each other in the lobby');
let g = await gain(phone);
ok(g.energy > 0.001 && g.links === 1, `sound arrives on the phone (energy ${g.energy.toFixed(3)}, ${g.kbps.toFixed(0)} kbit/s)`);
ok(g.kbps < 45, 'a voice link stays light');
ok(g.relay === 0, 'live voice does not use the relay');

// The game starts, and the voice goes on.
await phone.click('.chat-x');
await pc.click('.chat-x');
await pc.click(id('start'));
const all = [pc, phone, tablet, small];
for (const p of all) await p.waitForSelector('.felt');
await phone.waitForSelector(id('speaking-now'));
await shot(phone, '3-speaking');
await shot(pc, '3-speaking');
for (const p of all) {
  const bar = await p.evaluate(() => {
    const right = Math.max(...[...document.querySelectorAll('.topbar-game button')].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect().right));
    const title = document.querySelector('.game-title');
    return { right: Math.round(right), w: innerWidth, cut: title.scrollWidth - title.clientWidth };
  });
  ok(bar.right <= bar.w && bar.cut <= 0, `${p.label}: top bar fits with the microphone (${bar.right}/${bar.w}, title cut ${bar.cut}px)`);
}

// Listening only, then mute.
await tablet.click(id('voice-btn'));
await tablet.click(id('voice-listen'));
await tablet.waitForSelector(`${person('Martin')}.is-live`);
await tablet.waitForSelector(`${person('Marie-Eve')}.is-live`);
g = await gain(tablet);
ok(g.links === 2 && g.energy > 0.001, 'the tablet listens to both without a microphone');
await tablet.click(id('voice-mute')); // "talk too"
await pc.click(id('chat-fab'));
await pc.waitForSelector(`${person('Jean-Paul')}.is-speaking`);
ok(true, 'from listening to talking, on the same link');
await phone.click(id('voice-btn')); // mute, from the top bar
await tablet.click(id('voice-mute'));
await pc.waitForFunction(() => document.querySelectorAll('.voice-person i').length === 2);
await pc.waitForTimeout(1000);
g = await gain(pc);
ok(g.energy < 0.0001, `muted players are silent (energy ${g.energy.toExponential(1)}, ${g.kbps.toFixed(0)} kbit/s for two)`);
await shot(pc, '4-muted');
await phone.click(id('voice-btn'));
await tablet.click(id('voice-mute'));

// A network that blocks direct links: said clearly, the others go on, and voice messages still work.
await small.click(id('voice-btn'));
await small.click(id('voice-talk'));
await small.waitForSelector(`${person('Martin')}.is-blocked`, { timeout: 60000 });
await pc.waitForSelector(`${person('Lamine')}.is-blocked`, { timeout: 60000 });
await shot(small, '5-blocked');
await shot(pc, '5-blocked');
await phone.click(id('chat-fab'));
await phone.waitForSelector(`${person('Martin')}.is-speaking`);
await shot(phone, '5-panel');
await phone.click(person('Martin'));
await phone.waitForSelector(`${person('Martin')}.is-silenced`);
ok(await phone.evaluate(() => [...document.querySelectorAll('audio[data-voice]')].filter((a) => a.muted).length === 1), 'a player can be silenced on one device');
await phone.click(person('Martin'));

await small.click(id('record'));
await small.waitForSelector('.rec-box.is-on');
await small.waitForTimeout(2600);
await shot(small, '6-recording');
await small.click(id('record-send'));
for (const p of [pc, phone, small]) await p.waitForSelector(id('clip'));
await pc.click(id('clip'));
await pc.waitForSelector('.clip.is-on .is-played');
await shot(pc, '7-playing');
await phone.click(id('clip'));
await phone.waitForSelector('.clip.is-on .is-played');
await shot(phone, '7-playing');
await phone.waitForFunction(() => !document.querySelector('.clip.is-on'));
ok(true, 'a voice message crosses the blocked network and plays to its end');
await small.click(id('record'));
await small.waitForSelector('.rec-box.is-on');
await small.click(id('record-cancel'));
await small.fill(id('chat-input'), 'ok !');
await small.click(id('chat-send'));
await pc.waitForFunction(() => [...document.querySelectorAll('.bubble')].some((b) => b.textContent === 'ok !'));
ok((await pc.locator(id('clip')).count()) === 1, 'a deleted recording is not sent, and typing still works');

// Leaving: links and microphone are released everywhere.
await tablet.click(id('voice-leave'));
await pc.waitForFunction(() => !document.querySelector('[data-voice-of="Jean-Paul"]'));
ok((await tablet.evaluate(() => window.__pcs.filter(([p]) => p.connectionState !== 'closed' && p.getTransceivers().length).length)) === 0, 'leaving the voice chat closes its links');
// A reload mid-call: the voice is off until the player chooses it again.
await phone.reload();
await phone.waitForSelector('.felt');
await pc.waitForFunction(() => !document.querySelector('[data-voice-of="Marie-Eve"]'));
ok(true, 'after a reload the microphone stays off');

// A refused microphone explains itself.
await tablet.evaluate(() => (navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }));
await tablet.click(id('voice-talk'));
await tablet.waitForSelector('.voice-note.is-error');
await shot(tablet, '8-refused');
ok(errors === 0, 'no page errors');
await browser.close();
console.log('VOICE CHECK PASSED');
