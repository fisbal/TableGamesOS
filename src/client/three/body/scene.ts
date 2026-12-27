/** Lights for scenes with people: soft light from everywhere and one warm lamp, like the painted heads. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function litScene(r: THREE.WebGLRenderer, shadow = 1024) {
  const s = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(r);
  s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  s.environmentIntensity = 0.42;
  pm.dispose();
  s.add(new THREE.HemisphereLight(0xfff8f0, 0x5a4a44, 0.9));
  const key = new THREE.DirectionalLight(0xfff4ea, 2.1);
  key.position.set(-2.0, 3.2, 3.2);
  key.castShadow = true;
  key.shadow.mapSize.set(shadow, shadow);
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -1.2, near: 0.5, far: 9 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 5;
  const rimA = new THREE.DirectionalLight(0xdde6ff, 1.2), rimB = new THREE.DirectionalLight(0xffd9a8, 0.8);
  rimA.position.set(2.6, 2.6, -2.2);
  rimB.position.set(-2.8, 1.8, -2.0);
  s.add(key, key.target, rimA, rimB);
  return { scene: s, key };
}

export function tuned(r: THREE.WebGLRenderer) {
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = 0.95;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}
