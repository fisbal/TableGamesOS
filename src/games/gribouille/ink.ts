/**
 * The drawing as a list of small orders, the same on every device: the artist sends them as they draw,
 * the host keeps them, and each screen paints them on a sheet of the same size (so that filling an area gives the same result everywhere).
 */
export const SHEET = { w: 800, h: 600 };
/** Pencil colours. The last one is the paper itself: the eraser. */
export const COLOURS = ['#26221e', '#8b8580', '#7b4a26', '#f3bd94', '#e23b34', '#f28a21', '#f9cf2b', '#8ccb3c', '#1f8f4d', '#57bdf0', '#2456c7', '#7a46c2', '#f277ad', '#fffdf6'] as const;
export const PAPER = COLOURS.length - 1;
export const SIZES = [5, 11, 24, 52] as const;

export type Op =
  /** a new line: colour, size, then points x, y, x, y… */
  | ['s', number, number, ...number[]]
  /** the same line goes on */
  | ['p', ...number[]]
  /** fill an area: colour, x, y */
  | ['f', number, number, number]
  /** take back the last line, filling or clearing */
  | ['u']
  /** clean sheet */
  | ['c'];

export type Item = { k: 's'; c: number; w: number; p: number[] } | { k: 'f'; c: number; x: number; y: number } | { k: 'c' };

/** Numbers in one order, orders in one message, and numbers in one drawing: a message stays under 16 KB and a table fits in memory. */
export const OP_MAX = 240;
export const OPS_MAX = 40;
export const INK_MAX = 24_000;

const int = (n: unknown, lo: number, hi: number) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
const points = (a: unknown[]) => a.length % 2 === 0 && a.length <= OP_MAX && a.every((n, i) => (i % 2 ? int(n, -40, SHEET.h + 40) : int(n, -40, SHEET.w + 40)));

export function goodOp(op: unknown): op is Op {
  if (!Array.isArray(op)) return false;
  const [k, ...a] = op;
  if (k === 's') return int(a[0], 0, PAPER) && int(a[1], 0, SIZES.length - 1) && a.length >= 4 && points(a.slice(2));
  if (k === 'p') return a.length >= 2 && points(a);
  if (k === 'f') return a.length === 3 && int(a[0], 0, PAPER) && int(a[1], 0, SHEET.w - 1) && int(a[2], 0, SHEET.h - 1);
  return (k === 'u' || k === 'c') && !a.length;
}
export const weight = (ops: Op[]) => ops.reduce((n, op) => n + op.length, 0);

/** Adds one order to the list of what is on the sheet. Changes `items`. */
export function addTo(items: Item[], op: Op) {
  const last = items[items.length - 1];
  if (op[0] === 's') items.push({ k: 's', c: op[1], w: op[2], p: op.slice(3) as number[] });
  else if (op[0] === 'p') last?.k === 's' && last.p.push(...(op.slice(1) as number[]));
  else if (op[0] === 'f') items.push({ k: 'f', c: op[1], x: op[2], y: op[3] });
  else if (op[0] === 'u') items.pop();
  else items.push({ k: 'c' });
}
export function itemsOf(ops: Op[]): Item[] {
  const items: Item[] = [];
  for (const op of ops) addTo(items, op);
  return items;
}

/** The orders from number `from` on, cut in parts that each fit in one message. */
export function parts(ops: Op[], from: number, max = 1500): { at: number; ops: Op[] }[] {
  const out: { at: number; ops: Op[] }[] = [];
  let size = Infinity;
  for (let i = Math.max(0, from); i < ops.length; i++) {
    if (size + ops[i]!.length > max) out.push({ at: i, ops: [] }), (size = 0);
    out[out.length - 1]!.ops.push(ops[i]!);
    size += ops[i]!.length;
  }
  return out;
}
