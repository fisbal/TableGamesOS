// How long a game of Loto lasts: numbers called until each prize, for 2 to 10 players and 1 to 3 cards.
// Run with: node --import tsx scripts/sim-loto.mjs
import { loto } from '../src/games/loto/logic.ts';
import { seeded } from '../src/shared/rng.ts';

for (const cards of [1, 2, 3])
  for (const n of [2, 4, 6, 10]) {
    const at = [0, 0, 0], N = 200;
    for (let g = 0; g < N; g++) {
      const rng = seeded(g * 31 + n + cards);
      let s = loto.setup(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), { cards }, rng);
      while (!loto.result(s)) {
        const who = loto.activePlayers(s)[0];
        s = loto.apply(s, who, loto.bot(s, who, rng), rng).state;
      }
      for (const k of [1, 2, 3]) at[k - 1] += s.wins.find((w) => w.stage === k).after / N;
    }
    console.log(`${cards} cards, ${n} players: line ${at[0].toFixed(0)}, two lines ${at[1].toFixed(0)}, full card ${at[2].toFixed(0)} numbers, about ${((at[2] * 5.5 + 18) / 60).toFixed(1)} min`);
  }
