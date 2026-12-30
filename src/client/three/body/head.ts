/**
 * The painted heads in three dimensions (made by scripts/heads3d): the shape comes from the portrait, the front is the portrait itself,
 * the sides and the back have colours of their own. Seen from the front it is exactly the painting; when it turns, the light moves over it.
 * Places are in parts of the picture's width: x to the right, y up from the bottom edge, z towards us.
 */
import * as THREE from 'three';
import { thin } from './thin';
import { picture } from '../../ui/portraits';

const FILES = import.meta.glob<string>('./heads/*.bin', { eager: true, import: 'default', query: '?url' });
const PAINT = import.meta.glob<string>('./heads/*.webp', { eager: true, import: 'default', query: '?url' });
const kept = new Map<string, Promise<THREE.BufferGeometry>>();

async function bytes(url: string): Promise<ArrayBuffer> {
  // in one-file pages the file sits in the address itself
  if (!url.startsWith('data:')) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`head ${r.status}`);
    return r.arrayBuffer();
  }
  return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
}

export function loadHead(id: string): Promise<THREE.BufferGeometry> {
  let p = kept.get(id);
  if (!p) {
    p = Promise.all([bytes(FILES[`./heads/${id}.bin`]!), picture(PAINT[`./heads/${id}.webp`]!)]).then(([b, img]) => {
      const [n, t] = new Uint32Array(b, 0, 2) as unknown as [number, number], g = new THREE.BufferGeometry();
      const pos = new Int16Array(b, 8, n * 3), uv = new Uint16Array(b, 8 + n * 6, n * 2), nor = new Int8Array(b, 8 + n * 10, n * 3), at = 8 + n * 13 + (n % 2);
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos, (v) => v / 20000), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(), 3, true));
      g.setAttribute('uv', new THREE.BufferAttribute(uv.slice(), 2, true));
      const own = new THREE.Texture(img);
      own.flipY = false;
      own.generateMipmaps = false;
      own.minFilter = THREE.LinearFilter;
      own.needsUpdate = true;
      g.userData.own = own;
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(b.slice(at, at + t * 6)), 1));
      return thin(g, 0.035);
    });
    kept.set(id, p);
    p.catch(() => kept.delete(id));
  }
  return p;
}

/**
 * `map` = the portrait, with today's eyes and mouth; `own` = the colours of what the portrait does not show; `neck` = where the neck starts in the collar.
 * `userData.back` turns the foot of the neck back to where the body holds it, so that the neck bends instead of leaning out of its collar.
 */
export function headPaint(map: THREE.Texture, own: THREE.Texture, neck: [number, number, number]) {
  const back = { value: new THREE.Matrix3() }, foot = { value: new THREE.Vector3(...neck) };
  const m = new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide });
  m.userData.back = back.value;
  m.onBeforeCompile = (s) => {
    s.uniforms.back = back;
    s.uniforms.foot = foot;
    s.uniforms.own = { value: own };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vOwn; varying float vTurn; varying vec2 vPic; uniform mat3 back; uniform vec3 foot;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOwn = uv; vPic = position.xy;
        vec3 arm = position - foot;
        float bend = (1.0 - smoothstep(0.02, 0.12, arm.y)) * (1.0 - smoothstep(0.14, 0.18, length(arm.xz)));
        transformed = foot + mix(arm, back * arm, bend);
        // the light stays where it is while the head turns: only the difference counts
        vec3 L = normalize(vec3(-0.45, 0.6, 0.66));
        vTurn = dot(normalize(mat3(modelMatrix) * normal), L) - dot(normal, L);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D own; varying vec2 vOwn; varying float vTurn; varying vec2 vPic;')
      .replace('#include <map_fragment>', `
        vec4 pic = texture2D(map, vPic);
        // its own colours in the upper half, how much of the portrait to use in the lower half
        vec2 at = vec2(vOwn.x, vOwn.y * 0.5);
        vec3 side = pow(texture2D(own, at).rgb, vec3(2.2));
        float w = texture2D(own, at + vec2(0.0, 0.5)).r * pic.a;
        diffuseColor.rgb *= mix(side, pic.rgb, w) * clamp(1.0 + 0.45 * vTurn, 0.55, 1.35);`);
  };
  return m;
}
