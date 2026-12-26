/** Close-ups of the film-style heads. ?ids=&w=&h=&yaw=0,0.5&mood=smile,kiss&dist=&ly= */
import * as THREE from 'three';
import { litScene, tuned } from '../src/client/three/avatars/scene';
import { FILM, buildBust } from '../src/client/three/film/people';
const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d);
const W = num('w', 500), H = num('h', 560), g = document.getElementById('g')!;
const r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
r.setSize(W, H);
const { scene } = litScene(r, 2048, true);
const fill = new THREE.DirectionalLight(0xffdccb, num('fill', 0.95));
fill.position.set(-1.5, 0.6, 3);
scene.add(fill);
const t0 = performance.now();
for (const id of q.get('ids')?.split(',') ?? Object.keys(FILM)) {
  const b = buildBust(id);
  console.log(id, Math.round(performance.now() - t0));
  scene.add(b.root);
  for (const yaw of (q.get('yaw') ?? '0').split(',').map(Number)) for (const mood of (q.get('mood') ?? 'smile').split(',')) {
    b.root.rotation.y = yaw;
    for (let i = 0; i < 30; i++) b.head.draw(mood as any, num('shut', 0), num('talk', 0.5));
    const cam = new THREE.PerspectiveCamera(20, W / H, 0.05, 30);
    cam.position.set(0, num('cy', 1.72), num('dist', 1.75)); cam.lookAt(0, num('ly', 1.66), 0);
    r.render(scene, cam);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.getContext('2d')!.drawImage(r.domElement, 0, 0);
    g.append(c);
  }
  scene.remove(b.root);
}
(window as any).ready = true;
