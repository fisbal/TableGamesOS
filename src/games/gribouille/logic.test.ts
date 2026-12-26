import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import type { Beat, HostMsg } from '../../shared/types';
import { RoomHost } from '../../net/host';
import { fit, LIMIT } from '../../net/fit';
import { seeded } from '../../shared/rng';
import { BRAGS } from '../brag';
import { ARTIST, FIRST, IDLE_MS, STAGES, WORTH, beatWith, gribouille, judge, maskOf, plain, type GState, type Ink } from './logic';
import { INK_MAX, addTo, itemsOf, parts, type Op } from './ink';
import { loadRobots, recognise, setRobotLoader, sketchCount } from './robots';
import { WORDS } from './words';

const disk = (f: string) => fs.readFileSync(new URL('../../../public/ink/' + f, import.meta.url));
beforeAll(async () => {
  setRobotLoader(async () => {
    const b = disk('brain.bin');
    return [JSON.parse(disk('sketches.json').toString()), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer];
  });
  await loadRobots();
});

const table = (n: number, options = {}, seed = 1) => gribouille.setup(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), options, seeded(seed));
const rng = seeded(9);
function go(s: GState, id: string, a: Parameters<typeof gribouille.apply>[2]) {
  const r = gribouille.apply(s, id, a, rng);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const picked = (s: GState, w = s.choices[0]!) => go(s, s.artist, { t: 'pick', word: w });
const stroke: Op[] = [['s', 0, 1, 100, 100], ['p', 200, 100, 200, 200]];
const pass = (s: GState) => gribouille.live!.beat(s, gribouille.live!.clock(s)!.ms, [], rng)!.state;

describe('words', () => {
  it('every word is complete, short enough for a phone, and different once written plainly', () => {
    for (const w of WORDS) {
      expect(w.en[0] && w.fr[0] && [1, 2, 3].includes(w.tier), JSON.stringify(w)).toBeTruthy();
      for (const l of [w.en[0]!, w.fr[0]!]) expect(l.length, l).toBeLessThanOrEqual(20);
      for (const f of [...w.en, ...w.fr]) expect(plain(f).length, f).toBeGreaterThan(1);
    }
    expect(new Set(WORDS.map((w) => w.en[0])).size).toBe(WORDS.length);
    expect(WORDS.filter((w) => w.qd && !sketchCount(w.qd)).map((w) => w.qd)).toEqual([]);
  });
  it('answers count in both languages, whatever the accents, capitals and articles', () => {
    const elephant = WORDS.findIndex((w) => w.en[0] === 'elephant');
    for (const x of ['elephant', 'Éléphant', "l'éléphant", 'un elephant', 'The Elephants', ' ÉLÉPHANTS ']) expect(judge(x, elephant), x).toBe('ok');
    expect(judge('elefant', elephant)).toBe('near');
    expect(judge('girafe', elephant)).toBe('no');
    const web = WORDS.findIndex((w) => w.en[0] === 'spider web');
    expect(judge("toile d'araignée", web)).toBe('ok');
    expect(judge('Toile d’araignee', web)).toBe('ok');
    const eye = WORDS.findIndex((w) => w.en[0] === 'eye');
    expect(judge('oeil', eye)).toBe('ok');
  });
  it('letters: spaces and signs are shown, never more than half of the letters', () => {
    expect(maskOf('arc-en-ciel', [0, 1, 2, 4, 5, 7, 8, 9, 10], 0)).toBe('___-__-____');
    for (const w of WORDS)
      for (const l of ['en', 'fr'] as const) {
        const n = (w[l][0]!.match(/[\p{L}\p{N}]/gu) ?? []).length;
        const order = [...w[l][0]!].flatMap((c, i) => (/[\p{L}\p{N}]/u.test(c) ? [i] : []));
        expect((maskOf(w[l][0]!, order, 3).match(/_/g) ?? []).length).toBeGreaterThanOrEqual(n / 2);
      }
  });
});

describe('a turn', () => {
  it('only the artist sees the choices and the word; a near miss stays private', () => {
    let s = table(4);
    const others = s.players.map((p) => p.id).filter((p) => p !== s.artist);
    expect(gribouille.view(s, s.artist).choices).toHaveLength(3);
    for (const o of [...others, null]) expect(gribouille.view(s, o).choices).toBeNull();
    s = picked(s, s.choices.find((w) => plain(WORDS[w]!.en[0]!).length > 4) ?? s.choices[0]!);
    const answer = WORDS[s.word]!.en[0]!;
    s = go(s, others[0]!, { t: 'guess', text: answer + 'q' });
    for (const o of [others[1]!, others[2]!, null]) {
      const v = gribouille.view(s, o);
      expect(v.word).toBeNull();
      expect(v.mask!.en).not.toMatch(/[a-z]/i);
      expect(JSON.stringify(v)).not.toContain(answer);
      expect(v.feed).toEqual([{ n: 1, by: others[0], k: 'near' }]);
    }
    expect(gribouille.view(s, others[0]!).feed[0]!.text).toBe(answer + 'q');
    s = go(s, others[1]!, { t: 'guess', text: answer });
    expect(gribouille.view(s, others[1]!).word).toBe(s.word);
    const v = gribouille.view(s, others[2]!);
    expect(v.word).toBeNull();
    expect(JSON.stringify(v.feed)).not.toContain(answer + '"');
    expect(gribouille.apply(s, others[1]!, { t: 'guess', text: 'x' }, rng).ok).toBe(false);
    expect(gribouille.apply(s, s.artist, { t: 'guess', text: answer }, rng).ok).toBe(false);
  });
  it('fast answers are worth more, and the artist is paid for each player who understood', () => {
    let s = picked(table(4));
    const tier = WORDS[s.word]!.tier;
    const [a, b, c] = s.players.map((p) => p.id).filter((p) => p !== s.artist);
    const artist = s.artist;
    const text = WORDS[s.word]!.fr[0]!;
    s = go(s, artist, { t: 'ink', turn: 1, at: 0, ops: stroke });
    s = go(s, a!, { t: 'guess', text });
    s = pass(s);
    expect(s.stage).toBe(1);
    s = go(s, b!, { t: 'guess', text });
    s = pass(pass(pass(s)));
    expect([s.phase, s.why]).toEqual(['show', 'time']);
    const score = (id: string) => s.players.find((p) => p.id === id)!.score;
    expect([score(a!), score(b!), score(c!), score(artist)]).toEqual([WORTH[0] + FIRST, WORTH[1], 0, Math.round((ARTIST * 2) / 3) + 2 * (tier - 1)]);
    expect(s.past[0]!.ops).toEqual(stroke);
    s = pass(s);
    expect([s.phase, s.turn, s.ops.length]).toEqual(['pick', 2, 0]);
  });
  it('ends as soon as everybody has found it; a drawing nobody missed earns a show', () => {
    let s = picked(table(3));
    const before = s;
    for (const p of s.players) if (p.id !== s.artist) s = go(s, p.id, { t: 'guess', text: WORDS[s.word]!.en[0]! });
    expect([s.phase, s.why]).toEqual(['show', 'all']);
    expect(BRAGS.gribouille!(s, before, 'x', {})).toBe(s.artist);
  });
  it('an artist who is not there loses the turn', () => {
    const s = picked(table(3));
    expect(gribouille.live!.beat(s, IDLE_MS - 1, [], rng)).toBeNull();
    expect(gribouille.live!.beat(s, IDLE_MS, [], rng)!.state.why).toBe('idle');
    const drawn = go(s, s.artist, { t: 'ink', turn: 1, at: 0, ops: stroke });
    expect(gribouille.live!.beat(drawn, IDLE_MS, [], rng)).toBeNull();
  });
  it('without a choice, the first countdown picks a word', () => expect(pass(table(2)).phase).toBe('draw'));
  it.each([2, 5, 10])('%i players: everybody draws as often, whoever leaves', (n) => {
    let s = table(n, { rounds: 2 });
    const drew: Record<string, number> = {};
    while (!gribouille.result(s)) {
      if (s.phase === 'pick') drew[s.artist] = (drew[s.artist] ?? 0) + 1;
      s = pass(s);
    }
    expect(Object.values(drew)).toEqual(Array(n).fill(2));
    s = picked(table(n));
    const gone = s.artist;
    s = gribouille.onPlayerLeave!(s, gone, rng);
    if (n === 2) expect(gribouille.result(s)!.winners).toEqual([s.players[0]!.id]);
    else {
      expect([s.phase, s.why]).toEqual(['show', 'left']);
      expect(s.queue).not.toContain(gone);
      while (!gribouille.result(s)) s = pass(s);
    }
  });
});

describe('ink', () => {
  it('undo takes back the last line, filling or clearing', () => {
    const items = itemsOf([...stroke, ['f', 4, 10, 10], ['c'], ['u'], ['u']]);
    expect(items).toEqual([{ k: 's', c: 0, w: 1, p: [100, 100, 200, 100, 200, 200] }]);
    addTo(items, ['u']);
    addTo(items, ['u']);
    addTo(items, ['p', 1, 1]);
    expect(items).toEqual([]);
  });
  it('refuses strangers, nonsense and endless drawings; what is sent twice counts once', () => {
    let s = picked(table(3));
    const other = s.players.find((p) => p.id !== s.artist)!.id;
    const bad = (id: string, a: object) => expect(gribouille.apply(s, id, { t: 'ink', turn: 1, at: 0, ops: stroke, ...a } as never, rng).ok, JSON.stringify(a)).toBe(false);
    bad(other, {});
    bad(s.artist, { turn: 2 });
    bad(s.artist, { at: 1 });
    for (const op of [['s', 99, 1, 1, 1], ['s', 0, 1], ['p', 1], ['p', 5000, 1], ['p', '1', 1], ['x'], 'c', ['f', 1, 900, 1]]) bad(s.artist, { ops: [op] });
    bad(s.artist, { ops: Array(41).fill(['c']) });
    s = go(s, s.artist, { t: 'ink', turn: 1, at: 0, ops: stroke });
    s = go(s, s.artist, { t: 'ink', turn: 1, at: 1, ops: [stroke[1]!, ['c']] });
    expect(s.ops).toEqual([...stroke, ['c']]);
    let n = 0;
    for (;;) {
      const r = gribouille.apply(s, s.artist, { t: 'ink', turn: 1, at: s.ops.length, ops: [['p', ...Array(200).fill(5)]] }, rng);
      if (!r.ok) break;
      s = r.state;
      n += 200;
    }
    expect(n).toBeGreaterThan(INK_MAX * 0.95);
    for (const what of [{ turn: 1 }, { turn: 1, from: 3 }]) {
      const got = gribouille.live!.sync(s, what) as Ink[];
      expect(got.flatMap((x) => x.ops)).toEqual(s.ops.slice(what.from ?? 0));
      for (const data of got) expect(JSON.stringify({ t: 'live', data }).length).toBeLessThan(LIMIT);
    }
    expect(parts(s.ops, 9999)).toEqual([]);
  });
});

describe('at a real table', () => {
  it('ink goes to the others without a new picture of the table, and a late device catches up', () => {
    const box: Record<string, HostMsg[]> = {};
    let now = 1000;
    const h = new RoomHost({ code: 'ABCDE', gameId: 'gribouille', hostName: 'Martin' }, (id, m) => (box[id] ??= []).push(m), seeded(4));
    (h as any).now = () => now;
    const ana = h.hello('Ana'), bob = h.hello('Bob');
    if (!ana.ok || !bob.ok) throw 0;
    h.handle(h.hostId, { t: 'options', options: { rounds: 1 } });
    h.handle(h.hostId, { t: 'start' });
    h.stop();
    const s = () => h.room.state as GState;
    const artist = s().artist;
    h.handle(artist, { t: 'action', action: { t: 'pick', word: s().choices[0] } });
    for (const k in box) box[k] = [];
    h.handle(artist, { t: 'action', action: { t: 'ink', turn: 1, at: 0, ops: stroke } });
    expect(box[artist]).toEqual([]);
    for (const id of [h.hostId, ana.playerId, bob.playerId]) if (id !== artist) expect(box[id]).toEqual([{ t: 'live', data: { turn: 1, at: 0, ops: stroke } }]);
    h.handle(artist, { t: 'action', action: { t: 'ink', turn: 7, at: 0, ops: stroke } });
    expect(box[artist]).toEqual([]);
    const guest = ana.playerId;
    box[guest] = [];
    h.handle(guest, { t: 'sync', what: { turn: 1, from: 1 } });
    expect(box[guest]).toEqual([{ t: 'live', data: { turn: 1, at: 1, ops: [stroke[1]] } }]);
    // the countdown is told, and time moves the game on
    now += 5000;
    expect(h.snapshotFor(guest).clock).toEqual({ left: 80_000 * STAGES[0] - 5000, of: 80_000 * STAGES[0] });
    now += 80_000 * STAGES[0];
    h.beat();
    expect(s().stage).toBe(1);
    expect(h.snapshotFor(guest).clock!.left).toBe(80_000 * STAGES[1]);
    for (const m of box[guest]!) expect(JSON.stringify(fit(m)).length).toBeLessThan(LIMIT);
    for (let i = 0; i < 400 && h.room.status === 'playing'; i++) (now += 20_000), h.beat();
    expect(h.room.status).toBe('ended');
    expect(s().past).toHaveLength(3);
    h.stop();
  });
  it.each([3, 4, 10])('%i players: the table votes out whoever draws, and goes on to the end', (n) => {
    let now = 0;
    const h = new RoomHost({ code: 'ABCDE', gameId: 'gribouille', hostName: 'Martin' }, () => {}, seeded(n));
    (h as any).now = () => now;
    for (let i = 1; i < n; i++) h.hello('P' + i);
    h.handle(h.hostId, { t: 'start' });
    let removed = 0;
    while (h.room.status === 'playing' && now < 5e6) {
      now += 4000;
      h.beat();
      const s = h.room.state as GState;
      const voters = h.room.players.map((p) => p.id).filter((id) => id !== s.artist);
      if (s.phase !== 'draw' || s.artist === h.hostId || removed >= n - 2) continue;
      h.handle(voters[0]!, { t: 'voteStart', playerId: s.artist });
      const vote = h.snapshotFor(voters[0]!).vote!;
      for (const v of voters.slice(1)) if (h.snapshotFor(v).vote) h.handle(v, { t: 'vote', id: vote.id, yes: true });
      expect(h.room.players.some((p) => p.id === s.artist)).toBe(false);
      removed++;
    }
    expect(removed).toBe(n - 2);
    expect(h.room.status).toBe('ended');
    h.stop();
  });
  it('robots alone play to the end: they draw, answer, and score', () => {
    for (const n of [1, 9]) {
      let now = 0;
      const h = new RoomHost({ code: 'BOTSS', gameId: 'gribouille', hostName: 'Martin' }, () => {}, seeded(n));
      (h as any).now = () => now;
      for (let i = 0; i < n; i++) h.handle(h.hostId, { t: 'addBot' });
      h.handle(h.hostId, { t: 'options', options: { rounds: 1 } });
      h.handle(h.hostId, { t: 'start' });
      h.stop();
      while (h.room.status === 'playing' && now < 3e6) (now += 150), h.beat();
      const s = h.room.state as GState;
      expect(h.room.status).toBe('ended');
      expect(s.past).toHaveLength(n + (s.past.some((p) => p.by === h.hostId) ? 1 : 0));
      expect(s.past.filter((p) => p.by !== h.hostId).every((p) => p.ops.length > 5)).toBe(true);
      if (n === 9) expect(s.players.filter((p) => p.score > 0).length).toBeGreaterThan(6);
      expect(s.players.find((p) => p.id === h.hostId)!.score).toBe(0);
      h.stop();
    }
  }, 60_000);
});

/** Drawings by other people, that the robots have never seen. */
const people: Record<string, number[][]> = JSON.parse(fs.readFileSync(new URL('./people.test.json', import.meta.url)).toString());
const opsOf = (d: number[][]): Op[] => d.map((s) => ['s', 0, 1, ...s.map((n, i) => Math.round(n * 2) + (i % 2 ? 50 : 150))] as Op);

describe('robots really look at the drawing', () => {
  it('know most drawings at first sight', () => {
    let right = 0;
    for (const [cat, d] of Object.entries(people)) {
      const r = recognise(itemsOf(opsOf(d)))!;
      if ([...r].sort((a, b) => b[1] - a[1]).slice(0, 3).some(([c]) => c === cat)) right++;
    }
    expect(right / Object.keys(people).length).toBeGreaterThan(0.7);
    expect(recognise(itemsOf([['s', 0, 1, 5, 5]]))).toBeNull();
  });
  it('the higher the level, the more often and the faster they find', () => {
    const play = (level: number) => {
      let found = 0, points = 0;
      Object.entries(people).forEach(([cat, d], k) => {
        const word = WORDS.findIndex((w) => w.qd === cat);
        const r = seeded(k + 1);
        let s: GState = { ...table(4, {}, k), choices: [word] };
        const artist = s.artist;
        s = picked(s, word);
        const ops = opsOf(d);
        const bots = s.players.map((p) => p.id).filter((p) => p !== artist);
        for (let t = 0, at = 0, stage = 0; s.phase === 'draw'; t += 150, at += 150) {
          if (s.stage !== stage) (stage = s.stage), (at = 0);
          // the lines appear over the first 25 seconds
          const n = Math.min(ops.length, Math.floor((t / 25_000) * ops.length) + 1);
          if (n > s.ops.length) s = { ...s, ops: ops.slice(0, n) };
          const b: Beat<GState> | null = beatWith(s, at, bots, r, () => level);
          if (b) s = b.state;
        }
        found += s.found.length;
        points += bots.reduce((sum, id) => sum + (s.gains[id] ?? 0), 0);
      });
      const n = Object.keys(people).length * 3;
      return { found: found / n, points: points / n };
    };
    const [easy, medium, hard] = [play(1), play(2), play(3)];
    console.log('robots', easy, medium, hard);
    expect(medium.points).toBeGreaterThan(easy.points * 1.25);
    expect(hard.points).toBeGreaterThan(medium.points * 1.15);
    expect(easy.found).toBeGreaterThan(0.2);
    expect(hard.found).toBeLessThan(0.97);
  }, 60_000);
});
