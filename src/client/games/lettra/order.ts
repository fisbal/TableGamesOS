/**
 * The order a player gave to their letters, kept when the rack changes: the letters still there stay in
 * place, new ones go last. `order` = rack indexes as shown, `used` = the ones just played.
 */
export function keepOrder(before: string[], order: number[], used: Set<number>, now: string[]): number[] {
  if (before.join() === now.join() && order.length === now.length) return order;
  const left = new Set(now.map((_, i) => i));
  const kept: number[] = [];
  for (const o of order) {
    if (used.has(o)) continue;
    const i = [...left].find((k) => now[k] === before[o]);
    if (i === undefined) continue;
    left.delete(i);
    kept.push(i);
  }
  return [...kept, ...left];
}

/** Moves the letter `from` (a rack index) to the place `to` in the order shown. */
export function moveTo(order: number[], from: number, to: number): number[] {
  const o = order.filter((i) => i !== from);
  o.splice(to, 0, from);
  return o;
}
