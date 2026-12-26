/** Film strip of one brag, for checking. ?human=real|toon&id=&w=&h=&n=&from=&a=&b= */
import { avatarDef } from '../src/shared/avatars';
import { Human } from '../src/client/three/humans/human';
import { PEOPLE } from '../src/client/three/humans/people';
import { Brag } from '../src/client/three/avatars/brag';
const q = new URLSearchParams(location.search), W = +(q.get('w') ?? 300), H = +(q.get('h') ?? 400), n = +(q.get('n') ?? 20);
const host = document.getElementById('s')!;
host.style.cssText += `;width:${W}px;height:${H}px`;
const raf = window.requestAnimationFrame;
window.requestAnimationFrame = () => 0;
const zoom = +(q.get('zoom') ?? 1);
const id = q.get('id') ?? 'stella', human = q.get('human') ? await Human.make(PEOPLE[id]!, avatarDef(id)!.she, q.get('human') as 'real') : undefined; // &human=real|toon
const b = await Brag.create(host, { human, avatar: avatarDef(q.get('id') ?? 'stella')!, from: +(q.get('from') ?? -1) as 1, onBeat() {} });
window.requestAnimationFrame = raf;
if (zoom > 1) { const c = (b as any).cam; c.zoom = zoom; c.position.y = 1.5; c.lookAt(0, 1.6, 0); c.updateProjectionMatrix(); }
const g = document.getElementById('g')!, a = +(q.get('a') ?? 0), z = Math.min(b.length - 0.02, +(q.get('b') ?? 99));
let t = 0;
for (let i = 0; i < n; i++) {
  const to = a + ((z - a) * i) / (n - 1);
  while (t < to - 1e-6) { const dt = Math.min(0.05, to - t); t += dt; (b as any).t = t; (b as any).act(dt); (b as any).fly(dt); }
  b.seek(t, 0);
  const c = document.createElement('canvas'); c.width = W; c.height = H; c.style.outline = '1px solid #0004';
  const x = c.getContext('2d')!; x.drawImage(host.querySelector('canvas')!, 0, 0, W, H); x.fillStyle = '#fff'; x.fillText(t.toFixed(2), 6, 14);
  g.append(c);
}
(window as any).ready = true;
