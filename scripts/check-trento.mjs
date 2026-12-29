// Live check: Trento. A phone joins a PC table (two people + a robot) and they play to the end; ten players on a
// tablet; the 3D scene of a player going out (ONLY=exit, real 3D).
// Run with: node scripts/check-trento.mjs   (same servers as check-play.mjs; ONLY=pc|rounds|gifts|gold|tablet|small|exit; gold: CASES=three,storm…)
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const OUT = process.env.SHOTS || 'screens/trento';
const LANG = process.env.LANG_UI || 'fr';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const errors = [];

async function open(viewport, mobile, name, real3d) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.SCALE || 1), isMobile: mobile, hasTouch: mobile, locale: LANG === 'fr' ? 'fr-CA' : 'en-CA' });
  if (!real3d) await skipShow(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL);
  await p.evaluate((l) => localStorage.setItem('tgos.lang', l), LANG);
  await p.reload();
  await p.fill('[data-testid=name]', name);
  p.label = name;
  p.shots = new Set();
  return p;
}
async function host(p, robots, ...choices) {
  await p.click('[data-testid=create-trento]');
  const code = (await p.locator('[data-testid=room-code]').innerText({ timeout: 15000 })).replace(/[^A-Z0-9]/g, '');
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
const top0 = (d) => Math.max(...d);
const count = {};
let useBest = false;
/** One step for this player if there is something to do. Clicks are forced: some buttons pulse. */
async function step(p) {
  const s = await p.evaluate(() => {
    const has = (id) => !!document.querySelector(`[data-testid=${id}]`);
    return {
      over: !!document.querySelector('[data-over]'), heat: has('tr-heat-card'), coach: has('coach'), roll: has('tr-roll'), reroll: has('tr-reroll'), keep: has('tr-keep') || has('tr-best'), strike: has('tr-strike'), block: has('tr-noblock'), use: document.querySelector('.tr-use')?.dataset.testid, prize: has('tr-prize-points'), target: has('tr-target'), exit: has('tr-exit'),
      rolling: !!document.querySelector('.is-rolling'),
      say: document.querySelector('[data-testid=tr-say]')?.className.match(/is-(\w+)/)?.[1],
      dice: [...document.querySelectorAll('button.tr-die')].map((d) => +d.dataset.value),
    };
  });
  if (s.over) return 'end';
  const tap = (sel, o = {}) => p.click(sel, { force: true, timeout: 1500, ...o });
  if (s.heat && count.wantHeat) return 'heat';
  if (s.coach) return await shot(p, 'coach'), await tap('[data-testid=coach-next]'), 'ui';
  if (s.exit) return await shot(p, 'exit', 500), 'wait';
  if (s.say && s.say !== 'plain') await shot(p, 'say-' + s.say, 250);
  // use the block (or the ice) one time out of two
  if (s.prize) return await shot(p, 'prize', 300), await tap('[data-testid=tr-prize-points]'), 'prize';
  if (s.block) return await shot(p, 'block', 300), await tap((count.block ?? 0) % 2 ? '[data-testid=tr-noblock]' : '[data-testid=tr-block], [data-testid=tr-mirror]'), 'block';
  // gifts go into every attack
  if (s.use) return await shot(p, 'use', 300), await tap(`[data-testid=${s.use}]`), 'use';
  if (s.roll) return await shot(p, 'start'), await tap('[data-testid=tr-roll]'), 'roll';
  if (s.target) return await shot(p, 'aim', 300), await tap('[data-testid=tr-target]'), 'strike';
  if (s.strike) return await shot(p, 'attack', 300), await tap('[data-testid=tr-strike]'), 'strike';
  if (s.keep && s.dice.length && !s.rolling) {
    // the dice a careful player keeps: every 5 and 6, or else the best one
    if (s.reroll && top0(s.dice) < 5) return await tap('[data-testid=tr-reroll]'), 'reroll';
    if (useBest) await tap('[data-testid=tr-best]');
    const top = Math.max(...s.dice);
    const pick = s.dice.map((d, i) => (d >= 5 ? i : -1)).filter((i) => i >= 0);
    for (const i of useBest ? [] : pick.length ? pick : [s.dice.indexOf(top)]) await tap(`[data-testid=tr-die-${i}]`);
    await shot(p, 'pick', 300);
    return await tap('[data-testid=tr-keep]'), 'keep';
  }
  return 'wait';
}
async function play(pages, label, { until = 'end', seconds = 500 } = {}) {
  const t0 = Date.now();
  let at = Date.now(), text = '';
  for (const k of Object.keys(count)) delete count[k];
  if (until === 'heat') Object.defineProperty(count, 'wantHeat', { value: 1, configurable: true });
  while (Date.now() - t0 < seconds * 1000) {
    for (const p of pages) {
      const k = await step(p).catch((e) => {
        if (/Timeout/.test(e.message)) return 'retry'; // the table moved under the tap
        throw e;
      });
      if (k !== 'wait') count[k] = (count[k] ?? 0) + 1;
    }
    if (count.end || (until === 'heat' && count.heat) || (typeof until === 'number' && (count.keep ?? 0) >= until)) break;
    const now = await pages[0].evaluate(() => document.querySelector('.tr')?.innerText + [...document.querySelectorAll('.tr-die')].map((d) => d.dataset.value).join(''));
    if (now !== text) (text = now), (at = Date.now());
    if (Date.now() - at > 30000) {
      for (const p of pages) await p.screenshot({ path: `${OUT}/${p.label}-stuck.png` });
      throw new Error(`trento ${label}: nothing moved for 30 seconds`);
    }
    await pages[0].waitForTimeout(100);
  }
  console.log(`trento ${label}:`, JSON.stringify(count));
  if ((until === 'end' && !count.end) || (until === 'heat' && !count.heat)) throw new Error(`trento ${label}: the game did not finish`);
}

const only = process.env.ONLY;
if (!only || only === 'pc') {
  const pc = await open({ width: 1440, height: 900 }, false, 'pc');
  const phone = await open({ width: 390, height: 844 }, true, 'phone');
  const code = await host(pc, 1, /^20 \(/);
  await phone.fill('[data-testid=code]', code);
  await phone.click('[data-testid=join]');
  await phone.waitForSelector('[data-testid=room-code]', { timeout: 30000 });
  await shot(pc, 'lobby');
  await pc.click('[data-testid=start]');
  await Promise.all([pc, phone].map((p) => p.waitForSelector('.tr', { timeout: 15000 })));
  await play([pc, phone], 'pc + phone + robot', { seconds: 720 }); // the length is a matter of chance
  // the results wait for the loser to leave the table
  await phone.waitForSelector('[data-testid=end]', { timeout: 20000 });
  await shot(phone, 'end', 500);
}
if (!only || only === 'gold') {
  // Golden dice: a saved table is changed so that every combination and every gift is played.
  const FR = LANG === 'fr';
  const size = JSON.parse(process.env.SIZE || '[360,780]');
  const p = await open({ width: size[0], height: size[1] }, size[0] < 1000, 'gold' + size[0]);
  await p.evaluate((cases) => ['tgos.trento.coach', 'tgos.trento.coach.gifts', ...(cases ? ['tgos.trento.coach.gold'] : [])].forEach((k) => localStorage.setItem(k, '1')), !!process.env.CASES && !process.env.CASES.includes('three'));
  await p.reload();
  await p.fill('[data-testid=name]', 'Martin');
  await host(p, Number(process.env.BOTS || 3));
  await p.click('[data-testid=start]');
  await p.waitForSelector('.tr');
  const many = { ice: 2, block: 1, mirror: 3, double: 1, steal: 4, storm: 1, skip: 2, reroll: 12 };
  for (const [name, kept, roll, mine, foes, then, points] of [
    ['three', [3, 3, 3, 5], [5, 6], {}, {}, '', [25]],
    ['take', [2, 2, 2, 2], [5, 6], {}, {}, 'points', [36]],
    ['go', [6, 6, 6, 6], [5, 5], {}, {}, 'go', []],
    ['five', [1, 1, 1, 1], [1, 4], { ice: true }, {}, 'mirror', [30]],
    ['six', [2, 2, 2, 2], [2, 2], {}, {}, '', [45]],
    ['storm', [6, 6, 6, 5], [5, 4], { storm: 1, double: 2, steal: 1 }, { block: 1 }, 'strike', []],
    ['loss', [6, 6, 5, 4], [3, 1], { ice: 2 }, {}, 'ice', [30]],
    ['asked', [], [], { mirror: 1, block: 2 }, {}, 'asked', [30]],
    ['again', [], [], { mirror: 2, block: 2 }, { mirror: 1 }, 'asked', [30]],
    ['mirror', [6, 6, 6, 5], [5, 4], {}, { mirror: true, stars: 99 }, 'strike', []],
    ['skip', [], [], { skip: true }, {}, 'skip', []],
    ['hands', [6, 6, 6, 5], [5, 4], { safe: true, ...many }, { ...many, safe: true, stars: 99 }, 'look', []],
  ].filter(([name]) => !process.env.CASES || process.env.CASES.split(',').includes(name))) {
    await p.goto('about:blank');
    await p.goto(URL + 'manifest.webmanifest').catch(() => {});
    await p.evaluate(([kept, roll, mine, foes, name]) => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('tgos.host.'));
      const room = JSON.parse(localStorage.getItem(k));
      const me = room.state.players.findIndex((x) => x.id === room.hostId);
      room.state.players = room.state.players.map((x, i) => ({ id: x.id, points: 30, out: 0, stars: i === me ? 99 : 0, ...(i === me ? mine : foes) }));
      Object.assign(room.state, { round: 1, turn: me, first: me, phase: roll.length ? 'pick' : 'start', kept, roll, attack: null, ask: null, prize: null, shown: null, winner: null, ev: [] });
      // a robot is about to hit me, with so many dice that it cannot miss
      if (name === 'asked' || name === 'again') Object.assign(room.state, { turn: (me + 1) % room.state.players.length, phase: 'attack', attack: { face: 5, who: room.hostId, dice: 40, dealt: 0, hits: 0 } });
      Object.assign(room, { status: 'playing', winners: null });
      localStorage.setItem(k, JSON.stringify(room));
    }, [kept, roll, mine, foes, name]);
    await p.goto(URL);
    await p.click('[data-testid=resume]');
    if (then === 'skip') {
      await p.waitForSelector('[data-testid=tr-skip]');
      await shot(p, 'skip-start', 300);
      await p.click('[data-testid=tr-skip]');
      if (Number(process.env.BOTS || 3) > 1) {
        await p.waitForSelector('[data-testid=tr-target]');
        await shot(p, 'skip-who', 300);
        await p.click('[data-testid=tr-target]', { force: true });
      }
      await p.waitForSelector('.tr-seat.is-missing', { timeout: 5000 });
      await shot(p, 'skip-done', 250);
      await p.waitForSelector('[data-testid=tr-roll]');
      await p.waitForSelector('[data-testid=tr-skip]', { state: 'detached' });
      await shot(p, 'skip-roll', 300);
      continue;
    }
    if (then === 'asked') {
      await p.waitForSelector('[data-testid=tr-mirror]', { timeout: 15000 });
      await shot(p, name, 500);
      await p.click('[data-testid=tr-mirror]');
      if (name === 'again') {
        // the robot sends it back again, and so do I
        await p.waitForSelector('[data-testid=tr-mirror]', { state: 'detached' });
        await p.waitForSelector('[data-testid=tr-mirror]', { timeout: 15000 });
        await shot(p, 'again-ask', 500);
        if (await p.$('[data-testid=tr-block]')) errors.push('gold again: a block cannot stop hits sent back');
        await p.click('[data-testid=tr-mirror]');
        await shot(p, 'again-sent', 350);
      }
      await p.waitForFunction(() => !document.querySelector('[data-testid=tr-bag] [title^="Renvoi"], [data-testid=tr-bag] [title^="Send back"]'), null, { timeout: 8000 });
      await shot(p, name + '-back', 250);
      const now = await p.evaluate(() => +document.querySelector('.tr-seat.is-me .tr-shield b').textContent);
      if (now < 30) errors.push(`gold ${name}: ${now} points after sending the hits back`);
      continue;
    }
    await p.waitForSelector('[data-testid=tr-all]', { state: 'attached' });
    if (name === 'three') {
      await p.waitForSelector('[data-testid=coach]');
      await shot(p, 'coach', 500);
      await p.click('[data-testid=coach-next]');
    }
    await p.waitForTimeout(300);
    if (then === 'look') {
      await shot(p, name);
      await p.click('[data-testid=tr-bag]');
      await shot(p, name + '-say', 400);
      continue;
    }
    await p.click('[data-testid=tr-all]');
    await shot(p, name + '-near', 250);
    await p.click('[data-testid=tr-keep]');
    if (['points', 'go', 'mirror'].includes(then)) {
      await p.waitForSelector(`[data-testid=tr-prize-${then}]`);
      await shot(p, name + '-prize', 500);
      await p.click(`[data-testid=tr-prize-${then}]`);
    }
    if (then === 'strike') {
      await p.waitForSelector('[data-testid=tr-strike], [data-testid=tr-target]', { timeout: 25000 });
      await shot(p, name + '-attack', 300);
      // nothing goes by itself: the gifts are there to be played, and the magnet leaves with rain of fire
      for (const g of name === 'storm' ? ['double', Number(process.env.BOTS || 3) > 1 ? 'storm' : 'steal'] : []) {
        await p.click(`[data-testid=tr-use-${g}]`);
        await p.waitForSelector(`[data-testid=tr-use-${g}]`, { state: 'detached' });
        await shot(p, `${name}-use-${g}`, 750);
        await p.waitForSelector('[data-testid=tr-strike], [data-testid=tr-target]', { timeout: 8000 });
      }
      if (name === 'storm' && (await p.$('.tr-use'))) errors.push('gold storm: a gift too many can be played');
      if (name === 'storm') await shot(p, 'storm-ready', 300);
    }
    if (then === 'ice') {
      await p.waitForSelector('[data-testid=tr-noblock]', { timeout: 8000 });
      await shot(p, 'loss-ask', 400);
      await p.click('[data-testid=tr-block]');
    }
    const seen = [];
    for (const t0 = Date.now(); Date.now() - t0 < (then === 'strike' ? 9000 : 5000); await p.waitForTimeout(40)) {
      // the attack goes on until it is over
      if (then === 'strike') await p.click('[data-testid=tr-strike], [data-testid=tr-target]', { force: true, timeout: 60 }).catch(() => {});
      const say = await p.evaluate(() => document.querySelector('[data-testid=tr-say]')?.textContent);
      if (say && !seen.includes(say)) seen.push(say), await shot(p, `${name}-${seen.length}`, 250);
    }
    const now = await p.evaluate(() => +document.querySelector('.tr-seat.is-me .tr-shield b').textContent);
    console.log('gold', name, now, seen);
    const want = { three: FR ? /cadeau/i : /gift/i, six: /jackpot/i, five: FR ? /renvoi/i : /send/i }[name];
    if (want && !seen.some((x) => want.test(x))) errors.push(`gold ${name}: not told (${seen})`);
    if (points.length && !points.includes(now) && now > Math.min(...points)) errors.push(`gold ${name}: ${now} points`);
  }
}
if (!only || only === 'rounds') {
  // Heats: two devices play until the first one is over (FULL=1: to the trophy), the best dice kept with the button.
  const a = await open({ width: 360, height: 780 }, true, 'rounds-host');
  const b = await open({ width: 390, height: 844 }, true, 'rounds-friend');
  const code = await host(a, 0, /^3 (manches|rounds)/, /^20 \(/);
  await b.fill('[data-testid=code]', code);
  await b.click('[data-testid=join]');
  await a.click('[data-testid=start]');
  await Promise.all([a, b].map((p) => p.waitForSelector('.tr', { timeout: 15000 })));
  useBest = true;
  const cards = [a, b].map((p) => p.waitForSelector('[data-testid=tr-heat-card]', { timeout: 400000 }).then(() => shot(p, 'heat', 500)));
  await play([a, b], 'two phones, heats', { until: process.env.FULL ? 'end' : 'heat', seconds: 1500 });
  await Promise.all(cards);
  for (const p of [a, b]) {
    if (process.env.FULL) {
      await p.waitForSelector('[data-testid=standings]', { timeout: 30000 });
      const won = await p.evaluate(() => [...document.querySelectorAll('[data-testid=standings] b')].map((x) => +x.textContent));
      console.log('result', p.label, won);
      if (!(won[0] > won[1] && won[0] + won[1] >= 3)) errors.push(`${p.label}: heats won ${won}`);
      await shot(p, 'end', 500);
    } else {
      await p.waitForSelector('[data-testid=tr-heat-card]', { state: 'detached', timeout: 15000 });
      await p.waitForSelector('[data-testid=tr-heat]');
      const now = await p.evaluate(() => [document.querySelector('[data-testid=tr-heat]').textContent, ...[...document.querySelectorAll('.tr-shield b')].map((x) => x.textContent)].join(' '));
      console.log('after the first heat:', p.label, now);
      if (!/2 (sur|of) 3 20 20/.test(now)) errors.push(`${p.label}: the second heat did not start afresh (${now})`);
      await shot(p, 'second');
    }
  }
}
if (!only || only === 'gifts') {
  // Points won and gifts: a saved table is changed so that each one comes with the next move.
  const FR = LANG === 'fr';
  const size = JSON.parse(process.env.SIZE || '[360,780]');
  const p = await open({ width: size[0], height: size[1] }, size[0] < 1000, 'gifts' + size[0]);
  await p.evaluate(() => ['tgos.trento.coach', 'tgos.trento.coach.gifts'].forEach((k) => localStorage.setItem(k, '1')));
  await p.reload();
  await p.fill('[data-testid=name]', 'Martin');
  await host(p, Number(process.env.BOTS || 1));
  await p.click('[data-testid=start]');
  await p.waitForSelector('.tr');
  for (const [name, kept, roll, mine, more, points, words] of [
    ['even', [6, 5, 5, 5], [5, 4], { stars: 3 }, {}, [35, 40], FR ? /cadeau/i : /gift/i],
    ['straight', [1, 2, 3, 4], [5, 6], { stars: 0 }, {}, [40, 45], FR ? /suite/i : /straight/i],
    ['six', [2, 2, 2, 2], [2, 2], { stars: 0 }, {}, [40, 45], FR ? /pareils/i : /six of a kind/i],
    ['ice', [6, 6, 6, 4], [3, 1], { stars: 0, ice: true }, {}, [30], FR ? /glace/i : /ice/i],
    ['hand', [6, 6, 6, 4], [3, 1], { stars: 0, block: true, reroll: true, ice: true }, {}, [], /./],
    ['fury', [6, 6, 6, 4], [3, 1], { stars: 0, ice: true }, { round: 5, first: 1 }, [30], FR ? /double/i : /double/i],
    // in heats, falling to 0 brings the next heat, and the trophy only after the last one
    ['heat', [1, 1, 1, 1], [1, 2], { points: 3, wins: 1 }, { heat: 2, rounds: 5 }, [30], /.*/],
    ['last', [1, 1, 1, 1], [1, 2], { points: 3 }, { heat: 5, rounds: 5 }, [0], /.*/],
  ]) {
    await p.goto('about:blank');
    await p.goto(URL + 'manifest.webmanifest').catch(() => {});
    await p.evaluate(([kept, roll, mine, more]) => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('tgos.host.'));
      const room = JSON.parse(localStorage.getItem(k));
      const me = room.state.players.findIndex((x) => x.id === room.hostId);
      const n = room.state.players.length;
      room.state.players.forEach((x, i) => Object.assign(x, { points: 30, out: 0, stars: 0, block: 0, reroll: 0, ice: 0, wins: 0, sit: false }, i === me ? mine : {}));
      Object.assign(room.state, { round: 1, turn: me, first: me, phase: 'pick', kept, roll, attack: null, ask: null, shown: null, winner: null, ev: [] }, more);
      room.state.rules.rounds = more.rounds ?? 0;
      delete room.state.rounds;
      if (more.first) room.state.first = (me + 1) % n;
      Object.assign(room, { status: 'playing', winners: null });
      localStorage.setItem(k, JSON.stringify(room));
    }, [kept, roll, mine, more]);
    await p.goto(URL);
    await p.click('[data-testid=resume]');
    await p.waitForSelector('[data-testid=tr-all]');
    await p.waitForTimeout(300);
    if (name === 'hand') {
      await p.waitForSelector('[data-testid=tr-reroll]');
      await shot(p, name);
      const rollId = await p.evaluate(() => document.querySelector('.tr-dice').outerHTML);
      await p.click('[data-testid=tr-reroll]');
      await p.waitForFunction((h) => document.querySelector('.tr-dice').outerHTML !== h, rollId);
      await p.waitForSelector('[data-testid=tr-reroll]', { state: 'detached' });
      continue;
    }
    if (name === 'straight') (await p.click('[data-testid=tr-die-0]')), await p.waitForSelector('[data-testid=tr-near]'), await shot(p, 'near');
    await p.click('[data-testid=tr-all]');
    await p.click('[data-testid=tr-keep]');
    if (name === 'ice' || name === 'fury') await p.click('[data-testid=tr-block]');
    const seen = [];
    for (const t0 = Date.now(); Date.now() - t0 < 7000; await p.waitForTimeout(40)) {
      if (await p.$('[data-testid=tr-exit]')) await shot(p, name + '-exit', 700);
      const say = await p.evaluate(() => document.querySelector('[data-testid=tr-say]')?.textContent);
      if (say && !seen.includes(say)) seen.push(say), await shot(p, `${name}-${seen.length}`, 250);
      if (seen.some((x) => words.test(x)) && Date.now() - t0 > (name === 'fury' ? 4000 : 5000)) break;
    }
    if (name === 'heat') {
      for (const t0 = Date.now(); Date.now() - t0 < 25000 && !(await p.$('[data-testid=tr-heat-card]')); await p.waitForTimeout(60))
        if (await p.$('[data-over]')) errors.push('heat: the trophy came before the last heat');
      await p.waitForSelector('[data-testid=tr-heat-card]', { timeout: 100 });
      await shot(p, 'heat-card', 600);
      await p.waitForSelector('[data-testid=tr-heat-card]', { state: 'detached' });
      await shot(p, 'heat-next', 300);
    }
    if (name === 'last') {
      await p.waitForSelector('[data-over]', { timeout: 30000 });
      await p.waitForSelector('[data-testid=end]', { timeout: 30000 });
      await shot(p, 'last-end', 400);
      // the options are still there for a replay
      await p.click('[data-testid=again]');
      await p.waitForSelector('.opt');
      continue;
    }
    const now = await p.evaluate(() => +document.querySelector('.tr-seat.is-me .tr-shield b').textContent.replace('✕', '0'));
    console.log(name, now, seen);
    if (!points.includes(now)) errors.push(`${name}: ${now} points instead of ${points}`);
    if (name === 'fury' && !(await p.$('[data-testid=tr-fury]'))) errors.push('fury: no sign that hits count double');
    if (!seen.some((x) => words.test(x))) errors.push(`${name}: not announced (${seen})`);
  }
}
if (!only || only === 'tablet') {
  const tab = await open({ width: 820, height: 1180 }, true, 'tablet');
  await host(tab, 9, /^(5 manches|5 rounds)/);
  await tab.click('[data-testid=start]');
  await tab.waitForSelector('.tr', { timeout: 15000 });
  await play([tab], 'tablet, 10 players', { until: Number(process.env.TURNS || 4) });
  await shot(tab, 'later', 900);
}
if (only === 'small') {
  const s = await open({ width: 360, height: 640 }, true, 'small');
  await host(s, Number(process.env.BOTS || 9));
  await s.click('[data-testid=start]');
  await s.waitForSelector('.tr', { timeout: 15000 });
  await play([s], 'small phone', { until: 4 });
  await shot(s, 'later', 900);
}
if (only === 'exit') {
  const p = await open({ width: 1280, height: 800 }, false, 'solo', true);
  await host(p, 1, /^20 \(/);
  await p.click('[data-testid=start]');
  await p.waitForSelector('.tr', { timeout: 15000 });
  await play([p], 'duel with real 3D');
  await p.waitForSelector('.tr-exit-stage canvas', { timeout: 60000 });
  await p.waitForSelector('[data-testid=podium]', { timeout: 90000 });
}
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
