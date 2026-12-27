/** All the music (with the people it belongs to) and every effect, to listen to on a phone: PAGE=sounds npx vite build -c demo/vite.config.ts */
import { AVATARS, avatarDef } from '../src/shared/avatars';
import { portrait } from '../src/client/ui/portraits';
import { bragSound } from '../src/client/ui/Brag';
import { score } from '../src/client/ui/Podium';
import { music, setSound, sfx, startSound, stopMusic } from '../src/client/sound/sound';
import { Brag } from '../src/client/three/body/brag';
import type { DanceName } from '../src/client/three/body/dance';
import { Exit } from '../src/client/three/exit/exit';
import { Show } from '../src/client/three/podium/show';

const MOVES: [string, string][] = [['shake', 'Shake'], ['twist', 'Twist'], ['disco', 'Disco'], ['robot', 'Robot'], ['salsa', 'Salsa'], ['podium', 'Podium'], ['exit', 'Trento exit']];
const EFFECTS: [string, [string, string][]][] = [
  ['Dice', [['dice', 'Throw six dice'], ['die', 'One die'], ['pick', 'Choose a die']]],
  ['Cards', [['card', 'Play a card'], ['flip', 'Draw a card'], ['deal', 'Deal'], ['eclipse', 'Eclipse (Surpass)'], ['slam', '+4 (Finalo)']]],
  ['Trento', [['fire', 'Fire flies'], ['hit', 'Hit'], ['shield', 'Shield'], ['ice', 'Ice'], ['gift', 'Gift'], ['fury', 'Double hits'], ['shine', 'Better dice'], ['gain', 'Points won'], ['bad', 'Points lost']]],
  ['Boards', [['wood', 'Chess piece'], ['take', 'Piece taken'], ['hoof', 'Horse steps'], ['fall', 'Back to the stable'], ['tile', 'Letter tile'], ['match', 'Pair (Mahjong)'], ['clear3', 'Three lines (Blocks)'], ['barrel', 'Loto barrel'], ['token', 'Loto token'], ['pencil', 'Pencil']]],
  ['Moments', [['great', 'Great move'], ['good', 'Good answer'], ['pop', 'Confetti'], ['kiss', 'Kiss'], ['stars', 'Stars'], ['snap', 'Finger snap'], ['turn', 'Your turn'], ['chat', 'New message'], ['join', 'Player joins'], ['gong', 'Round over'], ['no', 'Not allowed']]],
];
const $ = (id: string) => document.getElementById(id)!;
const stage = $('stage'), say = $('say');
let move = 'shake', who = 'coco', turn = 0;
let now: { dispose(): void } | null = null, box: HTMLElement | null = null;

async function play() {
  const mine = ++turn;
  document.getElementById('go')?.remove();
  now?.dispose();
  box?.remove();
  now = null;
  stopMusic();
  const h = (box = document.createElement('div'));
  stage.prepend(h);
  say.textContent = 'Loading…';
  for (const b of document.querySelectorAll<HTMLButtonElement>('nav button')) b.setAttribute('aria-pressed', String(b.dataset.k === move || b.dataset.k === who));
  const again = (ms: number) => mine === turn && setTimeout(() => mine === turn && play(), ms);
  const others = AVATARS.filter((a) => a.id !== who), at = AVATARS.findIndex((a) => a.id === who);
  const team = [who, others[(at + 4) % others.length]!.id, others[(at + 9) % others.length]!.id];
  let s: { dispose(): void };
  if (move === 'podium')
    s = await Show.create(h, { gameId: 'surpass', players: team.map((a, i) => ({ name: avatarDef(a)!.name, place: i + 1, color: '#e8b64a', avatar: a })), focus: 0, still: false, words: { over: 'Champion', plate: ['Surpass', '2026'] }, onBeat: (b) => mine === turn && score(b, b.k === 'medal' ? b.i + 1 : 1) });
  else if (move === 'exit') {
    s = await Exit.create(h, { color: '#e8b64a', avatar: who, face: 5, onDone: () => again(900) });
    if (mine === turn) music('leave');
  } else {
    const sound = bragSound(move as DanceName);
    const b = await Brag.create(h, { avatar: who, from: 1, dance: move as DanceName, onBeat: (k) => {
      if (mine !== turn) return;
      if (k === 'kiss') sound.kiss(b.beats.party - b.beats.kiss, b.beats.fling - b.beats.kiss);
      if (k === 'party') sound.party();
      if (k === 'gone') again(1600);
    } });
    if (mine === turn) sound.walk(b.beats.say);
    s = b;
  }
  if (mine !== turn) return s.dispose();
  now = s;
  say.textContent = `${avatarDef(who)!.name} · ${MOVES.find(([k]) => k === move)![1]}`;
}
const button = (nav: string, k: string, fill: (b: HTMLButtonElement) => void, set: () => void) => {
  const b = document.createElement('button');
  b.dataset.k = k;
  fill(b);
  b.onclick = () => { set(); void play(); };
  $(nav).append(b);
};
for (const [k, name] of MOVES) button('what', k, (b) => (b.textContent = name), () => (move = k));
for (const a of AVATARS) button('who', a.id, (b) => { b.setAttribute('aria-label', a.name); b.innerHTML = `<img alt="" src="${portrait(a.id)}">`; }, () => (who = a.id));
for (const [title, list] of EFFECTS) {
  const h = document.createElement('h2'), row = document.createElement('div');
  h.textContent = title;
  for (const [k, name] of list) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      // a horse is heard walking
      if (k === 'hoof') for (let i = 0; i < 5; i++) sfx(k, { wait: i * 190 });
      else sfx(k);
      b.classList.add('hit');
      setTimeout(() => b.classList.remove('hit'), 220);
    };
    row.append(b);
  }
  $('fx').append(h, row);
}
startSound();
setSound({ on: true, music: true, fx: true });
$('go').onclick = () => void play();
