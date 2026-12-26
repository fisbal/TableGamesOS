/** Pictures and hair of the realistic faces (MakeHuman system assets, CC0), fetched only when a face needs them. */
import type { Person, Style } from './people';

const files = import.meta.glob<string>('./looks/*', { query: '?inline', import: 'default' });
const kept = new Map<string, Promise<unknown>>();
function once<T>(name: string, make: (url: string) => Promise<T>): Promise<T> {
  let p = kept.get(name) as Promise<T> | undefined;
  if (!p) {
    kept.set(name, (p = files[`./looks/${name}`]!().then(make)));
    p.catch(() => kept.delete(name));
  }
  return p;
}
const picture = (name: string) =>
  once(name, async (url) => {
    const i = new Image();
    i.src = url;
    await i.decode();
    return i;
  });

export interface HairMesh {
  /** three points of the head each point hangs on, how much of each, and how far off it stands (decimetres) */
  ref: Uint16Array;
  w: Int16Array;
  off: Int16Array;
  k: number;
  uv: Uint16Array;
  /** points in the same place share this number */
  at: Uint16Array;
  tri: Uint16Array;
}
const meshes = () =>
  once('hair.bin', async (url) => {
    const raw = atob(url.slice(url.indexOf(',') + 1)), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const size = new DataView(bytes.buffer).getUint32(0, true), from = 4 + size;
    const info = JSON.parse(new TextDecoder().decode(bytes.subarray(4, from))) as Record<string, Record<'n' | 't' | 'k' | 'ref' | 'w' | 'off' | 'uv' | 'at' | 'tri', number>>;
    return Object.fromEntries(
      Object.entries(info).map(([id, h]): [string, HairMesh] => [
        id,
        {
          ref: new Uint16Array(bytes.buffer, from + h.ref, h.n * 3), w: new Int16Array(bytes.buffer, from + h.w, h.n * 3), off: new Int16Array(bytes.buffer, from + h.off, h.n * 3), k: h.k,
          uv: new Uint16Array(bytes.buffer, from + h.uv, h.n * 2), at: new Uint16Array(bytes.buffer, from + h.at, h.n), tri: new Uint16Array(bytes.buffer, from + h.tri, h.t * 3),
        },
      ]),
    );
  });

export interface Looks {
  skin: HTMLImageElement;
  brows: HTMLImageElement;
  iris: HTMLImageElement;
  hair: { mesh: HairMesh; art: HTMLImageElement } | null;
}
const light = (hex: string) => [1, 3, 5].reduce((s, i, j) => s + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][j]!, 0) / 255;
/** Which skin picture suits: dark skin has its own, with its own lips and hairline. */
export const skinFor = (p: Person, she: boolean) => (light(p.skin) < 0.5 ? (she ? 'herD' : 'himD') : p.face ?? (she ? 'her1' : 'him1'));
export async function looksFor(p: Person, she: boolean, style: Style): Promise<Looks | undefined> {
  if (style === 'toon') return undefined;
  const id = p.locks;
  const [skin, brows, iris, art, all] = await Promise.all([picture(`skin-${skinFor(p, she)}.webp`), picture('brows.webp'), picture('iris.webp'), id ? picture(`hair-${id}.webp`) : null, id ? meshes() : null]);
  return { skin, brows, iris, hair: id && all && art ? { mesh: all[id]!, art } : null };
}
