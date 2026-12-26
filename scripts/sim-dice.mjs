// How fast the dice change, and what the extra die of golden dice is worth: robots play many games.
// Run with: node --import tsx scripts/sim-dice.mjs [games]
import * as T from '../src/games/trento/logic.ts';
import * as G from '../src/games/greedy/logic.ts';
import { tierOf } from '../src/shared/dice.ts';

const N = Number(process.argv[2] || 300);
const rngOf = (a) => () => ((a = (a + 0x6d2b79f5) | 0), (a = Math.imul(a ^ (a >>> 15), a | 1)), (a ^= a + Math.imul(a ^ (a >>> 7), a | 61)), ((a ^ (a >>> 14)) >>> 0) / 4294967296);
function play(game, n, options, seed, tweak) {
  const rng = rngOf(seed * 7919 + 13);
  let s = game.setup(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'p' + i })), options, rng);
  tweak?.(s);
  let moves = 0;
  while (!game.result(s) && moves < 20000) {
    const id = game.activePlayers(s)[0];
    const r = game.apply(s, id, game.bot(s, id, rng), rng);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    moves++;
  }
  return { s, moves, winners: game.result(s).winners };
}
for (const [name, game, steps, sizes, options] of [
  ['trento', T.trento, T.STEPS, [2, 4, 10], { level: 2 }],
  ['trento 5 rounds', T.trento, T.STEPS, [4], { level: 2, rounds: 5 }],
  ['greedy 10,000', G.greedy, G.stepsFor(10000), [2, 4], { level: 2 }],
  ['greedy farkle 3,000', G.greedy, G.stepsFor(3000), [2, 4], { level: 2, variant: 'modern', target: 3000 }],
])
  for (const n of sizes) {
    const win = [0, 0, 0, 0, 0, 0], all = [0, 0, 0, 0, 0, 0];
    let stars = 0, head = 0;
    for (let i = 0; i < N; i++) {
      const g = play(game, n, options, i);
      for (const p of g.s.players) {
        all[tierOf(p.stars, steps)]++;
        if (g.winners[0] === p.id) win[tierOf(p.stars, steps)]++, (stars += p.stars);
      }
      // one player has golden dice from the start: how often do they win?
      const id = 'p' + (i % n);
      if (play(game, n, options, i + 5000, (s) => (s.players.find((p) => p.id === id).stars = 99)).winners[0] === id) head++;
    }
    const pc = (a, t) => a.map((x) => Math.round((100 * x) / t) + '%').join(' ');
    console.log(`${name}, ${n} players: winner ends on white..gold ${pc(win, N)} (${(stars / N).toFixed(1)} stars) | everybody ${pc(all, N * n)} | golden from the start wins ${Math.round((100 * head) / N)}% (fair: ${Math.round(100 / n)}%)`);
  }
