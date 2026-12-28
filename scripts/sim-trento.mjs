// Trento in numbers: length of a game, points won and lost, gifts, and whether the first player has an edge. Robots play many games.
// Run with: node --import tsx scripts/sim-trento.mjs [games]
import { trento, STEPS } from '../src/games/trento/logic.ts';
import { tierOf } from '../src/shared/dice.ts';

const N = Number(process.argv[2] || 200);
const rngOf = (a) => () => ((a = (a + 0x6d2b79f5) | 0), (a = Math.imul(a ^ (a >>> 15), a | 1)), (a ^= a + Math.imul(a ^ (a >>> 7), a | 61)), ((a ^ (a >>> 14)) >>> 0) / 4294967296);
for (const options of [{}, { rounds: 5 }, { rounds: 10 }, { rounds: 5, start: 20 }, { start: 20 }, { start: 50 }])
  for (const n of options.rounds ? [2, 3, 4, 6, 8, 10] : options.start ? [2, 4] : [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    let first = 0, ties = 0;
    const sum = { moves: 0, turns: 0, ms: 0, even: 0, six: 0, straight: 0, out: 0, gift: 0, gifts: 0, saved: 0, lost: 0, dealt: 0, over: 0, tier: 0, gold: 0, four: 0, take: 0, trio: 0, five: 0, jackpot: 0, bounce: 0, missed: 0 };
    const lengths = [];
    for (let g = 0; g < N; g++) {
      const rng = rngOf(g * 7919 + n);
      let s = trento.setup(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '' })), { level: Number(process.env.LEVEL || 2), ...options }, rng);
      const opener = s.players[s.first].id;
      let moves = 0, top = 0;
      while (!s.winner && moves < 20000) {
        const id = trento.activePlayers(s)[0];
        const before = s.turn;
        const start = s.phase === 'start' && !s.winner;
        if (start) sum.gold += tierOf(s.players[s.turn].stars, STEPS) === 5;
        s = trento.apply(s, id, trento.bot(s, id, rng), rng).state;
        moves++;
        sum.ms += trento.botMs(s);
        if (s.turn !== before || s.ev.some((e) => e.k === 'heat')) sum.turns++;
        for (const e of s.ev) {
          if (e.k === 'gain') e.why === 'four' ? sum.take++ : sum[e.why]++;
          if (e.k === 'set') sum[{ 3: 'trio', 4: 'four', 5: 'five' }[e.n]]++;
          if (e.k === 'bounce') sum.bounce++;
          if (e.k === 'missed') sum.missed++;
          if (e.k === 'gift') sum.gifts++, (sum.gift += e.what === 'points');
          if (e.k === 'under') (sum.lost += e.lost), (sum.saved += !!e.saved);
          if (e.k === 'strike') sum.dealt += e.dealt;
        }
        top = Math.max(top, ...s.players.map((p) => p.points));
      }
      lengths.push(moves);
      sum.moves += moves;
      sum.over += top;
      sum.tier += s.players.reduce((a, p) => a + tierOf(p.stars, STEPS), 0) / n;
      if (s.winner.includes(opener)) first++;
      if (s.winner.length > 1) ties++;
    }
    const per = (k) => (sum[k] / N).toFixed(1);
    lengths.sort((a, b) => a - b);
    console.log(`${JSON.stringify(options)} ${n} players: ${per('moves')} moves (longest 5%: ${lengths[Math.floor(N * 0.95)]}+), ${(sum.ms / N / 60000).toFixed(1)} min of robot time, ${(sum.turns / N / n).toFixed(1)} turns each | per game: exactly 30 ${per('even')}, six ${per('six')}, straight ${per('straight')}, knock-outs ${per('out')}, gifts ${per('gifts')} (${per('gift')} points), saved ${per('saved')} | golden turns ${per('gold')}: three ${per('trio')}, four ${per('four')} (taken ${per('take')}), five ${per('five')}, jackpot ${per('jackpot')}, bounced ${per('bounce')}, turns missed ${per('missed')} | lost ${per('lost')} hit ${per('dealt')} | highest ${per('over')} | dice level ${per('tier')} | opener wins ${Math.round((100 * first) / N)}% (fair ${Math.round(100 / n)}%), ties ${Math.round((100 * ties) / N)}%`);
  }
