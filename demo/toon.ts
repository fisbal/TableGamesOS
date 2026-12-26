/** Contact sheet of the film-style people. ?ids=&view=head|bust|full&yaw=0,0.5&mood=smile,kiss&move=walk,run&w=&h=&cols= */
import * as THREE from 'three';
import { AVATARS } from '../src/shared/avatars';
import { Android } from '../src/client/three/avatars/android';
import { litScene, tuned } from '../src/client/three/avatars/scene';
import { loadRobot } from '../src/client/three/podium/robot';
import { FILM, FilmPerson } from '../src/client/three/film/people';
const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d), list = (k: string, d: string) => (q.get(k) ?? d).split(',');
const W = num('w', 500), H = num('h', 560), g = document.getElementById('g')!;
const gltf = await loadRobot(), r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
r.setSize(W, H);
const { scene } = litScene(r, 2048, true), fill = new THREE.DirectionalLight(0xffdccb, num('fill', 0.95));
fill.position.set(-1.5, 0.6, 3);
scene.add(fill);
if (q.get('cols')) g.style.cssText = `display:grid;grid-template-columns:repeat(${q.get('cols')},${W}px)`;
for (const id of list('ids', Object.keys(FILM).join())) {
  const t0 = performance.now(), p = new FilmPerson(FILM[id]!), t1 = performance.now(), m = new Android(gltf, AVATARS[0]!, p as any);
  console.log(id, 'head', Math.round(t1 - t0), 'body', Math.round(performance.now() - t1), 'ms');
  scene.add(m.root);
  for (const mv of list('move', 'stand')) for (const yaw of list('yaw', '0').map(Number)) for (const mood of list('mood', 'smile')) {
    m.root.rotation.y = yaw;
    m.gait(mv === 'walk' ? 1 : 0, mv === 'run' ? 1 : 0);
    m.arms.Right.w = m.arms.Left.w = 0;
    m.fingers.Right = [0, 0, 0];
    if (mv === 'wave') { m.arm('Right', 1, [-0.42, 1.62, 0.2], [0, 1, 0.1], [-1, -0.6, -0.2], [0, 0, 1]); m.arm('Left', 1, [0.24, 1.06, 0.1], [-0.8, -0.3, 0.3], [1, 0, -0.3]); }
    m.sway.Head.set(num('nod', 0), num('turn', 0), num('tilt', 0));
    for (let i = 0; i < num('n', 14); i++) m.update(1 / 30);
    for (let i = 0; i < 30; i++) p.draw(mood as any, num('shut', 0), num('talk', 0.5));
    const cam = new THREE.PerspectiveCamera(20, W / H, 0.05, 30), v = q.get('view') ?? 'bust', [cy, ly, d] = v === 'full' ? [1.15, 0.94, 6] : v === 'head' ? [1.72, 1.7, 1.25] : [1.7, 1.6, 2.1];
    cam.position.set(0, num('cy', cy!), num('dist', d!)); cam.lookAt(0, num('ly', ly!), 0);
    if (q.get('dump')) { ((window as any).dump ??= {})[id + '-' + mood + (q.get('as') ?? '')] = dump(m.root); continue; }
    r.render(scene, cam);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.getContext('2d')!.drawImage(r.domElement, 0, 0);
    g.append(c);
  }
  scene.remove(m.root);
  m.dispose();
}
/** Every visible mesh as it stands now, for the ray tracer. */
function dump(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const out: object[] = [], v = new THREE.Vector3();
  root.traverseVisible((o) => {
    const x = o as THREE.SkinnedMesh;
    if (!x.isMesh) return;
    const g = x.geometry, n = g.attributes.position!.count, pos: number[] = [], k = x.material as THREE.MeshPhysicalMaterial;
    for (let i = 0; i < n; i++) { x.getVertexPosition(i, v).applyMatrix4(x.matrixWorld); pos.push(+v.x.toFixed(5), +v.y.toFixed(5), +v.z.toFixed(5)); }
    const near = (a: string) => (g.attributes[a] ? Array.from(g.attributes[a]!.array as Float32Array, (q) => +q.toFixed(4)) : null);
    out.push({ pos, idx: g.index ? Array.from(g.index.array) : null, col: k.vertexColors ? near('color') : null, uv: near('uv'), bp: near('bp'), tag: k.name || k.customProgramCacheKey?.().slice(0, 9) || '', color: k.color?.getHexString(), rough: k.roughness, metal: k.metalness, clear: k.transparent, basic: k.type === 'MeshBasicMaterial', map: k.map ? (k.map.image as HTMLCanvasElement).toDataURL() : null });
  });
  return out;
}
(window as any).ready = true;
