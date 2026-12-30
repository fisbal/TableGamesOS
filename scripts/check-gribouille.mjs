// Live check: Gribouille. A PC, a phone and a tablet play a whole game (drawing by hand, guessing, a reload in the middle of a drawing),
// and their sheets must show the same picture. Then one person at a table of robots.
// Run with: node scripts/check-gribouille.mjs   (same servers as check-play.mjs; ONLY=trio|robots|small)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/gribouille';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];
const DEVICES = { pc: [{ width: 1440, height: 900 }, false], phone: [{ width: 390, height: 844 }, true], tablet: [{ width: 820, height: 1180 }, true], small: [{ width: 360, height: 640 }, true] };

async function open(name, lang = LANG) {
  const [viewport, mobile] = DEVICES[name];
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: lang === 'fr' ? 'fr-CA' : 'en-CA' });
  await skipShow(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), lang);
  await p.reload();
  await p.fill('[data-testid=name]', name);
  p.label = name;
  p.shots = new Set();
  return p;
}
const shot = async (p, name) => {
  if (p.shots.has(name)) return;
  p.shots.add(name);
  await p.waitForTimeout(650);
  await p.screenshot({ path: `${OUT}/${p.label}-${name}.png` });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 1) errors.push(`${p.label} ${name}: page is ${over}px too wide`);
};
async function host(p, robots, ...choices) {
  await p.click('[data-testid=create-gribouille]');
  const code = (await p.locator('[data-testid=room-code]').innerText()).replace(/[^A-Z0-9]/g, '');
  for (let i = 0; i < robots; i++) await p.click('[data-testid=add-bot]');
  for (const c of choices) await p.getByRole('button', { name: c }).click();
  return code;
}
const join = async (p, code) => {
  await p.fill('[data-testid=code]', code);
  await p.click('[data-testid=join]');
  await p.waitForSelector('[data-testid=room-code]', { timeout: 30000 });
};
const at = (p) => p.evaluate(() => ({ turn: Number(document.querySelector('.gr')?.dataset.turn), phase: document.querySelector('.gr')?.dataset.phase, over: !!document.querySelector('[data-over]') }));
const until = (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms });

/** A house with a red roof, a sun and grass: lines, sizes, filling, a mistake taken back. */
async function draw(p) {
  // the end of the choice moves the sheet
  await p.waitForSelector('.gr-canvas.is-draw');
  await p.waitForTimeout(400);
  await p.locator('.gr-canvas').scrollIntoViewIfNeeded();
  const b = await p.locator('.gr-canvas').boundingBox();
  const xy = (x, y) => [b.x + (x / 800) * b.width, b.y + (y / 600) * b.height];
  const line = async (pts, steps = 8) => {
    await p.mouse.move(...xy(...pts[0]));
    await p.mouse.down();
    for (const q of pts.slice(1)) await p.mouse.move(...xy(...q), { steps });
    await p.mouse.up();
  };
  const fill = async (c, x, y) => {
    await p.click(`[data-testid=gr-c${c}]`);
    await p.click('[data-testid=gr-fill]');
    await p.mouse.click(...xy(x, y));
    await p.click('[data-testid=gr-fill]');
  };
  await line([[250, 500], [250, 290], [550, 290], [550, 500], [250, 500]]);
  await line([[220, 290], [400, 130], [580, 290], [220, 290]]);
  await line([[370, 500], [370, 400], [440, 400], [440, 500]]);
  await fill(4, 400, 230);
  await line([[20, 20], [780, 580]]);
  await p.click('[data-testid=gr-undo]');
  await p.click('[data-testid=gr-c6]');
  await p.click('[data-testid=gr-s3]');
  await line([[680, 100], [690, 105]], 2);
  await p.click('[data-testid=gr-c8]');
  await p.click('[data-testid=gr-s2]');
  await line([[30, 530], [200, 515], [400, 530], [600, 515], [770, 530]]);
  await fill(3, 300, 340);
  await p.mouse.move(5, 5);
}
/** How different two sheets are: share of points that do not have the same colour. */
const picture = (p) =>
  p.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 120;
    const g = c.getContext('2d');
    g.drawImage(document.querySelector('.gr-canvas'), 0, 0, 160, 120);
    return Array.from(g.getImageData(0, 0, 160, 120).data);
  });
async function same(a, b, what) {
  let bad = 1;
  for (let k = 0; k < 20 && bad > 0.002; k++) {
    await a.waitForTimeout(400);
    const [x, y] = await Promise.all([picture(a), picture(b)]);
    bad = x.filter((n, i) => Math.abs(n - y[i]) > 40).length / x.length;
    if (x.every((n) => n > 240)) bad = 1; // nothing on the sheet
  }
  if (bad > 0.002) {
    await a.screenshot({ path: `${OUT}/${a.label}-differs.png` });
    await b.screenshot({ path: `${OUT}/${b.label}-differs.png` });
    throw new Error(`${what}: the sheets of ${a.label} and ${b.label} differ (${(bad * 100).toFixed(1)}%)`);
  }
}

const only = process.env.ONLY;
if (!only || only === 'trio') {
  const pc = await open('pc'), phone = await open('phone'), tablet = await open('tablet', LANG === 'fr' ? 'en' : 'fr');
  const all = [pc, phone, tablet];
  const code = await host(pc, 0, /^1$/);
  await join(phone, code);
  await join(tablet, code);
  await shot(pc, 'lobby');
  await pc.click('[data-testid=start]');
  for (let turn = 1; turn <= 3; turn++) {
    await Promise.all(all.map((p) => until(p, (n) => document.querySelector('.gr')?.dataset.turn === String(n), turn)));
    let artist;
    for (const p of all) if (await p.locator('[data-testid=gr-choice]').count()) artist = p;
    if (!artist) throw new Error('nobody can choose a word');
    const others = all.filter((p) => p !== artist);
    await shot(artist, 'pick');
    await shot(others[0], 'wait');
    await artist.locator('[data-testid=gr-choice]').first().click();
    await draw(artist);
    await shot(artist, 'draw');
    for (const o of others) await same(artist, o, `drawing ${turn}`);
    if (others.includes(phone) && !phone.reloaded) {
      // a phone that comes back in the middle of a drawing sees all of it
      phone.reloaded = true;
      await phone.reload();
      await phone.waitForSelector('.gr-canvas');
      await same(artist, phone, 'after a reload');
    }
    const word = await artist.locator('.gr-word strong').innerText();
    const answer = async (p, text) => {
      await p.fill('[data-testid=gr-input]', text);
      await p.click('[data-testid=gr-send]');
    };
    await answer(others[0], 'abracadabra');
    await until(artist, () => document.querySelector('[data-testid=gr-feed]').innerText.includes('abracadabra'));
    await shot(others[0], 'guess');
    await shot(others[1], 'guess');
    // whole words, inside the game: "table" is also in the name of the player called "tablet"
    if (await others[1].evaluate((w) => ((plain) => plain(document.querySelector('.gr').innerText).includes(plain(w)))((x) => ` ${x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `), word)) errors.push(`turn ${turn}: ${others[1].label} can read the word`);
    // the artist's word, typed as it is by players who may read the other language
    await answer(others[0], word.toUpperCase());
    await until(others[0], () => document.querySelector('.gr-word.is-known'));
    await shot(others[0], 'found');
    await answer(others[1], word);
    await until(pc, () => document.querySelector('.gr').dataset.phase === 'show');
    await Promise.all(all.map((p) => shot(p, 'show')));
    console.log(`drawing ${turn}: ${artist.label}, "${word}", same on every device`);
  }
  await Promise.all(all.map((p) => p.waitForSelector('[data-over]', { timeout: 30000 })));
  for (const p of all) {
    await p.waitForSelector('[data-testid=end]');
    await shot(p, 'end');
    await p.click('[data-testid=peek]');
    await until(p, () => document.querySelectorAll('.gr-photo img').length === 3);
    await shot(p, 'album');
  }
  await phone.locator('[data-testid=gr-photo]').first().click();
  await shot(phone, 'photo');
}
if (!only || only === 'robots' || only === 'small') {
  const p = await open(only === 'small' ? 'small' : 'tablet', LANG === 'fr' ? 'en' : 'fr');
  p.label += '-robots';
  await host(p, only === 'small' ? 4 : 9, /^1$/, /^60/);
  await p.waitForTimeout(1500); // the robots' files
  await p.click('[data-testid=start]');
  await p.waitForSelector('.gr');
  const t0 = Date.now();
  const did = new Set();
  let answers = 0;
  while (Date.now() - t0 < 200000 && !(did.has('mine') && did.has('robot'))) {
    const s = await at(p);
    if (await p.locator('[data-testid=gr-choice]').count()) {
      await shot(p, 'pick');
      await p.locator('[data-testid=gr-choice]').first().click();
      await draw(p);
      await shot(p, 'draw');
      did.add('mine');
    } else if (s.phase === 'draw' && !(await p.locator('.gr.is-artist').count()) && !did.has('robot')) {
      await p.waitForTimeout(14000);
      if ((await picture(p)).every((n) => n > 240)) throw new Error('the robot draws nothing');
      await shot(p, 'watch');
      did.add('robot');
    }
    answers = Math.max(answers, await p.locator('[data-testid=gr-feed] li:not(.gr-feed-none)').count());
    if (answers && did.has('robot') && !did.has('mine') && Date.now() - t0 > 60000) break; // its turn may come much later
    await p.waitForTimeout(300);
  }
  await shot(p, 'later');
  if (!did.has('robot') || !answers) throw new Error(`robots: ${[...did]}, ${answers} answers`);
  console.log('robots draw and answer:', [...did].join(', '), answers);
}
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
