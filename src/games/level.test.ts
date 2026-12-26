import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { GAMES } from './registry';
import { GAME_STRINGS } from '../client/games/strings';
import { en } from '../client/i18n/en';
import { fr } from '../client/i18n/fr';
import { LEVELS, robotLevel, puzzleLevel } from '../shared/level';
import { seeded } from '../shared/rng';
import { loadDictionary, setLoader } from './lettra/dict';
import { klondike, stockDone, type KState } from './klondike/logic';
import { mahjong, kindness, type MState } from './mahjong/logic';
import { blocks, SHAPES, type BState } from './blocks/logic';
import { spider } from './spider/logic';
import { carry } from '../net/solo';

const me = [{ id: 'p', name: 'Martin' }];

describe('every game has the same difficulty choice', () => {
  it.each(Object.keys(GAMES))('%s', (id) => {
    const g = GAMES[id];
    expect(g.options[0]).toBe(g.solo ? puzzleLevel : robotLevel);
    for (const lang of ['en', 'fr'] as const) {
      const base = { en, fr }[lang];
      for (const l of LEVELS) expect(base['level.' + l]).toBeTruthy();
      if (g.solo) for (const l of LEVELS) expect(GAME_STRINGS[id][lang]['level.' + l], `${id} ${lang} ${l}`).toBeTruthy();
      // every other option still has its words
      for (const o of g.options.slice(1)) for (const k of [o.label, ...o.choices.map((c) => c.label)]) expect(GAME_STRINGS[id][lang][k], `${id} ${lang} ${k}`).toBeTruthy();
    }
  });
});

/** Share of games won by one robot of level `a` against robots of level `b`. */
function winRate(id: string, a: number, b: number, games: number, players: number, options: Record<string, string | number> = {}) {
  const g = GAMES[id];
  let wins = 0;
  for (let i = 0; i < games; i++) {
    const rng = seeded(i * 7919 + 13);
    const strong = 'p' + (i % players);
    let s = g.setup(Array.from({ length: players }, (_, k) => ({ id: 'p' + k, name: 'p' + k })), { ...options, level: 2 }, rng);
    for (let n = 0; n < 6000 && !g.result(s); n++) {
      const who = g.activePlayers(s)[0];
      const r = g.apply(s, who, g.bot!({ ...s, level: who === strong ? a : b }, who, rng), rng);
      if (!r.ok) throw new Error(`${id}: ${r.error}`);
      s = r.state;
    }
    const w = g.result(s)?.winners;
    expect(w, `${id} finishes`).toBeTruthy();
    if (w!.includes(strong) && w!.length < players) wins++;
  }
  return wins / games;
}

describe('stronger robots win more often', () => {
  // fair would be 0.5
  it.each([
    ['cascade', 300, 0.55, {}],
    ['greedy', 300, 0.54, {}],
    ['finalo', 400, 0.55, {}],
    ['trento', 1500, 0.58, {}],
    ['chevaux', 600, 0.55, { horses: 4 }],
    ['loto', 1500, 0.55, {}],
    ['surpass', 120, 0.6, {}],
    ['checkers', 4, 0.6, {}],
  ] as const)('%s', (id, games, least, options) => {
    expect(winRate(id, 2, 1, games, 2, options)).toBeGreaterThan(least);
    if (id !== 'checkers') expect(winRate(id, 3, 2, games, 2, options)).toBeGreaterThan(least);
  }, 60000);
  it('jokero (more luck in the deal)', () => {
    expect(winRate('jokero', 2, 1, 500, 2, { goal: 3 })).toBeGreaterThan(0.54);
    expect(winRate('jokero', 3, 1, 500, 2, { goal: 3 })).toBeGreaterThan(0.6);
  }, 60000);
  it('chess', () => expect(winRate('chess', 2, 1, 3, 2)).toBeGreaterThan(0.6), 60000);
  it('lettra', async () => {
    setLoader(async (l) => fs.readFileSync(`public/dict/${l}.txt`, 'utf8'));
    await loadDictionary('fr');
    expect(winRate('lettra', 2, 1, 6, 2, { lang: 'fr' })).toBeGreaterThan(0.6);
    expect(winRate('lettra', 3, 2, 6, 2, { lang: 'fr' })).toBeGreaterThan(0.6);
  }, 60000);
});

describe('one-player levels', () => {
  it('klondike: Expert has three trips through the stock, and its deals can still be won', () => {
    const rng = seeded(5);
    let s: KState = klondike.setup(me, { level: 'expert' }, rng);
    expect([s.sure, s.draw]).toEqual([true, 3]);
    let draws = 0;
    for (;;) {
      const r = klondike.apply(s, 'p', { t: 'draw' }, rng);
      if (!r.ok) break;
      s = r.state;
      draws++;
    }
    expect(stockDone(s.core)).toBe(true);
    expect(draws).toBe(8 * 3 + 2);
    const back = klondike.apply(s, 'p', { t: 'undo' }, rng);
    expect(back.ok).toBe(true);
    expect(klondike.setup(me, { level: 'easy', deal: 'any' }, seeded(1)).sure).toBe(true);
  });
  it('mahjong: harder boards trip up careless players, and shuffles run out', () => {
    const score = (level: string) => {
      let k = 0;
      for (let i = 0; i < 8; i++) {
        const s: MState = mahjong.setup(me, { level, size: 'easy' }, seeded(i + 1));
        k += kindness(s.pos, s.faces, seeded(99), 20);
      }
      return k;
    };
    expect(score('easy')).toBeGreaterThan(score('hard'));
    expect(score('medium')).toBeGreaterThan(score('expert'));
    const rng = seeded(2);
    let s: MState = mahjong.setup(me, { level: 'hard' }, rng);
    for (let i = 0; i < 2; i++) {
      const r = mahjong.apply(s, 'p', { t: 'shuffle' }, rng);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    expect(mahjong.apply(s, 'p', { t: 'shuffle' }, rng)).toEqual({ ok: false, error: 'mahjong.err.noMix' });
  }, 30000);
  it('blocks: pieces grow and undos shrink', () => {
    const mean = (level: string) => {
      let n = 0;
      for (let i = 0; i < 200; i++) for (const p of blocks.setup(me, { level }, seeded(i)).hand) n += SHAPES[p!.shape].cells.length;
      return n;
    };
    const m = LEVELS.map(mean);
    expect(m).toEqual(m.slice().sort((a, b) => a - b));
    expect(LEVELS.map((level) => (blocks.setup(me, { level }, seeded(1)) as BState).undos)).toEqual([5, 3, 1, 0]);
  });
  it('spider: one more suit per level', () => {
    expect(LEVELS.map((level) => new Set((spider.setup(me, { level }, seeded(1)) as { cards: number[] }).cards.map((c) => Math.floor(c / 13))).size)).toEqual([1, 2, 3, 4]);
  });
  it('choices saved before the levels keep their meaning', () => {
    expect(carry('klondike', { draw: 3 }).level).toBe('hard');
    expect(carry('spider', { suits: 4 }).level).toBe('expert');
    expect(carry('blocks', { size: 8 })).toEqual({ size: 8, level: 'medium' });
    expect(carry('sudoku', { level: 'hard' })).toEqual({ level: 'hard' });
    expect(carry('spider', {})).toEqual({});
  });
  it('a game saved by an older version still opens', () => {
    for (const id of ['klondike', 'mahjong', 'blocks'] as const) {
      const s = { ...(GAMES[id].setup(me, { level: 'medium' }, seeded(3)) as object), level: undefined };
      expect((GAMES[id].view(s, 'p') as { level: string }).level).toBe('medium');
    }
  });
});
