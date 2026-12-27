/** All the moves of the painted people, to try on a phone: PAGE=moves npx vite build -c demo/vite.config.ts */
import { AVATARS, avatarDef } from '../src/shared/avatars';
import { portrait } from '../src/client/ui/portraits';
import { Brag } from '../src/client/three/body/brag';
import type { DanceName } from '../src/client/three/body/dance';
import { Exit } from '../src/client/three/exit/exit';
import { Show } from '../src/client/three/podium/show';

const MOVES: [string, string][] = [['shake', 'Shake'], ['twist', 'Twist'], ['disco', 'Disco'], ['robot', 'Robot'], ['salsa', 'Salsa'], ['walk', 'Walk and kiss'], ['podium', 'Podium'], ['exit', 'Trento exit']];
const stage = document.getElementById('stage')!, say = document.getElementById('say')!;
let move = 'shake', who = 'coco', turn = 0;
let now: { dispose(): void } | null = null, box: HTMLElement | null = null;

async function play() {
  const mine = ++turn;
  now?.dispose();
  box?.remove();
  now = null;
  const h = (box = document.createElement('div'));
  stage.prepend(h);
  say.textContent = 'Loading…';
  for (const b of document.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.k === move || b.dataset.k === who));
  const again = () => mine === turn && setTimeout(() => mine === turn && play(), 700);
  const others = AVATARS.filter((a) => a.id !== who), at = AVATARS.findIndex((a) => a.id === who);
  const team = [who, others[(at + 4) % others.length]!.id, others[(at + 9) % others.length]!.id];
  const s = move === 'podium'
    ? await Show.create(h, { gameId: 'surpass', players: team.map((a, i) => ({ name: avatarDef(a)!.name, place: i + 1, color: '#e8b64a', avatar: a })), focus: 0, still: false, words: { over: 'Champion', plate: ['Surpass', '2026'] }, onBeat() {} } as never)
    : move === 'exit'
      ? await Exit.create(h, { color: '#e8b64a', avatar: who, face: 5, onDone: again } as never)
      : await Brag.create(h, { avatar: who, from: 1, dance: (move === 'walk' ? (['shake', 'twist', 'disco', 'robot', 'salsa'] as const)[turn % 5]! : move) as DanceName, ...(move === 'walk' ? {} : { beats: 1e5, danceNow: true }), onBeat: (b) => b === 'gone' && again() });
  if (mine !== turn) return s.dispose();
  now = s;
  say.textContent = avatarDef(who)!.name;
}
const button = (nav: string, k: string, fill: (b: HTMLButtonElement) => void, set: () => void) => {
  const b = document.createElement('button');
  b.dataset.k = k;
  fill(b);
  b.onclick = () => { set(); void play(); };
  document.getElementById(nav)!.append(b);
};
for (const [k, name] of MOVES) button('what', k, (b) => (b.textContent = name), () => (move = k));
for (const a of AVATARS) button('who', a.id, (b) => { b.setAttribute('aria-label', a.name); b.innerHTML = `<img alt="" src="${portrait(a.id)}">`; }, () => (who = a.id));
void play();
