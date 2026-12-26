/** Contact sheet of the human faces, for checking. ?ids=&style=real,toon&view=head|full&yaw=&mood=&w=&h=&bare= */
import * as THREE from 'three';
import { avatarDef } from '../src/shared/avatars';
import { Android } from '../src/client/three/avatars/android';
import { litScene, tuned } from '../src/client/three/avatars/scene';
import { loadRobot } from '../src/client/three/podium/robot';
import { Human, UNITS } from '../src/client/three/humans/human';
import { PEOPLE, type Style } from '../src/client/three/humans/people';
const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d);
const W = num('w', 380), H = num('h', 460), ids = q.get('ids')?.split(',') ?? Object.keys(PEOPLE);
if (q.get('kiss')) UNITS.kiss = JSON.parse(q.get('kiss')!);
const gltf = await loadRobot();
const r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
r.setSize(W, H);
const { scene } = litScene(r, 2048, true);
const g = document.getElementById('g')!;
g.style.gridTemplateColumns = `repeat(${ids.length}, ${W}px)`;
for (const style of (q.get('style') ?? 'real,toon').split(',') as Style[])
  for (const id of ids) {
    const def = avatarDef(id)!, face = await Human.make(PEOPLE[id]!, def.she, style), look = { ...def.look };
    if (q.get('bare')) Object.assign(look, { hair: 'none', hat: undefined, beard: undefined, extras: [] });
    const m = new Android(gltf, { ...def, look }, face);
    scene.add(m.root);
    m.root.rotation.y = num('yaw', 0);
    m.gait(0, 0);
    for (let i = 0; i < 12; i++) m.update(1 / 30);
    for (let i = 0; i < 14; i++) face.draw((q.get('mood') as any) ?? 'smile', num('shut', 0), num('talk', 0));
    const cam = new THREE.PerspectiveCamera(22, W / H, 0.05, 30), k = num('dist', 1.25);
    if (q.get('view') === 'full') { cam.position.set(0, 1.15, 5.6); cam.lookAt(0, 0.97, 0); } else { cam.position.set(0, 1.73, k); cam.lookAt(0, num('ly', 1.7), 0); }
    r.render(scene, cam);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.getContext('2d')!.drawImage(r.domElement, 0, 0);
    g.append(c);
    scene.remove(m.root);
    m.dispose();
  }
(window as any).ready = true;
