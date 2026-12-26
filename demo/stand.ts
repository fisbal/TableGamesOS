/** Checks the winners' show with any avatars: stand.html?a=rex,luna,gusto&g=surpass, then window.show.seek. */
import { Show } from '../src/client/three/podium/show';
const q = new URLSearchParams(location.search);
const who = (q.get('a') ?? 'rex,luna,gusto').split(',');
const s = await Show.create(document.getElementById('h')!, {
  gameId: q.get('g') ?? 'surpass', players: who.map((a, i) => ({ name: a, place: i + 1, color: '#e8b64a', avatar: a })), focus: 0, still: false,
  words: { over: 'Champion', plate: ['Surpass', '2026'] }, onBeat() {},
} as any);
(window as any).show = s;
