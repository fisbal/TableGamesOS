/**
 * How robots draw and how they recognise a drawing.
 * - They draw real drawings, made by people for Google's "Quick, Draw!" (CC BY 4.0), a few for each word they know.
 * - They really look at yours: a small neural network trained on the same collection reads the lines on the sheet,
 *   in a small picture of 28 x 28 dots. They never look at the answer.
 * Both files are made by scripts/gribouille/ and are only downloaded by the device that runs the table.
 */
import { siteUrl } from '../../shared/site';
import type { Op, Item } from './ink';
import { SHEET, SIZES, PAPER } from './ink';

/** Words the network knows, in its own order, and drawings: strokes of x, y, x, y… from 0 to 255 */
export interface Sketches {
  cats: string[];
  draw: Record<string, number[][][]>;
}
interface Brain {
  cats: string[];
  a: Layer;
  b: Layer;
  c: Layer;
  d: Layer;
}
interface Layer {
  w: Float32Array;
  bias: Float32Array;
}

let sketches: Sketches | null = null;
let brain: Brain | null = null;
let loading: Promise<void> | null = null;

const [A, B, C] = [32, 64, 112];

/** Weights are stored as one byte each, with one scale for each output. */
function readBrain(buf: ArrayBuffer, cats: string[]): Brain {
  let at = 0;
  const layer = (inputs: number, out: number): Layer => {
    const scale = new Float32Array(buf.slice(at, (at += out * 4)));
    const bias = new Float32Array(buf.slice(at, (at += out * 4)));
    const raw = new Int8Array(buf, at, inputs * out);
    at += inputs * out;
    const w = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) w[i] = raw[i]! * scale[i % out]!;
    return { w, bias };
  };
  return { cats, a: layer(25, A), b: layer(9 * A, B), c: layer(9 * B, C), d: layer(9 * C, cats.length) };
}

/** How the two files are read: the app fetches public/ink, tests read them from disk. */
let loader = async (): Promise<[Sketches, ArrayBuffer]> => {
  const get = async (f: string) => {
    const r = await fetch(siteUrl('ink/' + f));
    if (!r.ok) throw new Error('robots ' + r.status);
    return r;
  };
  return [await (await get('sketches.json')).json(), await (await get('brain.bin')).arrayBuffer()];
};
export const setRobotLoader = (fn: typeof loader) => void (loader = fn);
export const robotsReady = () => !!brain;
export function loadRobots(): Promise<void> {
  if (brain) return Promise.resolve();
  return (loading ??= loader()
    .then(([s, b]) => {
      sketches = s;
      brain = readBrain(b, s.cats);
    })
    .catch((e) => {
      loading = null;
      throw e;
    }));
}

export const sketchCount = (cat: string | undefined) => (cat ? (sketches?.draw[cat]?.length ?? 0) : 0);

/* ------------------------------------------------------------- seeing */

const N = 28;
/** The lines on the sheet as a small picture, always the same size and in the middle. Same drawing rule as scripts/gribouille/ras.c. */
export function look(items: Item[]): Float32Array | null {
  let from = 0;
  items.forEach((it, i) => it.k === 'c' && (from = i + 1));
  const lines = items.slice(from).filter((it) => it.k === 's');
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lines)
    if (l.c !== PAPER)
      for (let i = 0; i < l.p.length; i += 2) {
        x0 = Math.min(x0, l.p[i]!), (x1 = Math.max(x1, l.p[i]!));
        y0 = Math.min(y0, l.p[i + 1]!), (y1 = Math.max(y1, l.p[i + 1]!));
      }
  const m = Math.max(x1 - x0, y1 - y0);
  if (!(m > 12)) return null;
  const k = 23 / m, ox = 13.5 - ((x0 + x1) / 2) * k, oy = 13.5 - ((y0 + y1) / 2) * k;
  const g = new Float32Array(N * N);
  for (const l of lines) {
    const rub = l.c === PAPER;
    const r = rub ? Math.max(0.6, (SIZES[l.w]! / 2) * k) : 1.3;
    for (let i = 0; i < l.p.length; i += 2) {
      const j = i ? i - 2 : 0;
      const ax = l.p[j]! * k + ox, ay = l.p[j + 1]! * k + oy, bx = l.p[i]! * k + ox, by = l.p[i + 1]! * k + oy;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const xa = Math.max(0, Math.floor(Math.min(ax, bx) - r)), xb = Math.min(N - 1, Math.ceil(Math.max(ax, bx) + r));
      const ya = Math.max(0, Math.floor(Math.min(ay, by) - r)), yb = Math.min(N - 1, Math.ceil(Math.max(ay, by) + r));
      for (let y = ya; y <= yb; y++)
        for (let x = xa; x <= xb; x++) {
          const t = len > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
          const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
          const at = y * N + x;
          if (rub) d < r && (g[at] = 0);
          else g[at] = Math.max(g[at]!, Math.min(1, r - d));
        }
    }
  }
  return g;
}

/** One layer: every k x k window of the picture gives `out` numbers. */
function conv(x: Float32Array, n: number, inp: number, { w, bias }: Layer, out: number, k: number, step: number): Float32Array {
  const m = Math.ceil(n / step), pad = k >> 1;
  const y = new Float32Array(m * m * out);
  for (let r = 0; r < m; r++)
    for (let c = 0; c < m; c++) {
      const o = (r * m + c) * out;
      for (let q = 0; q < out; q++) y[o + q] = bias[q]!;
      for (let i = 0; i < k; i++) {
        const yy = r * step + i - pad;
        if (yy < 0 || yy >= n) continue;
        for (let j = 0; j < k; j++) {
          const xx = c * step + j - pad;
          if (xx < 0 || xx >= n) continue;
          for (let p = 0; p < inp; p++) {
            const v = x[(yy * n + xx) * inp + p]!;
            if (!v) continue;
            const at = ((i * k + j) * inp + p) * out;
            for (let q = 0; q < out; q++) y[o + q]! += v * w[at + q]!;
          }
        }
      }
      for (let q = 0; q < out; q++) if (y[o + q]! < 0) y[o + q] = 0;
    }
  return y;
}
function halve(x: Float32Array, n: number, ch: number): Float32Array {
  const m = n >> 1;
  const y = new Float32Array(m * m * ch);
  for (let r = 0; r < m; r++)
    for (let c = 0; c < m; c++)
      for (let q = 0; q < ch; q++) {
        const at = (i: number, j: number) => x[((2 * r + i) * n + 2 * c + j) * ch + q]!;
        y[(r * m + c) * ch + q] = Math.max(at(0, 0), at(0, 1), at(1, 0), at(1, 1));
      }
  return y;
}

/** How much the drawing looks like each word the robots know (the higher, the more). null = nothing to see yet. */
export function recognise(items: Item[]): Map<string, number> | null {
  const g = brain && look(items);
  if (!g) return null;
  let x = conv(g, 28, 1, brain!.a, A, 5, 2);
  x = halve(conv(x, 14, A, brain!.b, B, 3, 1), 14, B);
  x = halve(conv(x, 7, B, brain!.c, C, 3, 1), 7, C);
  const { w, bias } = brain!.d;
  const y = bias.slice();
  for (let i = 0; i < x.length; i++) if (x[i]) for (let q = 0; q < y.length; q++) y[q]! += x[i]! * w[i * y.length + q]!;
  return new Map(brain!.cats.map((c, i) => [c, y[i]!]));
}

/* ------------------------------------------------------------- drawing */

const INK: Record<number, string> = {
  2: 'axe,barn,basket,bear,bench,bread,bridge,broom,camel,canoe,cello,cookie,door,dresser,fence,guitar,hammer,hedgehog,horse,kangaroo,ladder,lion,monkey,mountain,moustache,beard,owl,paintbrush,peanut,piano,picture frame,potato,rake,saw,squirrel,stairs,table,teddy-bear,tree,violin,windmill',
  4: 'apple,ambulance,bandage,crab,fire hydrant,fireplace,firetruck,lipstick,lobster,mailbox,mouth,pizza,scorpion,stop sign,strawberry,t-shirt,watermelon,campfire',
  5: 'carrot,basketball,tiger,cat,lantern,traffic light,dog',
  6: 'banana,bee,lightning,crown,light bulb,school bus,star,sun,pencil,trumpet,saxophone,giraffe,duck,hourglass,trombone,harp',
  7: 'frog,grass,pear,snake,leaf,peas,asparagus',
  8: 'broccoli,bush,cactus,crocodile,dragon,palm tree,garden,pineapple,sea turtle,tractor,wine bottle,house plant,The Eiffel Tower',
  9: 'bathtub,cloud,dolphin,fish,rain,shark,snowflake,whale,sink,toilet,helicopter,airplane,popsicle,umbrella',
  10: 'blueberry,car,ocean,river,pool,pond,sailboat,sock,submarine,suitcase,sweater,mermaid,jacket,pants,police car',
  11: 'butterfly,grapes,octopus,purse,rainbow,flying saucer,hat',
  12: 'flamingo,flower,brain,donut,pig,lollipop,ice cream,ear,cake,birthday cake,shoe',
  1: 'elephant,fork,key,knife,mouse,nail,rhinoceros,screwdriver,spoon,sword,skyscraper,scissors,washing machine,bucket,robot',
};
const inkOf = new Map(Object.entries(INK).flatMap(([c, l]) => l.split(',').map((w) => [w, Number(c)] as const)));

/** A sketch as orders with the time each is given, in ms. Longer lines take longer. */
export function sketch(cat: string, n: number): { t: number; op: Op }[] {
  const d = sketches!.draw[cat]![n]!;
  const all = d.flat();
  const size = Math.max(...all);
  const k = 500 / Math.max(size, 1);
  const w = Math.max(...all.filter((_, i) => i % 2 === 0)) * k, h = Math.max(...all.filter((_, i) => i % 2 === 1)) * k;
  const X = (x: number) => Math.round((SHEET.w - w) / 2 + x * k), Y = (y: number) => Math.round((SHEET.h - h) / 2 + y * k);
  const long = (s: number[]) => s.reduce((sum, _, i) => (i >= 2 && i % 2 === 0 ? sum + Math.hypot(s[i]! - s[i - 2]!, s[i + 1]! - s[i - 1]!) * k : sum), 0);
  const speed = Math.max(0.3, d.reduce((sum, s) => sum + long(s), 0) / 15_000); // points per ms
  const out: { t: number; op: Op }[] = [];
  let t = 700;
  for (const s of d) {
    out.push({ t, op: ['s', inkOf.get(cat) ?? 0, 1, X(s[0]!), Y(s[1]!)] });
    for (let i = 2; i < s.length; i += 2) {
      const len = Math.hypot(s[i]! - s[i - 2]!, s[i + 1]! - s[i - 1]!) * k;
      const steps = Math.max(1, Math.round(len / 14));
      for (let j = 1; j <= steps; j++) {
        const f = j / steps;
        t += len / steps / speed;
        out.push({ t, op: ['p', X(s[i - 2]! + (s[i]! - s[i - 2]!) * f), Y(s[i - 1]! + (s[i + 1]! - s[i - 1]!) * f)] });
      }
    }
    t += 380;
  }
  return out;
}

/** Puts points of the same line together, for fewer orders. */
export function pack(ops: Op[]): Op[] {
  const out: Op[] = [];
  for (const op of ops) {
    const last = out[out.length - 1];
    if (op[0] === 'p' && last && (last[0] === 's' || last[0] === 'p') && last.length < 120) (last as number[]).push(...(op.slice(1) as number[]));
    else out.push([...op] as Op);
  }
  return out;
}
