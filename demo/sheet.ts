/** Contact sheet of the avatars, for checking and for the portraits. ?view=full|head|back&ids=a,b&w=&h=&pose= */
import * as THREE from 'three';
import { AVATARS, avatarDef, avatarWord } from '../src/shared/avatars';
import { Android } from '../src/client/three/avatars/android';
import { litScene, tuned } from '../src/client/three/avatars/scene';
import { humanFor } from '../src/client/three/humans/load';
import { loadRobot } from '../src/client/three/podium/robot';
const q = new URLSearchParams(location.search);
const view = q.get('view') ?? 'full', W = +(q.get('w') ?? 240), H = +(q.get('h') ?? 420), cols = +(q.get('cols') ?? 5), yaw = +(q.get('yaw') ?? 0);
const skins = q.get('skins')?.split(',').map(Number);
// ids may carry a skin colour (rex-5); skins=0,1,.. draws each of them in these colours
const ids = (q.get('ids')?.split(',') ?? AVATARS.map((a) => a.id)).flatMap((id) => (skins ? skins.map((n) => avatarWord(id, n)) : [id]));
const gltf = await loadRobot();
const r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
r.setSize(W, H);
const { scene, key } = litScene(r, 1024, true);
const g = document.getElementById('g')!;
g.style.gridTemplateColumns = `repeat(${cols}, ${W}px)`;
for (const id of ids) {
  const def = avatarDef(id)!, m = new Android(gltf, def, await humanFor(id));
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
  c.width = W; c.height = H; c.dataset.id = id;
  c.getContext('2d')!.drawImage(r.domElement, 0, 0);
  g.append(c);
  scene.remove(m.root);
  m.dispose();
}
(window as any).ready = true;
