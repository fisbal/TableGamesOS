/** Walking and running, sampled from the same "X Bot" (mixamo.com, via the three.js examples) as the robot itself. */
import * as THREE from 'three';
import data from './moves.json';

interface Raw { d: number; n: number; q: Record<string, string>; hips: number[] }
export type MoveName = 'walk' | 'run';

/** Metres covered by one full cycle, for a figure 1.8 m tall: feet must not slide. */
export const STRIDE: Record<MoveName, number> = { walk: 1.55, run: 2.9 };

let clips: Record<MoveName, THREE.AnimationClip> | null = null;
export function moves() {
  return (clips ??= { walk: clip('walk'), run: clip('run') });
}

function clip(name: MoveName) {
  const m = (data as unknown as Record<MoveName, Raw>)[name];
  const times = Float32Array.from({ length: m.n + 1 }, (_, i) => (i / m.n) * m.d);
  const tracks: THREE.KeyframeTrack[] = [];
  for (const [bone, b64] of Object.entries(m.q)) {
    const raw = atob(b64);
    const values = new Float32Array(raw.length / 2);
    for (let i = 0; i < values.length; i++) {
      const v = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8);
      values[i] = (v > 32767 ? v - 65536 : v) / 32767;
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${bone}.quaternion`, times as any, values as any));
  }
  // straight ahead: only the bounce of the hips is kept
  const mid = m.hips[2]!;
  tracks.push(new THREE.VectorKeyframeTrack('mixamorigHips.position', times as any, m.hips.map((v, i) => (i % 3 === 2 ? v - mid : v)) as any));
  return new THREE.AnimationClip(name, m.d, tracks);
}
