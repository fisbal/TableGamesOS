import { expect, test, vi } from 'vitest';
vi.mock('./light.css', () => ({}));
import { isLight } from './light';

test('4 GB and less is a light phone, more or unknown is not, and the switch wins', () => {
  expect([2, 4, 8, undefined].map((m) => isLight(m, null))).toEqual([true, true, false, false]);
  expect(isLight(8, '1')).toBe(true);
  expect(isLight(4, '0')).toBe(false);
});
