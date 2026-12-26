// How long a game of Petits Chevaux lasts and how fair it is, for 2 to 10 players.
// Run with: node --import tsx scripts/sim-chevaux.mjs
import { chevaux, maxHorses } from '../src/games/chevaux/logic.ts';
import { seeded } from '../src/shared/rng.ts';

const GAMES = Number(process.env.GAMES || 60);
for (const pace of ['classic', 'quick'])
  for (const horses of [1, 2, 3, 4])
    for (const n of (process.env.N || '2,4,5,6,8,10').split(',').map(Number)) {
      if (horses > maxHorses(n)) continue;
      const mins = [], wins = Array(n).fill(0);
      let stuck = 0, rolls = 0, hits = 0, choices = 0;
      for (let g = 0; g < GAMES; g++) {
        const rng = seeded(g * 131 + n);
        let s = chevaux.setup(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '' })), { pace, horses, level: 2 }, rng), ms = 0;
        const first = s.turn;
        while (!s.winner) {
          const id = s.players[s.turn].id;
          const r = chevaux.apply(s, id, chevaux.bot(s, id, rng), rng);
          s = r.state;
          ms += chevaux.botMs(s);
          for (const e of s.ev) { if (e.k === 'roll') rolls++; if (e.k === 'stuck') stuck++; if (e.k === 'hit') hits++; }
          if (s.phase === 'move') choices++;
        }
        mins.push(ms / 60000);
        wins[(s.players.findIndex((p) => p.id === s.winner) - first + n) % n]++;
      }
      mins.sort((a, b) => a - b);
      const q = (k) => mins[Math.floor(mins.length * k)].toFixed(0);
      console.log(pace.padEnd(8), `${horses} horses ${String(n).padStart(2)} players · minutes ${q(0.1)}/${q(0.5)}/${q(0.9)} · stuck ${((stuck / rolls) * 100).toFixed(0)}% · choices ${((choices / rolls) * 100).toFixed(0)}% · hits ${(hits / GAMES).toFixed(1)} · turns ${(rolls / GAMES / n).toFixed(0)} each · wins by seat ${wins.map((w) => ((w / GAMES) * 100).toFixed(0)).join(' ')}`);
    }
