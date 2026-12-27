import { expect, it } from 'vitest';
import { DANCES, pickDance } from './dance';

it('picks one of the five dances, the same on every device, all of them equally often', () => {
  const n = new Map<string, number>();
  for (let i = 0; i < 2000; i++) {
    const d = pickDance(`ABCD.${i}`);
    expect(pickDance(`ABCD.${i}`)).toBe(d);
    n.set(d, (n.get(d) ?? 0) + 1);
  }
  expect([...n.keys()].sort()).toEqual([...DANCES].sort());
  for (const k of n.values()) expect(k).toBeGreaterThan(300);
});
