/**
 * The rules of the console's joystick, without a screen: where the thumb is comes in, steps go out.
 *
 * Martin, 2026-12-29: "The joystick is too sensible make it normal". A thumb is not a mouse: it lands anywhere, trembles, draws an arc and
 * swings back past the middle. So: a real push for the first step, room to rest around the middle, a clear turn before another direction
 * counts, and a pause before it goes on by itself. All sizes are parts of the disc, or a small phone would be more nervous than a tablet.
 */
export type Dir = 'up' | 'down' | 'left' | 'right';

/** how far the cap can travel */
export const TRAVEL = 0.21;
/** a push: about 4.5 mm on a phone */
const PUSH = 0.17;
/** back this close to the middle: let go */
const REST = 0.09;
/** a turn while pushed: this much more to the new side than to the old one, for `TURN_MS` */
const TURN = 1.4, TURN_MS = 80;
/** held: the first pause, then the steps, and faster after a few of them (a long list) */
export const HOLD_MS = 480, AGAIN_MS = 230, FAST_MS = 150;
const SLOW_STEPS = 5;
/** a finger resting on the rim is a held direction only after this; a shorter one is a tap */
const TAP_MS = 220;
/** the middle pressed like the button of a TV remote = OK (Martin, 2026-12-29): short, on the middle itself, and never once the thumb has moved or a direction was given */
const MID = 0.2, STILL = 0.05, PRESS_MS = 600;

export interface Lean { x: number; y: number; d: Dir | null }

export function createStick(step: (d: Dir) => void, show: (l: Lean | null) => void, ok: () => void = () => {}) {
  let from: { x: number; y: number } | null = null;
  let size = 1, d: Dir | null = null, x = 0, y = 0;
  /** the finger came down on the rim and has not slid away: a tap that way */
  let rim: Dir | null = null;
  let turn: Dir | null = null;
  /** when the middle was pressed; 0 = this touch is no press */
  let mid = 0;
  let held: ReturnType<typeof setTimeout>, turning: ReturnType<typeof setTimeout>, tap: ReturnType<typeof setTimeout>;

  const draw = () => {
    if (rim && d) {
      const a = size * TRAVEL;
      return show({ x: rim === 'left' ? -a : rim === 'right' ? a : 0, y: rim === 'up' ? -a : rim === 'down' ? a : 0, d: rim });
    }
    const k = Math.min(1, (size * TRAVEL) / (Math.hypot(x, y) || 1));
    show({ x: x * k, y: y * k, d: d ?? rim });
  };
  const hold = (to: Dir | null) => {
    if (to === d) return;
    d = to;
    clearTimeout(held);
    if (!to) return;
    step(to);
    let n = 0;
    held = setTimeout(function more() {
      step(to);
      held = setTimeout(more, ++n > SLOW_STEPS ? FAST_MS : AGAIN_MS);
    }, HOLD_MS);
  };
  const noTurn = () => (clearTimeout(turning), (turn = null));
  const side = (): Dir => (Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down');

  return {
    /** `cx`, `cy`: the middle of the disc; `s`: how wide it is */
    down(px: number, py: number, cx: number, cy: number, s: number) {
      from = { x: px, y: py };
      size = s;
      x = px - cx;
      y = py - cy;
      const far = Math.hypot(x, y) / s;
      rim = far > 0.28 && far < 0.56 ? side() : null;
      mid = far < MID ? Date.now() : 0;
      x = y = 0;
      if (rim) {
        const to = rim;
        tap = setTimeout(() => (hold(to), draw()), TAP_MS);
      }
      draw();
    },
    move(px: number, py: number) {
      if (!from) return;
      x = px - from.x;
      y = py - from.y;
      const far = Math.hypot(x, y) / size;
      if (far > STILL) mid = 0;
      if (rim) {
        if (far < PUSH) return draw();
        // the thumb slides: a joystick like anywhere else
        rim = null;
        clearTimeout(tap);
      }
      const ax = Math.abs(x), ay = Math.abs(y);
      if (far < (d ? REST : PUSH)) {
        noTurn();
        hold(null);
      } else if (!d) {
        // between two directions: wait until it is clear, or until the thumb is far out
        if (Math.max(ax, ay) > Math.min(ax, ay) * 1.2 || far > PUSH * 1.6) hold(side());
      } else {
        const flat = d === 'left' || d === 'right';
        const to = side(), other = to === 'left' || to === 'right' ? ax > ay * TURN : ay > ax * TURN;
        const across = flat !== (to === 'left' || to === 'right');
        if (to === d || (across && !other)) noTurn();
        else if (turn !== to) {
          noTurn();
          turn = to;
          turning = setTimeout(() => {
            turn = null;
            hold(to);
            draw();
          }, TURN_MS);
        }
      }
      draw();
    },
    /** `tapped`: false when the system took the finger away */
    up(tapped = true) {
      if (!from) return;
      from = null;
      clearTimeout(tap);
      noTurn();
      const press = mid && tapped && !d && Date.now() - mid < PRESS_MS;
      mid = 0;
      if (rim && !d && tapped) step(rim);
      rim = null;
      hold(null);
      x = y = 0;
      show(null);
      if (press) ok();
    },
  };
}
