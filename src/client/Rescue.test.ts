import { expect, test } from 'vitest';
import { mayReload } from './Rescue';

test('a page that stops loads itself again, but not in circles', () => {
  expect(mayReload([], 100000)).toBe(true);
  expect(mayReload([90000], 100000)).toBe(true);
  expect(mayReload([90000, 95000], 100000)).toBe(false);
  expect(mayReload([1000, 2000], 100000)).toBe(true);
});
