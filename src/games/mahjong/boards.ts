/** Board shapes. Positions are in half tiles: a tile covers 2 × 2, layers go up. */
export type Pos = [x: number, y: number, z: number];

/** Layers of centred rows, each given by its number of tiles (0 = empty row). */
function stack(layers: number[][]): Pos[] {
  const wide = Math.max(...layers.flat());
  const tall = Math.max(...layers.map((l) => l.length));
  const out: Pos[] = [];
  layers.forEach((rows, z) =>
    rows.forEach((n, r) => {
      for (let i = 0; i < n; i++) out.push([wide - n + i * 2, tall - rows.length + r * 2, z]);
    }),
  );
  return out;
}

const heart = (): Pos[] => {
  const base = stack([[0, 7, 7, 7, 5, 3, 1], [0, 5, 5, 3, 1], [3, 1]]);
  // the two bumps of the heart
  return [...([2, 4, 8, 10] as const).map((x): Pos => [x, 0, 0]), ...base];
};

const turtle = (): Pos[] => {
  const p = stack([[12, 8, 10, 12, 12, 10, 8, 12], [6, 6, 6, 6, 6, 6], [4, 4, 4, 4], [2, 2]]).map(([x, y, z]): Pos => [x + 2, y, z]);
  return [...p, [0, 7, 0], [26, 7, 0], [28, 7, 0], [13, 7, 4]];
};

export const BOARDS: Record<string, { size: string; pos: Pos[] }> = {
  garden: { size: 'easy', pos: stack([[4, 6, 6, 6, 6, 6, 4], [2, 4, 4, 4, 2], [2, 2, 2]]) },
  butterfly: { size: 'easy', pos: stack([[6, 4, 6, 6, 6, 4, 6], [4, 2, 4, 4, 4, 2, 4], [2]]) },
  heart: { size: 'easy', pos: heart() },
  lotus: { size: 'medium', pos: stack([[4, 6, 8, 8, 8, 8, 8, 6, 4], [2, 4, 6, 6, 6, 4, 2], [2, 2, 2]]) },
  castle: { size: 'medium', pos: stack([[8, 6, 8, 8, 8, 8, 8, 6, 8], [6, 4, 6, 6, 4, 6]]) },
  tower: { size: 'medium', pos: stack([[6, 6, 8, 8, 8, 8, 8, 6, 6], [4, 4, 6, 6, 6, 4, 4], [2, 4, 4, 2], [2]]) },
  diamond: { size: 'medium', pos: stack([[2, 4, 6, 8, 8, 8, 6, 4, 2], [2, 4, 6, 6, 6, 4, 2], [2, 4, 4, 4, 2], [2]]) },
  wall: { size: 'wall', pos: stack([Array(10).fill(8), Array(7).fill(6), Array(4).fill(4), Array(3).fill(2)]) },
  turtle: { size: 'turtle', pos: turtle() },
};
