/**
 * A shape's shadow is blurred on the floor: it can be drawn from far fewer triangles than the shape itself. The points of each little cell
 * become one, and what is left goes behind the full list in the same buffers, so that no memory is needed for a second shape.
 */
import * as THREE from 'three';

/** Adds the light version (cells of `cell`, in the shape's own size) to an indexed shape. */
export function thin(g: THREE.BufferGeometry, cell: number) {
  const index = g.index, pos = g.attributes.position!, bone = g.attributes.skinIndex;
  if (!index || g.userData.thin) return g;
  const cells = new Map<string, number>(), one = new Uint32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    // points of two bones never become one: fingers would stick together
    const key = `${bone ? bone.getX(i) : 0} ${Math.round(pos.getX(i) / cell)} ${Math.round(pos.getY(i) / cell)} ${Math.round(pos.getZ(i) / cell)}`;
    let k = cells.get(key);
    if (k === undefined) cells.set(key, (k = i));
    one[i] = k;
  }
  const full = Array.from(index.array), few: number[] = [], seen = new Set<string>();
  for (let i = 0; i < full.length; i += 3) {
    const [a, b, c] = [one[full[i]!]!, one[full[i + 1]!]!, one[full[i + 2]!]!];
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((x, y) => x - y).join();
    if (seen.has(key)) continue;
    seen.add(key);
    few.push(a, b, c);
  }
  g.setIndex(new THREE.BufferAttribute(new (index.array.constructor as Uint16ArrayConstructor)([...full, ...few]), 1));
  g.setDrawRange(0, full.length);
  g.userData.thin = [full.length, few.length];
  return g;
}

/** This mesh casts the shadow of its light version. */
export function thinShadow(m: THREE.Mesh) {
  const [full, few] = (m.geometry.userData.thin as [number, number] | undefined) ?? [0, 0];
  if (!few) return;
  m.onBeforeShadow = () => m.geometry.setDrawRange(full, few);
  m.onAfterShadow = () => m.geometry.setDrawRange(0, full);
}
