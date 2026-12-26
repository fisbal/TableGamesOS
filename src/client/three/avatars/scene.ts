/** Lights and portraits shared by the chooser, the brag and the preview page. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function litScene(r: THREE.WebGLRenderer, shadow = 1024) {
  const s = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(r);
  const room = new RoomEnvironment();
  s.environment = pm.fromScene(room, 0.04).texture;
  s.environmentIntensity = 0.5;
  pm.dispose();
  s.add(new THREE.HemisphereLight(0xfff4e2, 0x3a2f22, 0.5));
  const key = new THREE.DirectionalLight(0xfff0d8, 1.75);
  key.position.set(1.6, 3.4, 3.4);
  key.castShadow = true;
  key.shadow.mapSize.set(shadow, shadow);
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -1.2, near: 0.5, far: 9 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 5;
  const rimA = new THREE.DirectionalLight(0x9fc4ff, 1.5), rimB = new THREE.DirectionalLight(0xffc27a, 1.1);
  rimA.position.set(-2.6, 2.6, -2.2);
  rimB.position.set(2.8, 1.8, -2.0);
  s.add(key, key.target, rimA, rimB);
  return { scene: s, key };
}

export function tuned(r: THREE.WebGLRenderer) {
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = 0.92;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}
