/** Paints the orders of a drawing on a canvas. The sheet has the same number of dots on every device, so an area fills the same way everywhere. */
import { COLOURS, PAPER, SHEET, SIZES, type Op } from '../../../games/gribouille/ink';

const K = 2;
const W = SHEET.w * K, H = SHEET.h * K;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** The smallest step: one order, or one more point of a line. */
type Step = Op;
interface Shot {
  steps: number;
  canvas: HTMLCanvasElement;
}

export class Painter {
  private g: CanvasRenderingContext2D;
  /** what is on the sheet, one list of steps for each line, filling or clearing */
  private items: Step[][] = [];
  private waiting: Step[] = [];
  private raf = 0;
  /** pictures of the sheet after every few items, so that taking one back is quick */
  private shots: Shot[] = [];
  private pen: { x: number; y: number; mx: number; my: number } | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    canvas.width = W;
    canvas.height = H;
    this.g = canvas.getContext('2d', { willReadFrequently: true })!;
    this.wipe();
  }

  /** Adds orders: at once for the artist, as a moving line for those who watch. */
  add(ops: Op[], smooth = false) {
    for (const op of ops) {
      if (op[0] === 's' || op[0] === 'p') {
        const at = op[0] === 's' ? 3 : 1;
        for (let i = at; i + 1 < op.length; i += 2) {
          const x = op[i] as number, y = op[i + 1] as number;
          this.waiting.push(op[0] === 's' && i === at ? ['s', op[1], op[2], x, y] : ['p', x, y]);
        }
      } else this.waiting.push(op);
    }
    if (!smooth || document.hidden) return this.flush();
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }
  flush() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const s of this.waiting) this.step(s);
    this.waiting = [];
  }
  reset(ops: Op[] = []) {
    this.waiting = [];
    this.items = [];
    this.shots = [];
    this.wipe();
    this.add(ops);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private frame = () => {
    const n = Math.max(1, Math.ceil(this.waiting.length / 9));
    for (const s of this.waiting.splice(0, n)) this.step(s);
    this.raf = this.waiting.length ? requestAnimationFrame(this.frame) : 0;
  };

  private step(s: Step) {
    if (s[0] === 'u') return this.undo();
    if (s[0] === 'p') {
      const last = this.items[this.items.length - 1];
      if (last?.[0]?.[0] !== 's') return;
      last.push(s);
    } else {
      if (this.items.length && this.items.length % 8 === 0 && this.shots[this.shots.length - 1]?.steps !== this.items.length) this.shoot();
      this.items.push([s]);
    }
    this.paint(s);
  }

  private shoot() {
    const canvas = this.shots.length >= 3 ? this.shots.shift()!.canvas : document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.shots.push({ steps: this.items.length, canvas });
  }
  private undo() {
    this.items.pop();
    while (this.shots.length && this.shots[this.shots.length - 1]!.steps > this.items.length) this.shots.pop();
    const shot = this.shots[this.shots.length - 1];
    if (shot) this.g.drawImage(shot.canvas, 0, 0);
    else this.wipe();
    for (const item of this.items.slice(shot?.steps ?? 0)) for (const s of item) this.paint(s);
  }
  private wipe() {
    this.g.fillStyle = COLOURS[PAPER];
    this.g.fillRect(0, 0, W, H);
  }

  private paint(s: Step) {
    const g = this.g;
    if (s[0] === 'c') return this.wipe();
    if (s[0] === 'f') return this.fill(s[2] * K, s[3] * K, rgb(COLOURS[s[1]]!));
    if (s[0] === 's') {
      const x = s[3]! * K, y = s[4]! * K;
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = SIZES[s[2]]! * K;
      g.strokeStyle = g.fillStyle = COLOURS[s[1]]!;
      g.beginPath();
      g.arc(x, y, g.lineWidth / 2, 0, Math.PI * 2);
      g.fill();
      this.pen = { x, y, mx: x, my: y };
    } else if (s[0] === 'p' && this.pen) {
      const p = this.pen;
      const x = s[1]! * K, y = s[2]! * K;
      const mx = (p.x + x) / 2, my = (p.y + y) / 2;
      g.beginPath();
      g.moveTo(p.mx, p.my);
      g.quadraticCurveTo(p.x, p.y, mx, my);
      g.lineTo(x, y);
      g.stroke();
      this.pen = { x, y, mx, my };
    }
  }

  /** Fills the area around a point, up to the lines, and a little under their soft edge. */
  private fill(x: number, y: number, [r, gr, b]: [number, number, number]) {
    const img = this.g.getImageData(0, 0, W, H);
    const d = img.data;
    const at = (y * W + x) * 4;
    const [r0, g0, b0] = [d[at]!, d[at + 1]!, d[at + 2]!];
    if (Math.abs(r0 - r) + Math.abs(g0 - gr) + Math.abs(b0 - b) < 4) return;
    const same = (i: number) => Math.abs(d[i * 4]! - r0) < 60 && Math.abs(d[i * 4 + 1]! - g0) < 60 && Math.abs(d[i * 4 + 2]! - b0) < 60;
    const mask = new Uint8Array(W * H);
    const stack = [y * W + x];
    while (stack.length) {
      const p = stack.pop()!;
      if (mask[p]) continue;
      const row = p - (p % W);
      let a = p, z = p;
      while (a > row && !mask[a - 1] && same(a - 1)) a--;
      while (z < row + W - 1 && !mask[z + 1] && same(z + 1)) z++;
      mask.fill(1, a, z + 1);
      for (const next of [-W, W]) {
        let run = false;
        for (let i = a + next; i <= z + next; i++) {
          if (i < 0 || i >= mask.length) break;
          const open = !mask[i] && same(i);
          if (open && !run) stack.push(i);
          run = open;
        }
      }
    }
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== 1) {
        const c = i % W;
        const by = (c > 0 && mask[i - 1] === 1) || (c < W - 1 && mask[i + 1] === 1) || mask[i - W] === 1 || mask[i + W] === 1 || (c > 1 && mask[i - 2] === 1) || (c < W - 2 && mask[i + 2] === 1) || mask[i - 2 * W] === 1 || mask[i + 2 * W] === 1;
        if (!by) continue;
      }
      d[i * 4] = r;
      d[i * 4 + 1] = gr;
      d[i * 4 + 2] = b;
    }
    this.g.putImageData(img, 0, 0);
  }
}
