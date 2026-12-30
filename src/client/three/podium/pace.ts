/** How finely the show is drawn, and when that has to change. */

/** Best first: dots per CSS pixel, shadows every so many frames, and the varnish on every material. */
export interface Look {
  dots: number;
  shade: number;
  varnish: boolean;
}
export function looks(most: number): Look[] {
  const next = Math.min(most, 1.5);
  return [
    { dots: most, shade: 1, varnish: true },
    ...(next < most ? [{ dots: next, shade: 2, varnish: true }] : []),
    { dots: next, shade: 2, varnish: false },
    ...[1.25, 1, 0.75].filter((r) => r < next).map((dots) => ({ dots, shade: dots < 1 ? 3 : 2, varnish: false })),
  ];
}

/** milliseconds a picture may take in the rehearsal: a chip that wakes up is slow at first */
export const FAST = 22;
/** and between two pictures of the show */
const SMOOTH = 28, SPAN = 15;

/** The whole show long: when pictures come too slowly, they get a little softer rather than jerky. */
export class Pace {
  private sum = 0;
  private n = 0;
  /** the look we came from, while we try lighter ones */
  private from = -1;
  private was = 0;
  private vain = 0;
  private off = false;
  constructor(private readonly last: number) {}

  /** After each picture: the time since the one before, and the look in use. Gives the look to use from now on. */
  next(ms: number, look: number): number {
    if (this.off || ms > 250) return look;
    this.sum += ms;
    if (++this.n < SPAN) return look;
    const mean = this.sum / this.n;
    this.sum = this.n = 0;
    if (this.from >= 0) this.vain = mean > this.was * 0.93 ? this.vain + 1 : 0;
    // lighter pictures change nothing and it is about 30 a second: a phone that saves its battery, so give the good picture back
    if (this.vain > 0 && mean < 37 && (this.vain >= 3 || look >= this.last)) {
      this.off = true;
      return this.from;
    }
    if (mean <= SMOOTH || look >= this.last) {
      this.from = -1;
      return look;
    }
    if (this.from < 0) (this.from = look), (this.vain = 0);
    this.was = mean;
    return look + 1;
  }
}
