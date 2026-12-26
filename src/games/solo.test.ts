import { describe, it, expect } from 'vitest';
import { seeded } from '../shared/rng';
import { klondike, solve, dealCore, tapMove, canMove as kCan, type KState } from './klondike/logic';
import { spider, locate, runLength, type SState } from './spider/logic';
import { mahjong, freeTiles, kindOf, type MState } from './mahjong/logic';
import { BOARDS } from './mahjong/boards';
import { sudoku, makePuzzle, countSolutions, grade, type UState } from './sudoku/logic';
import { blocks, canPlace, SHAPES, type BState } from './blocks/logic';

const me = [{ id: 'p', name: 'Martin' }];
const must = <S>(r: { ok: true; state: S } | { ok: false; error: string }): S => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe('klondike', () => {
  const follow = (seed: number, draw: number) => {
    const rng = seeded(seed);
    let s: KState = klondike.setup(me, { level: draw === 3 ? 'hard' : 'easy' }, rng);
    expect(s.sure).toBe(true);
    let steps = 0;
    while (!klondike.result(s) && steps++ < 900) {
      const v = klondike.view(s, 'p');
      if (v.canAuto) {
        s = must(klondike.apply(s, 'p', { t: 'auto' }, rng));
        continue;
      }
      s = must(klondike.apply(s, 'p', { t: 'hint' }, rng));
      const h = s.hint!;
      if (h.t === 'draw') s = must(klondike.apply(s, 'p', { t: 'draw' }, rng));
      else if (h.t === 'move') {
        const c = s.core;
        const piles: Record<string, number[]> = { w: c.waste, ...Object.fromEntries(c.found.map((p, i) => ['f' + i, p])), ...Object.fromEntries(c.tab.map((p, i) => ['t' + i, p])) };
        const from = Object.keys(piles).find((k) => piles[k].includes(h.uid))!;
        s = must(klondike.apply(s, 'p', { t: 'move', from, n: piles[from].length - piles[from].indexOf(h.uid), to: h.to }, rng));
      } else break;
      expect([...s.core.stock, ...s.core.waste, ...s.core.found.flat(), ...s.core.tab.flat()].sort((a, b) => a - b)).toEqual(Array.from({ length: 52 }, (_, i) => i));
    }
    return !!klondike.result(s);
  };
  it('deals winnable games, and following the hints wins them', () => {
    let won = 0;
    for (let i = 0; i < 6; i++) won += +follow(i + 1, 1);
    expect(won).toBeGreaterThanOrEqual(5);
    let won3 = 0;
    for (let i = 0; i < 4; i++) won3 += +follow(i + 50, 3);
    expect(won3).toBeGreaterThanOrEqual(3);
  });
  it('keeps shuffling until an expert deal is known to be winnable', () => {
    // this one needs more than 80 shuffles
    expect(klondike.setup(me, { level: 'expert' }, seeded(125)).sure).toBe(true);
  });
  it('hides face-down cards and undoes', () => {
    const rng = seeded(9);
    const s = klondike.setup(me, { level: 'hard', deal: 'any' }, rng);
    expect(klondike.view(s, 'p').faces.filter((f) => f !== null)).toHaveLength(7);
    const d = must(klondike.apply(s, 'p', { t: 'draw' }, rng));
    expect(d.core.waste).toHaveLength(3);
    expect(must(klondike.apply(d, 'p', { t: 'undo' }, rng)).core).toEqual(s.core);
    expect(klondike.apply(s, 'x', { t: 'draw' }, rng).ok).toBe(false);
    expect(klondike.apply(s, 'p', { t: 'move', from: 'zz', n: 1, to: 't9' }, rng).ok).toBe(false);
    for (const col of s.core.tab) {
      const m = tapMove(s.core, s.cards, col[col.length - 1]);
      if (m) expect(kCan(s.core, s.cards, m)).toBe(true);
    }
  });
  it('solver never claims an empty budget win', () => expect(solve(dealCore(), Array.from({ length: 52 }, (_, i) => i), 1, 0)).toBeNull());
});

describe('spider', () => {
  it('hints never go in circles, keep all 104 cards, and win most one-suit games', () => {
    let won = 0;
    for (const [g, suits] of [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 2], [8, 3], [9, 4]]) {
      const rng = seeded(g);
      let s: SState = spider.setup(me, { level: ['', 'easy', 'medium', 'hard', 'expert'][suits] }, rng);
      expect(s.core.tab.map((t) => t.length)).toEqual([6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
      const seen = new Map<string, number>();
      for (let i = 0; i < 500 && !spider.result(s); i++) {
        s = must(spider.apply(s, 'p', { t: 'hint' }, rng));
        const h = s.hint!;
        if (h.t === 'undo') {
          expect(s.core.stock).toHaveLength(0);
          break;
        }
        s = must(spider.apply(s, 'p', h.t === 'deal' ? h : { t: 'move', ...locate(s.core, h.uid)!, to: h.to }, rng));
        const key = s.core.tab.join('|') + '/' + s.core.stock.length;
        // refilling a column before a deal may show a position a second time, never more
        seen.set(key, (seen.get(key) ?? 0) + 1);
        expect(seen.get(key)).toBeLessThanOrEqual(2);
        expect(s.core.stock.length + s.core.tab.flat().length + s.core.done.flat().length).toBe(104);
      }
      if (suits === 1) won += +!!spider.result(s);
    }
    expect(won).toBeGreaterThanOrEqual(4);
  }, 60000);
  it('refuses runs of mixed suits and deals onto empty columns', () => {
    const rng = seeded(3);
    const s = spider.setup(me, { level: 'expert' }, rng);
    expect(runLength(s.core, s.cards, 0)).toBe(1);
    const hole = { ...s, core: { ...s.core, tab: s.core.tab.map((t, i) => (i === 0 ? [] : t)) } };
    expect(spider.apply(hole, 'p', { t: 'deal' }, rng)).toEqual({ ok: false, error: 'spider.err.empty' });
    expect(spider.view(s, 'p').faces.filter((f) => f !== null)).toHaveLength(10);
  });
});

describe('mahjong', () => {
  it('has sound boards', () => {
    for (const [name, b] of Object.entries(BOARDS)) {
      expect(b.pos.length % 2, name).toBe(0);
      expect(new Set(b.pos.map(String)).size, name).toBe(b.pos.length);
      const set = new Set(b.pos.map(String));
      // no two tiles of a layer overlap, and nothing floats
      for (const [x, y, z] of b.pos) {
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) expect(set.has(`${x + dx},${y + dy},${z}`), `${name} ${x},${y},${z}`).toBe(false);
        if (z) expect([-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => set.has(`${x + dx},${y + dy},${z - 1}`))), name).toBe(true);
      }
    }
    expect(BOARDS.turtle.pos).toHaveLength(144);
    expect(BOARDS.wall.pos).toHaveLength(144);
  });
  for (const size of ['easy', 'medium', 'wall', 'turtle'])
    it(`clears ${size} boards with hints and shuffles`, () => {
      for (let g = 0; g < 3; g++) {
        const rng = seeded(g + 7);
        let s: MState = mahjong.setup(me, { size }, rng);
        const kinds = new Map<number, number>();
        s.faces.forEach((f) => kinds.set(kindOf(f), (kinds.get(kindOf(f)) ?? 0) + 1));
        expect([...kinds.values()].every((n) => n % 2 === 0)).toBe(true);
        let steps = 0;
        while (!mahjong.result(s) && steps++ < 400) {
          if (mahjong.view(s, 'p').stuck) s = must(mahjong.apply(s, 'p', { t: 'shuffle' }, rng));
          s = must(mahjong.apply(s, 'p', { t: 'hint' }, rng));
          s = must(mahjong.apply(s, 'p', { t: 'pair', a: s.hint![0], b: s.hint![1] }, rng));
        }
        expect(mahjong.result(s)).toEqual({ winners: ['p'] });
      }
    });
  it('hides covered tiles, refuses blocked ones, undoes', () => {
    const rng = seeded(1);
    const s = mahjong.setup(me, { size: 'turtle' }, rng);
    const v = mahjong.view(s, 'p');
    expect(v.tiles.some((t) => t.face === null)).toBe(true);
    const free = freeTiles(s.pos, s.gone);
    const blocked = s.pos.findIndex((_, i) => !free.includes(i));
    expect(mahjong.apply(s, 'p', { t: 'pair', a: blocked, b: free[0] }, rng).ok).toBe(false);
    const h = must(mahjong.apply(s, 'p', { t: 'hint' }, rng)).hint!;
    const n = must(mahjong.apply(s, 'p', { t: 'pair', a: h[0], b: h[1] }, rng));
    expect(must(mahjong.apply(n, 'p', { t: 'undo' }, rng)).gone).toEqual(s.gone);
  });
});

describe('sudoku', () => {
  for (const level of ['easy', 'medium', 'hard', 'expert'] as const)
    it(`${level}: one solution, right difficulty, solvable with hints`, () => {
      const got: number[] = [];
      for (let g = 0; g < 4; g++) {
        const { given, solution } = makePuzzle(level, seeded(g + 11));
        expect(countSolutions(given)).toBe(1);
        given.forEach((v, i) => v && expect(v).toBe(solution[i]));
        got.push(grade(given));
      }
      if (level === 'easy') expect(Math.max(...got)).toBe(1);
      if (level === 'medium') expect(Math.max(...got)).toBeLessThanOrEqual(2);
      if (level === 'hard') expect(got).toEqual([3, 3, 3, 3]);
      if (level === 'expert') expect(got).toEqual([4, 4, 4, 4]);
      const rng = seeded(5);
      let s: UState = sudoku.setup(me, { level }, rng);
      for (let i = 0; i < 200 && !sudoku.result(s); i++) s = must(sudoku.apply(s, 'p', { t: 'hint' }, rng));
      expect(sudoku.result(s)).toEqual({ winners: ['p'] });
    });
  it('never shows the solution, keeps clues, handles notes and undo', () => {
    const rng = seeded(2);
    let s = sudoku.setup(me, { level: 'easy', check: 'off' }, rng);
    expect(JSON.stringify(sudoku.view(s, 'p'))).not.toContain(JSON.stringify(s.solution).slice(1, -1));
    const clue = s.given.findIndex(Boolean);
    const open = s.given.findIndex((v) => !v);
    expect(sudoku.apply(s, 'p', { t: 'set', cell: clue, value: 1 }, rng).ok).toBe(false);
    s = must(sudoku.apply(s, 'p', { t: 'note', cell: open, value: 4 }, rng));
    expect(s.notes[open]).toBe(16);
    s = must(sudoku.apply(s, 'p', { t: 'undo' }, rng));
    expect(s.notes[open]).toBe(0);
  });
});

describe('blocks', () => {
  for (const size of [8, 9])
    it(`${size}×${size}: plays to the end`, () => {
      const rng = seeded(size);
      let s: BState = blocks.setup(me, { size }, rng);
      let guard = 0;
      while (!blocks.result(s) && guard++ < 400) {
        s = must(blocks.apply(s, 'p', { t: 'hint' }, rng));
        const before = s.score;
        s = must(blocks.apply(s, 'p', { t: 'place', ...s.hint! }, rng));
        expect(s.score).toBeGreaterThan(before);
      }
      expect(s.cleared).toBeGreaterThan(5);
      console.log('blocks', size, 'moves', s.moves, 'score', s.score);
    });
  it('clears a full row and refuses overlaps', () => {
    const rng = seeded(4);
    const s = blocks.setup(me, { size: 8 }, rng);
    const one = SHAPES.findIndex((x) => x.cells.length === 1);
    const grid = s.grid.slice();
    for (let i = 0; i < 7; i++) grid[i] = 1;
    const t: BState = { ...s, grid, hand: [{ id: 1, shape: one, wood: 2 }, { id: 2, shape: one, wood: 1 }, null] };
    expect(canPlace(grid, 8, one, 3)).toBe(false);
    const n = must(blocks.apply(t, 'p', { t: 'place', slot: 0, cell: 7 }, rng));
    expect(n.grid.every((v) => !v)).toBe(true);
    expect(n.score).toBe(19);
    expect(must(blocks.apply(n, 'p', { t: 'undo' }, rng)).grid).toEqual(grid);
  });
});
