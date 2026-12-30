import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGAIN_MS, createStick, HOLD_MS, type Dir, type Lean } from './stick';

/** The disc on Martin's phone is about 165 px wide; its middle is 0, 0. */
const S = 165;
let steps: Dir[], lean: Lean | null, s: ReturnType<typeof createStick>;
beforeEach(() => {
  vi.useFakeTimers();
  steps = [];
  lean = null;
  s = createStick((d) => steps.push(d), (l) => (lean = l));
});
afterEach(() => vi.useRealTimers());
const wait = (ms: number) => vi.advanceTimersByTime(ms);
const down = (x = 0, y = 0) => s.down(x, y, 0, 0, S);
/** slides along these points, 8 ms between two of them, as a phone reports it */
function slide(...to: [number, number][]) {
  let [x, y] = at;
  for (const [a, b] of to) {
    const n = Math.max(1, Math.ceil(Math.hypot(a - x, b - y) / 5));
    for (let i = 1; i <= n; i++) (s.move(x + ((a - x) * i) / n, y + ((b - y) * i) / n), wait(8));
    [x, y] = [a, b];
  }
  at = [x, y];
}
let at: [number, number] = [0, 0];
beforeEach(() => void (at = [0, 0]));

describe('the joystick', () => {
  it('one push = one step, and the thumb may swing back past the middle', () => {
    down();
    slide([45, 6], [-18, -4], [0, 0]);
    s.up();
    expect(steps).toEqual(['right']);
    expect(lean).toBe(null);
  });
  it('a resting, trembling thumb does nothing', () => {
    down();
    slide([14, 9], [-12, 10], [-16, -14], [10, -18], [0, 20]);
    wait(2000);
    s.up();
    expect(steps).toEqual([]);
  });
  it('trembling at the edge of a push does not repeat it', () => {
    down();
    slide([30, 0], [22, 5], [31, 2], [20, -4], [30, 3], [21, 0]);
    s.up();
    expect(steps).toEqual(['right']);
  });
  it('an arc of the thumb keeps its direction', () => {
    down();
    slide([40, 5], [46, 24], [44, 40], [40, 46], [20, 10], [4, 2]);
    s.up();
    expect(steps).toEqual(['right']);
  });
  it('turns when the thumb really turns, and the other way after the middle', () => {
    down();
    slide([45, 0], [4, 45]);
    wait(120);
    expect(steps).toEqual(['right', 'down']);
    slide([0, 0], [0, -40]);
    s.up();
    expect(steps).toEqual(['right', 'down', 'up']);
  });
  it('held: a pause, then calm steps, then faster', () => {
    down();
    slide([0, 45]);
    wait(HOLD_MS - 60);
    expect(steps.length).toBe(1);
    wait(60 + AGAIN_MS * 2);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps.length).toBeLessThanOrEqual(4);
    wait(3000);
    expect(steps.length).toBeGreaterThan(15);
    const n = steps.length;
    s.up();
    wait(2000);
    expect(steps.length).toBe(n);
  });
  it('a tap on the rim is one step; a slide that starts there goes where it slides', () => {
    down(60, 4);
    wait(90);
    s.move(63, 6);
    s.up();
    expect(steps).toEqual(['right']);
    down(60, 4);
    at = [60, 4];
    slide([20, 4]);
    s.up();
    expect(steps).toEqual(['right', 'left']);
    down(0, -60);
    wait(230);
    expect(steps).toEqual(['right', 'left', 'up']);
    s.move(4, -57);
    wait(HOLD_MS + 10);
    expect(steps.length).toBe(4);
    s.up();
    expect(steps.length).toBe(4);
  });
  it('the cap stays under the thumb and never jumps to the rim', () => {
    down(60, 0);
    expect(lean).toEqual({ x: 0, y: 0, d: 'right' });
    let last = 0;
    for (let x = 60; x > 0; x -= 5) {
      s.move(x, 0);
      expect(Math.abs(lean!.x - last)).toBeLessThanOrEqual(5);
      last = lean!.x;
    }
    s.up();
  });
  it('a press on the middle is OK, a push, a long rest or the rim never is', () => {
    let oks = 0;
    s = createStick((d) => steps.push(d), () => {}, () => oks++);
    const press = (x: number, y: number, ms: number, ...to: [number, number][]) => ((at = [x, y]), down(x, y), slide(...to), wait(ms), s.up());
    press(3, -8, 90);
    press(-10, 12, 200, [-8, 15]);
    expect([oks, steps.length]).toEqual([2, 0]);
    press(0, 0, 20, [45, 0]); // a push
    press(0, 0, 20, [45, 0], [0, 0]); // and back
    press(0, 0, 20, [20, 0], [0, 0]); // half a push
    press(0, 0, 900); // the thumb rests
    press(60, 0, 50); // the rim: a step
    press(120, 60, 50); // beside the disc
    expect([oks, steps.length]).toEqual([2, 3]);
    down();
    s.up(false);
    expect(oks).toBe(2);
  });
  it('a finger that the system takes away is not a tap', () => {
    down(60, 0);
    s.up(false);
    wait(1000);
    expect(steps).toEqual([]);
  });
});
