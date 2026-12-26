/** The human heads' raw material (MakeHuman, CC0): one neutral head and the shape and expression targets that turn it into a person. */
import packed from './heads.bin?inline';

interface Head {
  n: number;
  base: number;
  uv: number;
  index: [number, number];
  parts: Record<PartName, { index: [number, number]; verts: [number, number] }>;
  targets: Record<string, [at: number, by: number, count: number, scale: number]>;
  marks: Record<'lipU' | 'lipA' | 'lipB', number[]>;
}
export type PartName = 'skin' | 'lashes' | 'teeth' | 'tongue' | 'eyeL' | 'eyeR';
export interface HeadData {
  info: Head;
  /** neutral head, decimetres */
  base: Float32Array;
  uv: Float32Array;
  index: Uint16Array;
  add(to: Float32Array, target: string, weight: number): void;
}

let ready: HeadData | null = null;
export function headData(): HeadData {
  if (ready) return ready;
  const raw = atob(packed.slice(packed.indexOf(',') + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const size = new DataView(bytes.buffer).getUint32(0, true), from = 4 + size;
  const info = JSON.parse(new TextDecoder().decode(bytes.subarray(4, from))) as Head;
  return (ready = {
    info,
    base: new Float32Array(bytes.buffer, from + info.base, info.n * 3),
    uv: new Float32Array(bytes.buffer, from + info.uv, info.n * 2),
    index: new Uint16Array(bytes.buffer, from + info.index[0], info.index[1]),
    add(to, target, weight) {
      const t = info.targets[target];
      if (!t) {
        if (import.meta.env.DEV) console.warn('no such head target:', target);
        return;
      }
      const at = new Uint16Array(bytes.buffer, from + t[0], t[2]), by = new Int16Array(bytes.buffer, from + t[1], t[2] * 3), k = weight * t[3];
      for (let i = 0; i < t[2]; i++) for (let j = 0; j < 3; j++) to[at[i]! * 3 + j]! += by[i * 3 + j]! * k;
    },
  });
}
