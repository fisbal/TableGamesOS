# Table Games OS

Family games online: up to **10 players** around one table, from any phone, tablet or computer, in **French and English**. No account, nothing to install.

**Play:** https://fisbal.github.io/TableGamesOS/

## Games
1. **Cascade** — race to empty your stock by building four shared ladders from 1 to 12. Star cards are wild. 2–10 players.
2. **Greedy** — push-your-luck dice: keep what scores, roll again or bank. Rule sets: Classic 10,000, Modern Farkle, 5-dice Greed, with target, opening score and hot dice options. 1–10 players.
3. …18 more on the way (one platform, one game module each).

## Features
- Tables with a 5-letter code and an invite link; up to 10 seats; host removes a player, picks options, starts and restarts.
- Live play peer-to-peer (WebRTC). The host's device runs the table; guests reconnect by themselves after a drop or a reload, and a host who reloads gets the table back.
- Table chat on every screen: messages, emoji picker, 8 quick reactions that float over the table, quick phrases that each player reads in their own language.
- French / English everywhere, chosen from the device language and switchable at any time.
- Installable (web app manifest); Android, Windows and Mac apps are built by the hub factory.

## How it is built
| Part | Where |
|---|---|
| Game rules (pure, server-free, unit-tested) | `src/games/<id>/logic.ts` implements `GameModule` (`src/shared/types.ts`) |
| Room authority (join, reconnect, options, chat, turn order) | `src/net/host.ts` (`RoomHost`, runs in the host's browser) |
| Transport | `src/net/peer.ts` (PeerJS data channels; free PeerJS signalling + STUN/TURN) |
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

Cascade is an original game. It is not affiliated with any other card game or its publisher.

By MartinB.
