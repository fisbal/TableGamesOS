/** Our own android body (scripts/build-android.py): four materials, every point hangs on one bone of the same skeleton as the people. */
import * as THREE from 'three';
import { thin } from './thin';

type Span = [number, number];
type P3 = [number, number, number];
export type Sex = 'him' | 'her';
export type Material = 'shell' | 'white' | 'core' | 'glow';
type Piece = Record<'pos' | 'nor' | 'bone' | 'part' | 'index', Span>;
export interface Skeleton { bones: string[]; parents: number[]; at: Record<Sex, P3[]>; tips: Record<Sex, Record<string, P3>> }
export interface Android extends Skeleton { parts: Record<Sex, Record<Material, THREE.BufferGeometry>> }
export function readAndroid(buffer: ArrayBuffer): Android {
  const n = new DataView(buffer).getUint32(0, true), start = 4 + n;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))) as Skeleton & { parts: Record<Sex, Record<Material, Piece>> };
  const geometry = (p: Piece) => {
    const g = new THREE.BufferGeometry(), at = (s: Span) => start + s[0];
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(buffer, at(p.pos), p.pos[1]), (v) => v / 16000), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buffer, at(p.nor), p.nor[1]).slice(), 3, true));
    // two bones each: the rods of the arms stretch from one to the other
    const bone = new Uint8Array(buffer, at(p.bone), p.bone[1]), part = new Uint8Array(buffer, at(p.part), p.part[1]), index = new Uint8Array(part.length * 4), weight = new Uint8Array(part.length * 4);
    part.forEach((w, i) => (index.set([bone[i * 2]!, bone[i * 2 + 1]!], i * 4), weight.set([255 - w, w], i * 4)));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, at(p.index), p.index[1]).slice(), 1));
    return thin(g, 0.02);
  };
  const parts = Object.fromEntries((['him', 'her'] as const).map((s) => [s, Object.fromEntries(Object.entries(head.parts[s]).map(([m, p]) => [m, geometry(p)]))])) as unknown as Android['parts'];
  return { ...head, parts };
}

/** `color` = the clothes of the picture */
export function androidPaint(color: string): Record<Material, THREE.MeshPhysicalMaterial> {
  const c = new THREE.Color(color), l = { h: 0, s: 0, l: 0 };
  c.getHSL(l);
  // very pale or very dark clothes still have to stand out from the white and the black parts
  c.setHSL(l.h, l.s, Math.min(0.55, Math.max(0.1, l.l)));
  return {
    shell: new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12 }),
    white: new THREE.MeshPhysicalMaterial({ color: '#e9e8e6', roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    core: new THREE.MeshPhysicalMaterial({ color: '#33363d', roughness: 0.42, metalness: 0.55 }),
    glow: new THREE.MeshPhysicalMaterial({ color: '#ffd98a', emissive: '#ffc04a', emissiveIntensity: 1.3, roughness: 0.4 }),
  };
}
