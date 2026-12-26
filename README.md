# Table Games OS

Family games online: up to **10 players** around one table, from any phone, tablet or computer, in **French and English**. No account, nothing to install.

**Play:** https://fisbal.github.io/TableGamesOS/

## Games
**Around the table** (family games, 20 planned)
1. **Surpass** — the platform's own climbing card game. 2–10 players.
2. **Cascade** — race to empty your stock by building four shared ladders from 1 to 12. Star cards are wild. 2–10 players.
3. **Jokero** — rummy with secret missions; Jokers and 2s are wild. First to 3, 5 or 7 missions. 2–10 players.
4. **Finalo** — match the colour or the symbol, doubt a Prism +4, call “Finalo!” before your last card; house rules as options. 2–10 players.
5. **Trento** — six dice and the number 30: fall short and you lose points, go over and you attack; last shield standing. 2–10 players.
6. **Little Horses / Petits Chevaux** — the French classic on a carved 3D board: a 6 to leave the stable, one lap, then the staircase; one arm per player. 2–10 players.
7. **Greedy** — push-your-luck dice: Classic 10,000, Modern Farkle or 5-dice Greed. 1–10 players.
8. **Lettra** — crossword tiles in French or English. 1–4 players.
9. **Chess 3D** and 10. **Checkers 3D** — on a wooden club set. 2 players, or against a robot.

**One player** (start at once, no table code, saved on the device)
1. **Solitaire** — Klondike, 1 or 3 cards; each deal is checked to be winnable unless you choose pure luck.
2. **Mahjong Solo** — tile matching with large tiles, nine board shapes, all dealt so they can be cleared.
3. **Spider** — 1, 2 or 4 suits.
4. **Sudoku** — four levels, one solution each, graded by the reasoning needed; hints explain why.
5. **Wood Blocks** — 9 × 9 with squares, or 8 × 8 with lines only.

## Features
- Tables with a 5-letter code and an invite link; up to 10 seats; host removes a player, picks options, starts and restarts.
- Live play peer-to-peer (WebRTC). The host's device runs the table; guests reconnect by themselves after a drop or a reload, and a host who reloads gets the table back.
- Table chat on every screen: messages, emoji picker, 8 quick reactions that float over the table, quick phrases that each player reads in their own language.
- Voice: live talking around the table (mute, listen only, who is speaking), and voice messages in the chat, up to 30 seconds.
- French / English everywhere, chosen from the device language and switchable at any time.
- Installable (web app manifest); Android, Windows and Mac apps are built by the hub factory.

## How it is built
| Part | Where |
|---|---|
| Game rules (pure, server-free, unit-tested) | `src/games/<id>/logic.ts` implements `GameModule` (`src/shared/types.ts`) |
| Room authority (join, reconnect, options, chat, turn order) | `src/net/host.ts` (`RoomHost`, runs in the host's browser) |
| Transport | `src/net/peer.ts` (PeerJS data channels; free PeerJS signalling + STUN/TURN) |
| Voice | `src/client/voice/`: `live.ts` (direct links between players, never through the relay), `clips.ts` (voice messages, sent through the table); sound format in `src/shared/sound.ts` |
| One-player games (no connection, unfinished games kept) | `src/net/solo.ts`; shared card table, records and tools in `src/client/games/solo/` |
| Screens | `src/client/` (React): Home, Lobby, Game, Chat |
| Strings | `src/client/i18n/{en,fr}.ts` and each game's `strings.ts` |

### Adding a game
1. `src/games/<id>/logic.ts`: `setup`, `apply` (pure), `view` (what one player may see), `activePlayers`, `result`.
2. Register it in `src/games/registry.ts`.
3. `src/client/games/<id>/Board.tsx` + `strings.ts` (EN/FR), then register in `src/client/games/registry.tsx` and `strings.ts`.
4. Tests next to the logic (`*.test.ts`), including a bot game for every player count.

## Commands
- `npm install`, then `npm run dev` and open the address it prints (uses the public PeerJS server).
- `npm test` — rule and room tests.
- Live 3-device check: `node scripts/peer-server.mjs`, then serve the app built with
  `VITE_PEER_HOST=127.0.0.1 VITE_PEER_PORT=9000 VITE_PEER_PATH=/tgos VITE_PEER_SECURE=false`
  and run `node scripts/check-play.mjs` (screenshots in `screens/`).
- Every push to `main` runs all checks and publishes to GitHub Pages (`gh-pages`), see `.github/workflows/build.yml`.

Cascade, Jokero, Finalo and Trento have their own names, art and rule text. They are not affiliated with any other card game or its publisher.

By MartinB.

## Credits

- Robot of the winners’ show and of the twenty androids: "X Bot" from mixamo.com, as shipped with the three.js examples (lighter version: idle, walk and run animations).
- Human faces, skins, eyebrows, irises and ready-made haircuts: [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html), CC0; reshaped and packed by `scripts/build-heads.py`.
