/** The Petits Chevaux board alone, on the dev server: /demo/race.html?n=10&h=2&zoom=1 (zoom = close to the horses). */
import '@fontsource/cinzel/700.css';
import { RaceBoard } from '../src/client/three/race/RaceBoard';
import { HORSE_COLORS } from '../src/client/games/chevaux/colors';
import { chevaux } from '../src/games/chevaux/logic';
import { seeded } from '../src/shared/rng';

const q = new URLSearchParams(location.search);
const n = Number(q.get('n') || 4);
const rng = seeded(Number(q.get('seed') || 3));
await document.fonts.load('700 20px Cinzel');
let s = chevaux.setup(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '' })), { horses: Number(q.get('h') || 4) }, rng);
const riders = () => s.players.map((p, i) => ({ id: p.id, arm: p.arm, color: HORSE_COLORS[i]!, horses: p.horses }));
const b = new RaceBoard(document.getElementById('b')!, s.arms, 0, riders());
for (let i = 0; i < Number(q.get('moves') || 60); i++) {
  const id = s.players[s.turn]!.id, r = chevaux.apply(s, id, chevaux.bot!(s, id, rng)!, rng);
  if (r.ok && !r.state.winner) s = r.state;
}
b.sync(riders());
b.setTurn(0);
if (q.has('zoom')) {
  const { x, z } = (b as any).L.slot(0, 0, s.players[0]!.horses.length), c = (b as any).controls;
  b.locked = true;
  c.minDistance = 1;
  c.target.set(x, 0.5, z);
  (b as any).camera.position.set(x - 0.6, 2, z + 4);
  c.update();
};
if (q.has('top')) b.setView('top', false);
document.title = 'ready';
