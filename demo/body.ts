/** Contact sheet of the whole people. ?ids=a,b &w=&h=&cols= &yaw= &walk= &run= &at=0..1 &pose=cup|kiss|hip &mood= &zoom= */
import * as THREE from 'three';
import { AVATARS } from '../src/shared/avatars';
import { Figure, loadPerson } from '../src/client/three/body/figure';
import { readAndroid } from '../src/client/three/body/android';
import { litScene, tuned } from '../src/client/three/body/scene';
const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d);
const W = num('w', 240), H = num('h', 420), zoom = num('zoom', 1);
const r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
r.setSize(W, H);
const { scene } = litScene(r), g = document.getElementById('g')!;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShadowMaterial({ opacity: 0.35 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
g.style.gridTemplateColumns = `repeat(${num('cols', 10)}, ${W}px)`;
const android = q.get('android') ? readAndroid(await (await fetch('/@fs/home/user/tablegamesos/src/client/three/body/android.bin')).arrayBuffer()) : undefined;
const ats = (q.get('at') ?? '0').split(',').map(Number);
for (const id of q.get('ids')?.split(',') ?? AVATARS.map((a) => a.id)) for (const at of ats) {
  const f = new Figure({ ...(await loadPerson(id)), android });
  scene.add(f.root);
  f.root.rotation.y = num('yaw', 0);
  f.gait(num('walk', 0), num('run', 0));
  const pose = q.get('pose');
  if (pose === 'cup') { f.arm('Left', 1, [0.2, 1.95, 0.05], [0, 1, 0], [1, 0, 0.2], [-1, 0, 0]); f.arm('Right', 1, [-0.2, 1.95, 0.05], [0, 1, 0], [-1, 0, 0.2], [1, 0, 0]); }
  if (pose === 'hip') { f.arm('Left', 1, [0.2, 0.95, 0.05], [-0.75, -0.35, 0.5], [1, 0.1, -0.35], null); f.arm('Right', 1, [-0.4, 1.3, 0.3], [0, 1, 0], [-1, -0.5, 0], [0, 0, 1]); }
  if (pose === 'grip') { f.arm('Left', 1, [0.25, 1.25, 0.35], [0, 1, 0], [1, -0.5, 0], [0, 0, 1]); f.arm('Right', 1, [-0.25, 1.25, 0.35], [0, 1, 0], [-1, -0.5, 0], [0, 0, 1]); f.fingers.Left = [1, 1, 1]; f.fingers.Right = [0, 1, 1]; }
  f.watch = new THREE.Vector3(0, 1.2, 6);
  f.mood((q.get('mood') as never) ?? 'smile');
  f.update(at * (num('run', 0) ? 0.7 : 0.9667));
  const cam = new THREE.PerspectiveCamera(20, W / H, 0.1, 30), y = num('y', 0.98);
  cam.position.set(0, y + 0.15, 6.2 / zoom); cam.lookAt(0, y, 0);
  r.render(scene, cam);
  const c = document.createElement('canvas');
  c.width = W; c.height = H; c.getContext('2d')!.drawImage(r.domElement, 0, 0);
  g.append(c);
  scene.remove(f.root); f.dispose();
}
(window as any).ready = true;
