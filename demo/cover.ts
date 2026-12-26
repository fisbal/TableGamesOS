/** Three horses of Petits Chevaux on a clear background, for the catalogue (scripts/make-race-cover.mjs). */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Stud } from '../src/client/three/race/horse';
import { HORSE_COLORS } from '../src/client/games/chevaux/colors';

const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, alpha: true, antialias: true, preserveDrawingBuffer: true });
r.setSize(1280, 680, false);
r.toneMapping = THREE.ACESFilmicToneMapping;
const s = new THREE.Scene();
s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
s.environmentIntensity = 0.5;
const key = new THREE.DirectionalLight(0xffe4bd, 2);
key.position.set(-2, 4, 3);
s.add(key, new THREE.HemisphereLight(0xfff1dc, 0x241a10, 0.4));
[[1, -1.1, -0.35, 0.25], [2, 1.05, -0.45, -0.1], [3, 0, 0.35, 0.05]].forEach(([c, x, z, turn], i) => {
  const h = new Stud(HORSE_COLORS[c!]!).horse();
  h.position.set(x!, i === 2 ? 0.1 : 0, z!);
  h.rotation.set(0, turn! - 0.4, i === 2 ? 0.12 : 0.04);
  s.add(h);
});
const cam = new THREE.PerspectiveCamera(24, 1280 / 680, 0.1, 50);
cam.position.set(0.3, 1.5, 4.7);
cam.lookAt(0, 0.68, 0);
r.render(s, cam);
document.title = 'ready';
