import { describe, expect, it } from 'vitest';
import { keepOrder, moveTo } from './order';

const show = (rack: string[], order: number[]) => order.map((i) => rack[i]).join('');

describe('the order of my letters', () => {
  it('moves one letter to any place', () => {
    expect(moveTo([0, 1, 2, 3], 0, 3)).toEqual([1, 2, 3, 0]);
    expect(moveTo([0, 1, 2, 3], 3, 0)).toEqual([3, 0, 1, 2]);
    expect(moveTo([2, 0, 1], 0, 1)).toEqual([2, 0, 1]);
  });
  it('stays when nothing was drawn, even with letters on the board', () => {
    expect(keepOrder(['A', 'B', 'C'], [2, 0, 1], new Set([0]), ['A', 'B', 'C'])).toEqual([2, 0, 1]);
  });
  it('keeps what is left in place and puts new letters last', () => {
    const before = ['O', 'K', 'R', 'S', 'G', 'A', 'I'];
    const order = [4, 2, 5, 3, 0, 1, 6]; // GRASOKI
    const now = ['O', 'K', 'I', 'E', 'E', 'T', 'R'];
    expect(show(now, keepOrder(before, order, new Set([4, 2, 5, 3]), now))).toBe('OKIEETR');
  });
  it('copes with twins, and with a rack that gets shorter', () => {
    const now = ['E', 'T'];
    const o = keepOrder(['E', 'E', 'T'], [2, 1, 0], new Set([1]), now);
    expect(show(now, o)).toBe('TE');
    expect(keepOrder([], [], new Set(), ['A', 'B'])).toEqual([0, 1]);
    expect(keepOrder(['A'], [0], new Set([0]), [])).toEqual([]);
  });
});
