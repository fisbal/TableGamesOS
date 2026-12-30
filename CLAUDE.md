# Table Games OS: notes for Claude sessions

- Goal (Martin, 2026-12-20): 20 family games, up to 10 players online, FR/EN. One platform, one module per game.
- Same process as Martin's other apps: own repo, GitHub Pages from gh-pages, listed in the hub
  (fisbal/fisbal.github.io `apps.json`, id `tablegamesos`, factory builds Android/Windows/Mac from `dist`).
- Everything centred, and measured (Martin, 2026-12-29: "I always look at it the way that is not centralized"): measure what is painted, not the box around it, as `scripts/tvapp-art.mjs` does.
- Design matters a lot to Martin: MartinB family look (warm ink #0b0a08, gold, Cinzel + Figtree), green felt tables.
  Check every screen on phone, tablet and PC, in French and English, before calling a change done.
- No trademarked games: Cascade has Skip-Bo-like mechanics under its own name, art and rule text. Do the same for
  every future game (no Uno, Monopoly, Scrabble, etc. names or art).
- Multiplayer is host-authoritative peer-to-peer (no server to run). Game logic must stay pure and deterministic
  given the rng, and `view()` must never leak hidden cards.
- Every new game: rule tests with a bot game for 2..10 players, then `scripts/check-play.mjs` style live check.
- Difficulty (Martin, 2026-12-25): every game has a `level` option, always first and always from `src/shared/level.ts`: `robotLevel` (1-3) for
  family games, `puzzleLevel` (easy to expert, explained by the game's own `level.<name>` strings) for solo games. `src/games/level.test.ts`
  plays the levels against each other: a new level must really change who wins.
- A vote can remove a player mid-game (`RoomHost`, `src/net/vote.test.ts`, `scripts/check-vote.mjs`): every family game needs a working
  `onPlayerLeave`, and `stallMs` when long thinking is normal (chess, checkers, Lettra: 5 min; default 90 s).
- One-player games have `solo: true` in both registries: from the home page no lobby, no table code, no network (`src/net/solo.ts`). They
  give `view.solo` (won, key, moves/score) for the records, and are not counted in the 20 family games.
  Live check: `scripts/check-solo.mjs` (DEVICES, GAMES, LANG_UI to run a part).
- Finalo effects live in `src/client/games/finalo/fx.ts` (one particle canvas, waves, signs, shake). In `scripts/check-*.mjs`, clicks on pulsing
  buttons need `force: true`, or Playwright waits forever for them to stand still.
- Trento (`src/client/games/trento/`): moves are shown first and points change when the hit lands (`busy`, `points` in `Board.tsx`).
  A player who goes out gets the 3D exit scene (`src/client/three/exit/exit.ts`, `Bust`); `view.endWait` holds the winners' show until
  it is over, and `botMs` makes the robots wait for it. Live check: `scripts/check-trento.mjs` (ONLY=pc|rounds|gifts|gold|tablet|small|exit; CASES= for some of gold).
  Points are also won (Martin, 2026-12-26: `GAIN` in `logic.ts`), and each new kind of dice before gold brings a surprise gift (points, second throw, ice). Hits count double from
  round 6, triple from round 10 and so on (`FURY`) so that games still end. After a change of numbers: `node --import tsx scripts/sim-trento.mjs` (length, fairness, 2 to 10 players).
  With 3, 5 or 10 heats ("manches", Martin, 2026-12-26; option `rounds`): the last one standing wins the heat, everybody starts again and keeps dice and gifts, the most heats win, a tie
  at the top plays a deciding heat (`endHeat`). The trophy only comes after the last heat, never when somebody falls to 0.
  Golden dice only (Martin, 2026-12-28): the same number three times = a defence or attack gift (`trio`), four = 6 points to take instead of the total (phase `prize`), five = a gift of your choice, six = jackpot
  (15 points, `safe` until the player's next turn). Gifts: `DEFENCE`, `ATTACK` in `logic.ts` (`skip` = a rival misses a turn, Martin's "passe tour", played before rolling). Gifts pile up without limit (Martin, 2026-12-28; counts, read them with `count(p, gift)`) and nothing is used by itself:
  attack gifts by button before the first throw (`boosts`, action `use`), ice, block and mirror are asked for (`ask`: `loss`, `hit`, `die`). "Renvoi du renvoi" (Martin): hits sent back can be sent back again while somebody holds a mirror (`ask.what` = `back`, `reflect`). Every total over 30 has three alike, so a golden attack nearly always brings a gift.
  `power` keeps rising (`FURY`, sooner from the second heat: `FURY_SOON`), or golden tables never end.
  Whatever the table shows after a move must be counted in `SHOW_MS`, or the robots play over it.
- Petits Chevaux (`src/games/chevaux`, `src/client/three/race/`): own 3D board, square with four arms (56 squares) up to 4 players, round with one arm per player
  from 5 to 10. `layout.ts` places everything, `horse.ts` sculpts the horse from code (also on the cup and the cover: `scripts/make-race-cover.mjs`). Big tables have shelters and
  fewer horses, or a 10-player game lasts hours: after a change of rules run `node --import tsx scripts/sim-chevaux.mjs` (N=, GAMES=). What the table shows is timed by the `*_MS` constants in `logic.ts`,
  which the robots wait for. The board alone on the dev server: `/demo/race.html?n=10&h=2`. Live check: `scripts/check-chevaux.mjs` (ONLY=pc|phone|small|tablet).
- Winners' show (`src/client/three/podium/`, `src/client/ui/Podium.tsx`): 3D podium at the end of every game. A new game needs its cup
  (`STYLES` + `TOPPERS` in `trophy.ts`), its words (`trophy.<id>`, `cheer.<id>` in `src/client/i18n/podium.ts`) and points the ranking can
  read (`src/client/ui/ranking.ts`: `view.standings`, or `view.players[].score`).
  Preview page: `npx vite build -c demo/vite.config.ts` (dist-demo/podium.html). Live check: `scripts/check-podium.mjs`; the other
  checks call `skipShow(ctx)` and look for `[data-over]` to know that a game has ended.
  Smooth on a TV stick (Martin, 2026-12-30: "There is a lag at the end when you raise a cup ... On TV"): `rehearse()` in `show.ts` draws the fullest picture behind the dark before the show starts, so nothing is compiled or
  uploaded when the cup goes up, and picks the look for this device (`pace.ts`); `Pace` keeps watching to the end. Anything new on the stage must exist from the start (hidden, never added later; no lamp added or taken away).
  Shadows come from a light copy of each shape (`body/thin.ts`), the pieces of a cup are fused by material (`fuse` in `trophy.ts`). `check-podium.mjs` (pc) fails when something is made during the raise.
- Painted people (Martin chose them on 2026-12-26 after refusing our 3D heads: never go back to those): twenty to choose from (`src/shared/avatars.ts`), on the home page and in
  the lobby. `<Avatar>` finds the face from the seat colour. Pictures in `src/client/ui/people`: `<id>.webp` (cut-out portrait), `.small`, and `.blink .wink .kiss .sad` = only the
  eyes and the mouth, laid over the portrait (`PATCH`, `BADGE` in `src/client/ui/portraits.ts`). In the page: `<Painted>`.
  In 3D scenes (podium, Trento exit, show after a great move) the painted head, made into a real 3D head with the portrait on its front (`src/client/three/body/head.ts`, `heads/<id>.bin`, `scripts/heads3d`; flat heads were refused: "not acting normal"), sits on an android body of our own (Martin, 2026-12-26: "I like android body but
  with the head we have"; never a badge without a body): `Figure` in `src/client/three/body/figure.ts`, `android.ts` (materials; the coloured parts take the colour of the painted clothes), `android.bin` drawn by formulas in
  `scripts/build-android.py` on the skeleton of `art/body/people.bin`. No Mixamo files. The dressed human bodies of 1.0.463 are kept in `art/body` and `scripts/build-body.py`. The round badge is only the fallback on slow devices.
  Look at every face with every expression in the real scenes at phone size (Trento exit, kiss, podium), not only smiling: the sad and kiss faces once kept the folds of the smile and Martin found them in the app.
  They are made in `scripts/paint/` (README there), originals in `art/painted`. An old choice such as `stella-5` still means `stella`; never rename an id.
  After a very good move the player's person shows off (`src/client/ui/Brag.tsx`, 3D in `src/client/three/body/brag.ts`: walk, words, two-finger kiss, then one of five dances from `dance.ts` at random): a new game needs its rule in `src/games/brag.ts`, using only what the whole table
  sees. The host spaces the shows out (`BRAG_GAP_MS`). Preview pages: `PAGE=avatars` or `PAGE=moves npx vite build -c demo/vite.config.ts` (every move of everybody); the 3D scenes on the demo server: `/stand.html?a=rex,luna,gusto`,
  `/leave.html?a=coco`. Live check: `scripts/check-avatars.mjs`.
- Voice (`src/client/voice/`, `src/client/ui/Voice.tsx`): live talking uses direct links only, never the TURN relay (500 MB a month, needed for
  joining); players out of reach use voice messages, which go through the host and are only downloaded on play. A message to a guest must stay
  under 16 KB (`src/net/fit.ts`), or PeerJS drops it. Test switch: localStorage `tgos.voice` = "blocked". Live check: `scripts/check-voice.mjs`.
  The Android app needs `android.microphone` in the hub's `apps.json`.
- Dice (Trento, Greedy): one component, `src/client/ui/Die.tsx`, with pictures ray traced by `scripts/render-dice.py` (Blender; run it again after a
  change of look). They change during a game when a player plays well (`src/shared/dice.ts`): white, coloured, ice, fire, light, gold. Every game
  starts at white, so nobody has a head start. Gold can bring one more die (both games) or a block (Trento, when two players have gold): play then waits in phase `block` for its holder to answer.
  Pace and fairness: `node --import tsx scripts/sim-dice.mjs`. All looks side by side: `/demo/dice.html` on the dev server.
- Lobby: chat and microphone sit in the sticky top bar (`#chat-slot`), never floating over the page. With too few players there is no grey button: the screen
  says what is missing and adds a robot right there. Never leave a big disabled button as the only thing to tap. A host's last options are remembered per game
  (`myOptions` in `src/client/ui/mine.ts`). Live check: `scripts/check-lobby.mjs`.
- Long rows of cards must fit the narrowest phone: use `useFan` (`src/client/games/surpass/Board.tsx`), never a fixed overlap. One row that is too wide shrinks the whole
  page on a phone. The host's line to the signalling server (`src/net/peer.ts`): reconnect it, never destroy it (that cuts the guests), and keep its token (`tgos.line.<code>`), or the
  server refuses the code for 90 s. "Connection lost" shows only when it matters: guests, lobby, or a player away; never against robots. Live check: `scripts/check-line.mjs`.
- Gribouille (drawing and guessing, `src/games/gribouille/`): the first game against the clock. `GameModule.live` (`clock`, `beat`, `relay`, `sync`) lets the host move time on and pass small, frequent
  news (`{t:'live'}`: a line being drawn) without a new picture of the table; its robots move in `beat`, not in `bot`. Everybody plays in their own language: a word is one line of `words.ts`, French and English.
  A drawing is a list of orders (`ink.ts`), painted on a sheet of fixed size (`painter.ts`) so that filling gives the same picture on every device. Robots draw people's drawings from
  Google's "Quick, Draw!" (CC BY 4.0, credited in the rules) and recognise drawings with a small network: `public/ink/`, rebuilt with `scripts/gribouille/` after adding a word with a Quick, Draw! category.
  The network never sees the answer; keep it so. Live check: `scripts/check-gribouille.mjs` (ONLY=trio|robots|small).
- Loto (`src/games/loto/`, `src/client/games/loto/`): traditional 90-number game, no money or bets. Everybody plays at once: the host's device draws at the pace chosen
  (`useCaller` in `Board.tsx`; the first player in `setup` is the host), and waits until the robots have looked at their cards. `activePlayers` lists those who still have to look, then the one
  who draws. Players who shout on the same number share the prize; the next `draw` closes it. Robots differ by how often they miss a number (`EYES`). Bag, barrels and tokens are ray traced by
  `scripts/render-loto.py`; the 90 calls are in `calls.ts`. Length: `node --import tsx scripts/sim-loto.mjs`. Live check: `scripts/check-loto.mjs` (test switch: localStorage `tgos.lotoms`).
  Playable preview against robots: `PAGE=loto npx vite build -c demo/vite.config.ts`.
- Music and effects (Martin, 2026-12-26; all our own, nothing that belongs to somebody else): `src/client/sound/`. `sfx('dice')` and `music('disco')` in `sound.ts`; the notes are written in `scripts/sound/music.py`, the
  effects made in `scripts/sound/effects.py` (run them again after a change; instruments = Fluid R3, MIT). A dance piece starts two beats before the first step and ends on the beat after it: keep `BEAT` and `BEATS` equal in
  `dance.ts` and `music.py`. The shared helpers already sound (`flyTo`, `flyLabel`, `slam(.., sound)`, `rays`, `fountain`, `shake`): in a new game add only what they do not cover, and call `sfx` before any reduced-motion test.
  `GameScreen` rings "your turn", except in games that show the last move first. Everything gets quiet by itself in a voice call (`hush`). Listening page: `PAGE=sounds npx vite build -c demo/vite.config.ts`. Live check: `scripts/check-sound.mjs`
  (`window.heard` = what was played).
  On the TV (Martin, 2026-12-29: "There no effect sound from TV just when avatars danse"): nobody taps on a TV, so `startTvSound` starts the sound by itself. A TV that can be heard says so (`snap.loud`), and the phones surely in front of it (the
  one that runs the table, and every console) leave the sounds of the table to it (`tableOnTv`); the others keep them, they may be at another house, and the sound panel has a switch. A sound that answers the finger of the one who holds the phone needs
  `{ mine: true }`, or `MINE` in `sound.ts`; a sound that everybody should hear must come from the view, not from a tap, or the TV never plays it. Live check: `scripts/check-tvsound.mjs` (ONLY=games|far|blocked, GAMES=).
- Turning the phone: something wider than the page (Trento's and Greedy's dice in the air) at the moment of the turn used to leave the whole page zoomed in, title bar out of sight.
  Keep `minimum-scale=1` in `index.html` and `overflow-x: clip` on `.felt`. Live check, every game: `scripts/check-rotate.mjs` (GAMES=, SIZE=).
- The family TV (Martin, 2026-12-28: "Make it full screen"; phones play, the TV shows the table): `src/client/tv/`. A TV is a watcher in `RoomHost` (`watch`, id `tv_N`): no seat, `view(state, null)`,
  no chat, and it may only send `sync`. `?tv=CODE` = any computer or tablet with a browser; `?tv=app` = the page that the Android app draws on the TV itself (`TvBridge.java` in the hub's Android shell, apps.json
  `android.tv`), fed by the host's phone without the network; a guest's phone opens `?tv=CODE` there. `Shell.tsx` draws the table in a frame of a chosen width and stretches it over the whole screen: the frame asks for
  more room until everything fits, so never use fixed heights in a board. Card and dice tables are enlarged with CSS `zoom` (`ENLARGED` in `Screen.tsx`): `flyTo` counts with it, any new helper that places a copy must too. Every game must work with `me` missing (no hand, no buttons, words that do not speak to the one who holds the cards).
  A TV stick is weak: on the TV nothing may be painted again and again (shadows, filters, `stroke-dashoffset`): only `transform` and `opacity` may move for ever, see the list in `tv.css`; no CSS `mask` on faces (`clip-path` instead: masks killed the emulated TV's graphics); `scripts/measure-tv.mjs` measures the
  work per game, compare before and after. No `min-height` in `dvh` on a board in the TV's frame, or it shrinks for ever (`scripts/check-tvsize.mjs`).
  Card and dice tables sit on the TV as a round table with big faces (`TvTable` in `table.tsx`, `table.css`; the middle of each game in `games.css`); games with a list of players only get bigger faces there. `useTv()` (`on.ts`) = "is
  this the TV?". A window that only a button closes stands still on the TV for ever (Martin, 2026-12-29): `useTvClose(open, close, snap.rev)`. Live check: `scripts/check-tvround.mjs`.
  Live check: `scripts/check-tv.mjs` (GAMES=, N=, SIZE=, SHOW=1; ONLY=app with a stand-in for the Android bridge). A new game: look at it with 2, 4 and 10 players.
- Choosing the game together (Martin, 2026-12-28: "Make all the table game be able to be seen and we could choose game we want to"): `src/client/ui/Shelf.tsx`. Between two games the TV shows every family game (`ShelfGrid` in
  `TvLobby`), the host's tap (`setGame`) lights one up everywhere, guests say what they would like (`wish`, `snap.wishes`). The table, its code and its players stay; robots make room for a smaller game. "Choose another game" is in the
  lobby, at the end of a game and behind the back arrow during one. A cover must fit a box of 250 x 140. Twelve family tiles are 4 x 3 on the TV, the five one-player games a row of their own: one more needs a new count in `tv.css`. Live check: `scripts/check-shelf.mjs`.
- Phone as a gamepad (Martin, 2026-12-28: "play on TV and use our phones to remote like a game pad"; 2026-12-29: a pocket console with a screen, for ALL games, with a round joystick "so you will not need to look at it"): `src/client/pad/`.
  Offered when a TV shows the table (`snap.screens`), in every family game and on the shelf. The game's own board (`.felt`) is the picture on the console's screen: `.is-lcd` lays it over `.pad-glass` and shrinks it with `zoom`
  (`--lcd`, not under `--lcd-min`; below that the screen follows what is pointed at). What a game hides or resizes there is in `pad.css` ("what each game needs"); the TV shows the rest. A finger on that screen works too (drawing in Gribouille).
  The pad presses the board's enabled buttons, so a new button works by itself: give it a `data-testid`, `aria-pressed` for a choice, `data-nopad` if it is not for the pad. Two ways to walk: in `OPEN_GAMES` (nothing secret in the hand) row by
  row, and the TV glows the same `data-testid` / `data-seat` or writes it in `PadBar`; in games with a hand, by what the eye sees (`toward`), and the TV is told NOTHING (keep it so). Things that are not buttons: `data-pad`. `data-pad-start` = where
  OK jumps after taking a card or a letter, `data-pad-field` = the place it is put down, `data-pad-back` = where to go then. `MAIN` = what the green button presses, `FIRST` = where a turn starts. Windows of a board stay on the console's screen.
  How the joystick feels (Martin, 2026-12-29: "too sensible make it normal"): `stick.ts`, rules without a screen, with a test per movement of the thumb; one push = one step. The lag that came "sometimes" was a lost
  Wi-Fi packet: `sendQuick` in `src/net/peer.ts` lets tiny packets follow each message; use it for anything that must arrive at once.
  3D boards of squares give `pad` (`PadSurface`) on their element, and draw `usePoint()`. Live check: `scripts/check-pad.mjs` (GAMES=, SIDE=1, SIZE=, LANG_UI=).
  One-player games at a table (Martin, 2026-12-29): the host plays, guests and the TV look on (`RoomHost`: `alone` = code `SOLO`, the game without a table). On the console they are walked by what the eye sees and the TV shows it (`glow`); `data-pad-free` =
  cards in columns or a heap of tiles, no lines (its value changes when something moved), `data-pad-first` / `-next` = where to point, `data-pad-main` = the green button, `data-pad-tell` = what is picked up, for the TV (`useTold`). Live check: `scripts/check-tvsolo.mjs`.
- iPhones use the website: every new thing must work between Android and iPhone (Martin, 2026-12-29). `scripts/check-iphone.mjs` runs in `iphone.yml` on a Mac (WebKit for Linux has no direct links); ENGINE=chromium tries the script here.
- Old web engines (Martin, 2026-12-29, a stick with Chrome 108: "For this tv it giving issue"; Samsung and LG TVs of 2024 have 108, those of 2023 have 94): write styles for today's browsers as before; on an engine that lacks something `src/client/old.ts`
  reads each style file again and writes it in older words (`color-mix`, `dvh`, `cqw`/`cqh`, `:has()`, `translate:`/`scale:`/`rotate:`), a recent engine never runs it. Tested down to Chrome 94, `index.html` says "too old" below. So: a colour used in `color-mix(in srgb, …)` must be a
  hex, `white`, `black`, `transparent` or a variable that holds one, set in a style file or with React's `style`; anything newer than Chrome 94 that is not in that list (nesting, `@layer`, `@property`, `text-wrap` is harmless…) needs its line there and in `old.test.ts`.
  Live check, an old TV and a recent one at the same table: `ENGINE=108 scripts/check-old.mjs` (105, 94; GAMES=, BOTS=, ONLY=games|show|box); `scripts/old-engine.mjs` fetches the old browser.
- Our TV app (Martin, 2026-12-29: "our own an app ... if TV doesn't show"; he has a Fire TV Stick): `tvapp/`, a tiny Android app without libraries that opens the website's `?tvbox=1` (also `/tv` in any browser). The TV shows its own
  6-digit number (`src/client/tv/Box.tsx`), a phone types it once and sends its table (`src/net/tvbox.ts`; "My TVs": any number of them, Martin has many sticks, several at once, each with the name it has in its own settings); the remote's Back returns to the number. `build.yml` publishes it as `tv.apk` on the website,
  outside the hub's factory, so it never rebuilds the other apps. Its tile on Fire TV's home screen (Martin, 2026-12-29: "full the logo to fit"): Fire TV leaves `android:banner` aside for an app that is not from its store and shows the activity's
  `android:icon`, so that one is the wide picture (`scripts/tvapp-art.mjs`); a stick shows a new tile only after the app was uninstalled. Player cards on the TV: look at them with the longest names (14 letters). Windows opened from inside a card need `createPortal`, or other cards draw over them. Live checks: `scripts/check-box.mjs` (SIZE=, PHONE=), and on an emulated TV `tvapp-test.yml`.
- Lettra, moving letters (Martin, 2026-12-29: "we need to be able to freely move letters"): `src/client/games/lettra/drag.ts` (one finger or the mouse: along the rack at any time, to the board, square to square, back) and
  `order.ts` (the player's order survives every move, new letters go last). Tapping still works, and the console presses the same letters. Nothing in the bar may change size when a letter is placed or a turn ends, or the letters slip
  away under the finger: buttons are greyed or hidden in place, never removed. Live check: `scripts/check-letters.mjs` (ONLY=phone|small|tablet|pc|console; ENGINE=webkit on the Mac of `iphone.yml`).
- Android apps (phone, and the TV) never draw text under 8 CSS pixels, a browser on a computer does: "LETTRE" was cut on Martin's TV (2026-12-29) and looked right in every test. On the TV a pixel of the page is about two of the
  screen, so small text is hit first. Write it large and shrink it with `transform: scale()` (`.lsq-label`). To see it here: Chromium with `--blink-settings=minimumFontSize=8,minimumLogicalFontSize=8` (as in `check-letters.mjs`).
- The controller as an app of its own (Martin, 2026-12-29: "installed remote controller separate from the game but download it from the game"): `/remote/` = the same page and the same code (its small screen is the game's
  own board, so never make a copy), with its own name, icon and manifest: `remotePage` in `vite.config.ts` writes it, `public/remote/` has its files (`scripts/remote-art.mjs`), `REMOTE` in `src/shared/site.ts` says that this page is it.
  `src/client/remote/RemoteHome.tsx` lists the player's TVs and asks each what is on (`watchBoxes`, message `what` in `src/net/tvbox.ts`), and opens a table for a free TV. Kept as an icon by the browser itself (Android: Install; iPhone: Share).
  An iPhone gives the icon a storage of its own: name and TVs are asked again there. A file of the site is found with `siteUrl()`, never with `./`. Live check: `scripts/check-remote.mjs` (LANG_UI=, PHONE=, ENGINE=webkit on a Mac).
- The controller as an Android app (Martin chose it, 2026-12-29: "It needs to work as the one you did internal"): `remoteapp/` (README there), like `tvapp/`: a window of its own on `/remote/`, so no browser setting touches it; `build.yml` publishes
  `remote.apk`. Android is offered this app first (`canApp` in `src/client/remote/native.ts`), an iPhone the icon. Live check on emulated phones: `remoteapp-test.yml` (they often stop by themselves when a table opens: the script says NOT CHECKED).
  With "remove animations" on, `styles.css` must give transitions 0s, not a tiny time, or a script that changes a size and measures it at once reads the old one.
- The controller is a console from its first screen to the last (Martin, 2026-12-29, about the plain page it once had: "I thought it will show it like this"): `src/client/remote/Console.tsx` puts any page on the little screen
  (who plays, my TVs, a number, the icon, connecting, `RemoteLobby`), walked with the joystick. Never a plain page there. Held sideways the screen has the full height and each game its own wide layout (end of `pad.css`: table on the
  left, hand on the right); a new game needs one: look at it with `SIDE=1 SIZE=780x277 scripts/check-pad.mjs` (the size inside his installed app).
- "Desktop site" (Martin's Samsung, in the browser and in the installed icon): the browser lays the page out 980 wide and ignores the viewport. `src/client/desk.ts` then draws the page again in a frame as wide as the phone. In that frame
  use `topWindow` for what belongs to the browser (install, display mode). Live check: `scripts/check-desk.mjs`.
  That browser also zooms in by itself on two quick taps, and keeps the zoom (Martin, 2026-12-29: "The zoom locks"): the frame follows `visualViewport` and looks again twice a second. Playwright cannot show this: `chrome-test.yml`
  (`scripts/check-chrome.mjs`) opens the page in the real Chrome, old and recent, of an emulated phone with "Desktop site" on, and turns it.
- The link to share (Martin, 2026-12-29: "a new link for phones to share build something cool"): `/play/`, an invitation (`play/index.html`, `src/invite/`): a round table with one free seat; tapping it picks the visitor's character, which the
  game then opens with. Signed when a name is given (`?from=Martin&who=rex`: that character sits across the table). With `?t=CODE` (Martin, 2026-12-29: "the link to share the table ... and be able to auto update"; `tableLink`, the gold button of the lobby and the QR code on the TV) it
  asks the name and seats people at that table: `/?t=CODE&sit=1`, read in `App.tsx`. The code to copy stays beside it. "I have the app" ("I have the icon" on an iPhone, where a tapped link never opens a home screen icon) shows the code, a button to copy it and the steps
  (Martin, 2026-12-29: "for those who play with apps phone", "And apple too"). On Android the same link opens the installed app at that table (`src/client/ui/applink.ts`; `LinkBridge.java`, `android.link` in the hub, and
  `/.well-known/assetlinks.json` on the website, which must name the app's signing key), and the button asks for our app by its package (`appLink`), so the controller app never answers. The page renews itself (`keepFresh`, and the small script in its HTML for a saved copy whose files are gone; `scripts/check-fresh.mjs`). Keep it light: no React, no game code. A new game: a line in
  `src/invite/games.ts` (a test compares it with the real names), then `scripts/invite-art.mjs`, which also makes `public/play/table-games-os.jpg`, the picture that messages show with the name and the logo (Martin: "I want the link be called Table games OS with his logo"; a new name
  for the file when it changes, messages keep old pictures) (whole addresses in the `og:` lines). Live check: `scripts/check-invite.mjs` (ONLY=, ENGINE=webkit on a Mac).
- Signs and emoji (Martin, 2026-12-29: "Gifts not showing on TV but phones"): a Fire TV stick with Fire OS 7 is Android 9 inside and has no emoji newer than 2018, it draws an empty box. So: gifts and other signs that matter are our own
  drawings (`src/client/ui/icons.ts`; in a text `<Drawn>`, alone `<Art>`, `slam` and `flyLabel` put them in by themselves), and every other emoji comes from our own small font on a TV or an old phone (`ui/emoji.ts`). A new emoji in the code: run
  `scripts/emoji/build.py`, `emoji.test.ts` tells. On the TV, gifts stand under the name with their number.
- Modest phones and black screens (Martin's Tecno Spark 20, 4 GB, 2026-12-29: trails in the list of games, then black during Cascade). The list once held 57 graphics layers (24 screens of picture memory): on a cover never use
  `backface-visibility`, `preserve-3d`, `will-change` or an SVG noise filter, and write `.game-card:hover` only inside `@media (hover: hover)` (a finger that scrolls counts as hovering). `src/client/light.ts`: 4 GB or less =
  `.is-light` (`light.css`: no endless lights, no blurred glass; `sharp()` for 3D). The page refuses browser translation (`translate="no"`): Chrome moves the words into its own tags and React then fails. `Rescue.tsx` around the app loads the page
  again and returns to the same game; `three/loss.ts` builds a 3D board again when the phone took its graphics away. Live check: `scripts/check-light.mjs`.
- Never locked, and the controller has its owner's seat (Martin, 2026-12-29: "I can't leave the table", "We need to have a reset we are locked"): every screen of the controller has a way out (`Shelf` menu, `RemoteLobby`, "Free this TV", Reset =
  `forgetTables`). A device that is switched off says no goodbye: guests and TVs ask `there` every 5 s, the host answers `here`, 12 s of silence and no answer = gone (`joinRoom`; a host with an older version is never judged by a guest). The TV then shows its number again
  after about a minute (`Box.tsx`). A TV that answers can always be used: its table does not (`err.noRoom`) = the controller opens its own saved table again, or a new one for that TV (`aim` in `App.tsx`); after a game it asks for one press. A controller with the
  name of somebody at the table plays from that seat (`twin` in `src/net/peer.ts`): at once when nobody looks at the other device, else the other device is asked. Both devices must run this version.
  Scanning (`src/client/scan/`): ZXing, the TV's number and table are in its QR code; not inside the hub's Android game app, which has no camera permission. Live checks: `scripts/check-locked.mjs`, `scripts/check-scan.mjs`, and `TWIN=1 scripts/check-pad.mjs`.
  When a game ends the controller stays a console (`onConsole` in `GameScreen.tsx`; the show is on the TV): `scripts/check-remote-end.mjs`.
  A press on the middle of the joystick = OK (`stick.ts`), and OK on the game that is already lit opens it.
- Coming back (Martin, 2026-12-29: "every time you switch to another page of your phone and back your game stuck", "Could we make it stable"): a phone stops a page nobody looks at, and its links die while they still say "open". `joinRoom` in
  `src/net/peer.ts` therefore asks the host at once (`probe`: on return, on a new network, when a move gets no answer) and builds a completely new line without an answer; a move made meanwhile is kept, and only made again on the same board. In
  `hostRoom` the new link of a seat is written down before the old one is closed: the other way round the player who had just come back was marked as gone and never got another picture. `players[].away` = expected back
  (line `expected` under the title bar, only while the table waits for them), `hostAway` = the host's phone shows something else: in a browser the game then stands still, only the Android app goes on. An installed game that opens
  without an address goes back to a table left less than 15 minutes ago. Live check, every game: `scripts/check-return.mjs` (its `phone.kill()` makes links dead without a word; PeerJS reads messages with `addEventListener`, patch both).
  Chrome sometimes fails to answer a call (1 in 100, no error for the caller): `unanswered` calls again after 4 s; use it wherever one device calls another.
