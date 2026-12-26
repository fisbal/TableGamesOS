/** Contact sheet of the avatars, for checking and for the portraits. ?view=full|head|back&ids=a,b&w=&h=&pose= */
import * as THREE from 'three';
import { AVATARS } from '../src/shared/avatars';
import { Android } from '../src/client/three/avatars/android';
import { litScene, tuned } from '../src/client/three/avatars/scene';
import { loadRobot } from '../src/client/three/podium/robot';
const q = new URLSearchParams(location.search);
const view = q.get('view') ?? 'full', W = +(q.get('w') ?? 240), H = +(q.get('h') ?? 420), cols = +(q.get('cols') ?? 5), yaw = +(q.get('yaw') ?? 0);
const ids = q.get('ids')?.split(',');
const gltf = await loadRobot();
const r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
r.setSize(W, H);
const { scene, key } = litScene(r);
const g = document.getElementById('g')!;
g.style.gridTemplateColumns = `repeat(${cols}, ${W}px)`;
for (const def of AVATARS.filter((a) => !ids || ids.includes(a.id))) {
  const m = new Android(gltf, def);
  scene.add(m.root);
  m.root.rotation.y = yaw;
  const walk = +(q.get('walk') ?? 0), run = +(q.get('run') ?? 0);
  m.gait(walk, run);
  for (let i = 0; i < +(q.get('steps') ?? 12); i++) { m.wind = run; m.update(1 / 30); }
  m.mood((q.get('mood') as any) ?? 'smile');
  const cam = new THREE.PerspectiveCamera(22, W / H, 0.1, 30);
  if (view === 'head') { cam.position.set(0.0, 1.74, 1.7); cam.lookAt(0, 1.695, 0); } else { cam.position.set(0, 1.15, 5.6); cam.lookAt(0, 0.97, 0); }
  void key;
  r.render(scene, cam);
  const c = document.createElement('canvas');
  c.width = W; c.height = H; c.dataset.id = def.id;
  c.getContext('2d')!.drawImage(r.domElement, 0, 0);
  g.append(c);
  scene.remove(m.root);
  m.dispose();
}
(window as any).ready = true;
