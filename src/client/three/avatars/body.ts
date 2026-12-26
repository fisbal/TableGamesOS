/**
 * The androids' body: the robot's own mesh, reshaped (shoulders, waist, hips, arms) and dressed by a small shader
 * that paints the outfit from where each point sits on the figure standing with its arms out.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Look, Pattern } from '../../../shared/avatars';

type Build = Look['build'];
interface Shape {
  /** metres added to each side of the shoulders */
  shoulders: number;
  arms: number;
  legs: number;
  /** half width, front and back of the trunk at the heights of YS, metres */
  wide: number[];
  front: number[];
  back: number[];
}
const YS = [0.84, 0.9, 0.96, 1.02, 1.08, 1.14, 1.2, 1.26, 1.32, 1.38, 1.44, 1.5];
/** the original figure, measured */
const WAS = {
  wide: [0.05, 0.098, 0.157, 0.17, 0.146, 0.084, 0.1, 0.115, 0.135, 0.152, 0.184, 0.193],
  front: [0.071, 0.11, 0.131, 0.13, 0.118, 0.094, 0.126, 0.148, 0.143, 0.125, 0.075, 0.034],
  back: [0.067, 0.12, 0.143, 0.135, 0.115, 0.075, 0.098, 0.109, 0.118, 0.134, 0.132, 0.111],
};
const HER = { wide: [0.05, 0.1, 0.153, 0.162, 0.142, 0.112, 0.114, 0.124, 0.136, 0.15, 0.176, 0.185], front: [0.071, 0.104, 0.115, 0.112, 0.104, 0.1, 0.113, 0.14, 0.139, 0.12, 0.074, 0.034], back: [0.067, 0.12, 0.138, 0.126, 0.104, 0.09, 0.096, 0.106, 0.115, 0.126, 0.126, 0.108] };
const HIM = { wide: [0.05, 0.097, 0.142, 0.151, 0.146, 0.141, 0.147, 0.158, 0.17, 0.18, 0.194, 0.196], front: [0.071, 0.1, 0.108, 0.107, 0.106, 0.107, 0.113, 0.122, 0.126, 0.115, 0.075, 0.034], back: [0.067, 0.112, 0.122, 0.113, 0.104, 0.1, 0.106, 0.114, 0.122, 0.13, 0.13, 0.11] };
const more = (p: number[], k: number) => p.map((v, i) => v * (1 + (k - 1) * (i < 3 ? 0.4 : 1)));
const shape = (o: typeof HER, shoulders: number, arms: number, legs: number, k = 1): Shape => ({ shoulders, arms, legs, wide: more(o.wide, k), front: more(o.front, k), back: more(o.back, k) });
export const SHAPES: Record<Build, Shape> = {
  slim: shape(HER, 0, 1, 0.94, 0.96),
  soft: shape(HER, 0, 1.05, 1.0, 1.04),
  lean: shape(HIM, 0.018, 1.14, 0.98, 0.94),
  strong: shape(HIM, 0.034, 1.28, 1.02),
  broad: shape(HIM, 0.05, 1.42, 1.08, 1.13),
};
/** Reads one of the profiles above at any height. */
export function at(p: number[], y: number) {
  const f = Math.min(YS.length - 1.001, Math.max(0, (y - YS[0]!) / 0.06)), i = Math.floor(f), k = f - i;
  return p[i]! + (p[i + 1]! - p[i]!) * k * k * (3 - 2 * k);
}

const ss = (x: number, a: number, b: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

const cache = new Map<string, THREE.BufferGeometry>();
/** Reshaped copy of one of the robot's two meshes, with each point's place on the dressed figure in `bp`. */
export function shapedGeometry(mesh: THREE.SkinnedMesh, build: Build) {
  const key = mesh.name + build;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = SHAPES[build];
  const skin = mesh.skeleton;
  // at rest every bone carries the same matrix: from the stored numbers to metres
  const toM = new THREE.Matrix4().multiplyMatrices(skin.bones[0]!.matrixWorld, skin.boneInverses[0]!);
  const back = toM.clone().invert();
  const g = mesh.geometry.clone();
  const src = mesh.geometry.attributes.position!;
  const bp = new Float32Array(src.count * 3), pos = new Float32Array(src.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < src.count; i++) {
    v.fromBufferAttribute(src, i).applyMatrix4(toM);
    bp.set([v.x, v.y, v.z], i * 3);
    const ax = Math.abs(v.x), arm = ss(ax, 0.15, 0.24) * ss(v.y, 1.3, 1.36);
    // arms: thicker around their own axis, not at the hands
    const ak = 1 + (s.arms - 1) * arm * (1 - ss(ax, 0.6, 0.71)) ;
    if (arm > 0) {
      v.y = 1.438 + (v.y - 1.438) * ak;
      v.z = -0.05 + (v.z + 0.05) * ak;
    }
    const body = (1 - arm) * (1 - ss(v.y, 1.49, 1.54));
    if (v.y > 0.8 && body > 0) {
      const y = v.y, side = v.z > 0 ? 'front' : 'back';
      v.x *= 1 + body * (at(s.wide, y) / at(WAS.wide, y) - 1);
      v.z *= 1 + body * (at(s[side], y) / at(WAS[side], y) - 1);
    }
    if (v.y < 0.95 && v.y > 0.1) {
      const leg = (1 - ss(v.y, 0.86, 0.95)) * ss(v.y, 0.1, 0.2), cx = Math.sign(v.x) * 0.1;
      v.x = cx + (v.x - cx) * (1 + (s.legs - 1) * leg);
      v.z *= 1 + (s.legs - 1) * leg;
    }
    v.applyMatrix4(back);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('bp', new THREE.BufferAttribute(bp, 3));
  g.computeBoundingSphere();
  cache.set(key, g);
  return g;
}

const PATTERNS: Pattern[] = ['plain', 'sequins', 'stripes', 'dots', 'zigzag', 'circuit', 'sash'];
const NONE = '#000000';

/** One material for the shell, one for the joints; both wear the same outfit. */
export function outfit(l: Look, part: 'shell' | 'joints', headless = false) {
  const c = (x: string | undefined) => new THREE.Color(x ?? NONE);
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: part === 'joints' ? 0.55 : (l.metal ?? 0) * 0.9 + 0.05,
    roughness: 0.4,
    clearcoat: 0.6,
    clearcoatRoughness: 0.12,
  });
  const u = {
    uShell: { value: c(part === 'joints' ? l.joints : l.shell) },
    uJoint: { value: part === 'joints' ? 1 : 0 },
    uTop: { value: c(l.top) }, uLegs: { value: c(l.legs) }, uBoots: { value: c(l.boots) }, uGloves: { value: c(l.gloves) },
    uBelt: { value: c(l.belt) }, uTrim: { value: c(l.trim) }, uShirt: { value: c(l.shirt) }, uAccent: { value: c(l.accent) },
    uHas: { value: new THREE.Vector3(l.gloves ? 1 : 0, l.belt ? 1 : 0, l.shirt ? 1 : 0) },
    // where the sleeve, trouser leg and boot end, metres
    uEnds: { value: new THREE.Vector3(0.17 + l.sleeve * 0.545, 0.84 - l.legLength * 0.74, 0.075 + l.bootHeight * 0.36) },
    uHeadless: { value: headless ? 1 : 0 },
    uHide: { value: l.extras?.includes('gown') ? 1 : 0 },
    uPat: { value: PATTERNS.indexOf(l.pattern ?? 'plain') },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 bp; varying vec3 vBp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBp = bp;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vBp;
uniform vec3 uShell, uTop, uLegs, uBoots, uGloves, uBelt, uTrim, uShirt, uAccent, uHas, uEnds;
uniform float uJoint, uPat, uHide, uHeadless;
float glint = 0.0, cloth = 0.0, lit = 0.0;
float edge(float d) { float w = max(fwidth(d), 1e-5); return clamp(0.5 - d / w, 0.0, 1.0); }
float line(float d, float w) { return edge(abs(d) - w); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 weave(vec3 base, vec2 p) {
  if (uPat < 0.5) return base;
  if (uPat < 1.5) {
    vec2 g = p * 95.0; g.x += step(1.0, mod(g.y, 2.0)) * 0.5;
    float h = hash2(floor(g)); float r = length(fract(g) - 0.5);
    glint = 0.75;
    return mix(base * 0.55, mix(base, uAccent, h * h), edge((r - 0.46) * 0.5)) * (0.8 + 0.45 * h);
  }
  if (uPat < 2.5) return mix(base, uAccent, edge(abs(fract(p.y * 17.0) - 0.5) - 0.2));
  if (uPat < 3.5) { vec2 g = p * 22.0; g.x += step(1.0, mod(g.y, 2.0)) * 0.5; return mix(base, uAccent, edge(length(fract(g) - 0.5) - 0.2)); }
  if (uPat < 4.5) { float z = p.y * 12.0 + abs(fract(p.x * 12.0) - 0.5) * 1.0; return mix(base, uAccent, edge(abs(fract(z) - 0.5) - 0.13)); }
  if (uPat < 5.5) {
    vec2 g = p * 15.0; float h = hash2(floor(g)); vec2 f = fract(g) - 0.5;
    float d = min(h < 0.45 ? abs(f.x) : 9.0, h > 0.3 && h < 0.75 ? abs(f.y) : 9.0);
    float k = max(line(d, 0.035), h > 0.8 ? edge(length(f) - 0.13) : 0.0);
    lit = max(lit, k * 0.9); return mix(base, uAccent, k);
  }
  return base;
}
vec3 dress() {
  vec3 p = vBp; float ax = abs(p.x);
  vec3 col = uShell;
  float armZone = step(1.3, p.y) * smoothstep(0.0, 0.001, ax - 0.17);
  if (uHeadless > 0.5 && (p.y > 1.515 && ax < 0.13 || uJoint > 0.5 && p.y > 1.45 && ax < 0.075)) discard;
  if (p.y > 1.505 && (ax < 0.085 || p.y > 1.532)) return col;
  if (uHide > 0.5 && p.y > 0.41 && p.y < 0.98 && ax < 0.24) discard; // under a long dress
  vec3 cl = col; cloth = 0.0;
  if (armZone > 0.5) {
    float on = edge(ax - uEnds.x);
    cl = weave(uTop, vec2(ax, uPat > 1.5 && uPat < 2.5 ? ax : atan(p.y - 1.438, p.z + 0.05) * 0.06));
    if (uPat > 5.5) { float k = edge(abs(p.y - 1.445) - 0.012) * step(p.z, 0.2); cl = mix(cl, uAccent, k); }
    float cuff = line(ax - uEnds.x + 0.008, 0.007) * step(0.2, uEnds.x);
    cl = mix(cl, uTrim, cuff); lit = max(lit * on, cuff * 0.35 * on);
    col = mix(col, cl, on); glint *= on;
    float glove = uHas.x * edge(0.655 - ax);
    if (glove > 0.0) { glint *= 1.0 - glove; float gl = line(ax - 0.665, 0.006); lit = max(lit * (1.0 - glove), gl * 0.35); col = mix(col, mix(uGloves, uTrim, gl), glove); }
  } else if (p.y > 0.905) {
    cl = weave(uTop, p.xy + vec2(0.0, p.z * 0.0));
    if (uPat > 5.5 && p.z > -0.02) { float k = edge(abs(p.y - 1.27 - p.x * 1.1) - 0.03); cl = mix(cl, uAccent, k); }
    // the shirt or the skin shows in a V under the neck
    float bottom = uHas.z > 0.5 ? 1.19 : 1.37;
    float open = p.z > -0.01 ? edge(ax - max(0.0, (p.y - bottom) * 0.42)) * step(bottom, p.y) : 0.0;
    float lapel = p.z > -0.01 ? line(ax - max(0.0, (p.y - bottom) * 0.42), 0.007) * step(bottom - 0.02, p.y) : 0.0;
    vec3 inner = uHas.z > 0.5 ? uShirt : uShell;
    cl = mix(cl, inner, open); glint *= 1.0 - open; lit *= 1.0 - open;
    cl = mix(cl, uTrim, lapel); lit = max(lit, lapel * 0.35);
    if (uHas.z > 0.5 && p.z > 0.0 && p.y < bottom) { float b = edge(length(vec2(p.x, fract(p.y * 18.0) / 18.0 - 0.028)) - 0.007); cl = mix(cl, uTrim, b); }
    float belt = uHas.y * edge(abs(p.y - 1.045) - 0.021);
    float buckle = belt * step(0.0, p.z) * edge(max(ax - 0.028, abs(p.y - 1.045) - 0.017));
    cl = mix(cl, uBelt, belt); cl = mix(cl, uTrim, buckle * 0.9);
    glint = mix(glint, 0.5, belt); lit *= 1.0 - belt;
    col = cl;
  }
  if (p.y <= 1.024 && armZone < 0.5) {
    float hip = 0.965 + ax * 0.55;                     // cut of the shorts, high on the side
    float g0 = glint, l0 = lit; glint = 0.0; lit = 0.0;
    float on = edge(uEnds.y - p.y);
    vec3 lg = uLegs;
    if (uPat > 0.5 && uPat < 1.5) lg = weave(uLegs, vec2(p.x + p.z, p.y));
    if (uPat > 4.5 && uPat < 5.5) lg = weave(uLegs, vec2(p.x + p.z, p.y));
    float side = (uPat > 5.5 || uHas.z > 0.5) ? line(p.z, 0.009) * step(0.1, ax) * step(0.1, p.y) : 0.0;
    lg = mix(lg, uTrim, side); lit = max(lit, side * 0.3);
    float hem = line(p.y - uEnds.y - 0.008, 0.006) * step(0.12, uEnds.y);
    lg = mix(lg, uTrim, hem);
    vec3 c2 = mix(uShell, lg, on); glint *= on; lit *= on;
    float boot = edge(p.y - uEnds.z);
    if (boot > 0.0) { float bl = line(p.y - uEnds.z + 0.01, 0.007); c2 = mix(c2, mix(uBoots, uTrim, bl), boot); glint = mix(glint, 0.2, boot); lit = mix(lit, bl * 0.3, boot);
      c2 *= mix(1.0, 0.35, edge(p.y - 0.018)); }
    float legs = edge(p.y - 1.02);
    col = mix(col, c2, legs); glint = mix(g0, glint, legs); lit = mix(l0, lit, legs);
  }
  float bare = armZone > 0.5 || p.y < 0.7 ? 0.35 : 0.0;
  return mix(col, mix(col * 0.8, uShell, bare), uJoint);
}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 worn = dress();\ndiffuseColor.rgb *= worn;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, glint);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.6, glint);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += worn * lit * 1.4;');
  };
  m.customProgramCacheKey = () => 'android-outfit';
  return m;
}

/** At rest, before anything moves: gives the wider builds their shoulders. */
export function widen(gltfBones: (name: string) => THREE.Object3D, build: Build) {
  const s = SHAPES[build].shoulders;
  if (!s) return;
  // the arms start further out; bone lengths are in centimetres
  gltfBones('LeftArm').position.x += s * 100;
  gltfBones('RightArm').position.x -= s * 100;
}
export type { GLTF };
