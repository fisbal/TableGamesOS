/** Catmull-Clark: one round of subdivision, which turns the head's coarse quads into round forms. */
export interface Finer {
  /** triangles of the finer mesh */
  index: Uint32Array;
  count: number;
  /** the same points, or the same movement, on the finer mesh (three numbers a point) */
  apply(coarse: Float32Array): Float32Array;
}

/** `index`: triangles made from quads, two by two (a b c, a c d), as scripts/build-heads.py writes them. */
export function finer(index: ArrayLike<number>, points: number): Finer {
  const quads = index.length / 6, edges = new Map<number, number>(), ends: number[] = [], sides: number[] = [];
  const faces = new Uint32Array(quads * 4), of = new Uint32Array(quads * 4);
  for (let q = 0; q < quads; q++) {
    faces.set([index[q * 6]!, index[q * 6 + 1]!, index[q * 6 + 2]!, index[q * 6 + 5]!], q * 4);
    for (let k = 0; k < 4; k++) {
      const a = faces[q * 4 + k]!, b = faces[q * 4 + ((k + 1) % 4)]!, key = Math.min(a, b) * 65536 + Math.max(a, b);
      let e = edges.get(key);
      if (e === undefined) { edges.set(key, (e = ends.length / 2)); ends.push(a, b); sides.push(-1, -1); }
      if (sides[e * 2]! < 0) sides[e * 2] = q; else sides[e * 2 + 1] = q;
      of[q * 4 + k] = e;
    }
  }
  const E = ends.length / 2, count = points + E + quads, out = new Uint32Array(quads * 24);
  for (let q = 0; q < quads; q++)
    for (let k = 0; k < 4; k++) {
      const v = faces[q * 4 + k]!, next = points + of[q * 4 + k]!, last = points + of[q * 4 + ((k + 3) % 4)]!, mid = points + E + q;
      out.set([v, next, mid, v, mid, last], (q * 4 + k) * 6);
    }
  const rim = new Uint8Array(points), valence = new Uint8Array(points);
  for (let e = 0; e < E; e++) { valence[ends[e * 2]!]!++; valence[ends[e * 2 + 1]!]!++; if (sides[e * 2 + 1]! < 0) rim[ends[e * 2]!] = rim[ends[e * 2 + 1]!] = 1; }
  return {
    index: out, count,
    apply(p) {
      const r = new Float32Array(count * 3), F = points + E;
      for (let j = 0; j < 3; j++) {
        for (let q = 0; q < quads; q++) r[(F + q) * 3 + j] = (p[faces[q * 4]! * 3 + j]! + p[faces[q * 4 + 1]! * 3 + j]! + p[faces[q * 4 + 2]! * 3 + j]! + p[faces[q * 4 + 3]! * 3 + j]!) / 4;
        const sum = new Float32Array(points), mids = new Float32Array(points), n = new Uint8Array(points);
        for (let e = 0; e < E; e++) {
          const a = ends[e * 2]!, b = ends[e * 2 + 1]!, mid = (p[a * 3 + j]! + p[b * 3 + j]!) / 2, s = sides[e * 2 + 1]!;
          r[(points + e) * 3 + j] = s < 0 ? mid : (mid * 2 + r[(F + sides[e * 2]!) * 3 + j]! + r[(F + s) * 3 + j]!) / 4;
          if (s < 0) { mids[a]! += mid; mids[b]! += mid; n[a]!++; n[b]!++; }
          else for (const v of [a, b]) if (!rim[v]) mids[v]! += mid;
        }
        for (let q = 0; q < quads * 4; q++) sum[faces[q]!]! += r[(F + (q >> 2)) * 3 + j]!;
        for (let v = 0; v < points; v++) {
          const k = valence[v]!, was = p[v * 3 + j]!;
          r[v * 3 + j] = !k ? was : rim[v] ? was / 2 + mids[v]! / Math.max(1, n[v]!) / 2 : (sum[v]! / k + (2 * mids[v]!) / k + (k - 3) * was) / k;
        }
      }
      return r;
    },
  };
}
