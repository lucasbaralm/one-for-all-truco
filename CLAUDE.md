@AGENTS.md

# Implementing games in this repo

Notes for adding or changing a game. The README has the player-facing rules; this is how the code is put together.

## Stack and commands

- Next.js 16 (App Router; read `node_modules/next/dist/docs/` before using a Next API), React 19, Tailwind v4, framer-motion, lucide-react.
- Room servers: PartyServer on Cloudflare Workers + Durable Objects, all games in ONE Worker (`worker/index.ts`, `wrangler.jsonc`).
  Supabase is only for login (token checked by the room server) and the `match_history` table.
- `npm run dev` (Next :3000) · `npm run party:dev` (rooms :1999) · `npm test` (vitest, all unit and room tests) ·
  `npx tsc --noEmit -p .` (browser types) · `npm run typecheck:worker` (Worker types) · `npm run e2e` (real stack, see Testing).

## The mold every room game follows

Pure rules, then a controller, then a thin room server, then the screens. Fodinha is the odd one out (see below).

| Layer | Where | What it does |
| --- | --- | --- |
| Rules | `src/lib/<game>/engine.ts` | Pure functions `(state, ...) => state` (or `{ok,state}` / `{ok:false,error}`). Lobby, start, every move, `toView(state, viewerId)` (what one person may see). A `<GAME>_VERSION` constant in the state lets the room drop an incompatible saved state. |
| Timings | `src/lib/<game>/timing.ts` | Every delay in one object (`TIMING`). |
| Controller | `src/lib/<game>/controller.ts` | Permissions (host, turn, seat), dispatch of client messages, timers for what happens on its own (bots, countdowns, round end). Injected `rng`, `now`, `setTimer`/`clearTimer` and `speed` (divides the clock: `clock() = now() * speed`). Must not commit when nothing changed. `setPaused(false)` refreshes deadlines after an empty room. |
| Protocol | `src/lib/<game>/protocol.ts` | `<Game>ClientMessage` / `<Game>ServerMessage` unions and `<GAME>_ERROR_LABEL` (error code to Portuguese text). |
| History feed | `src/lib/<game>/feed.ts` | `diff<Game>(prev, next, {me})` turns two views into feed lines (pure, tested). |
| Texts | `summary.ts`, `labels.ts` | End-of-game rows and chips (`resultLabel`, `standingLine`, `myChips`), names. |
| Room server | `party/<game>.ts` | `class <Game>Room extends GameRoom<State>`: `createController` (reads `<GAME>_SPEED`), `perViewer()`, `stateMessage(state, viewer)` (`toView` + server clock), `isLobby`, `isGameOver`, `findPlayer`, `markHumansDisconnected` (version check, then everyone disconnected), `historyPrefix()`, `historyRow()`. |
| Session hook | `src/components/<game>/use<Game>Session.ts` | Wraps `usePartyRoom` (token, join, close codes), keeps the view, diffs the feed, estimates server time (offset + rate) for countdowns. |
| Screens | `src/components/<game>/` | `<Game>Room.tsx` (connect, kicked, `ConnectionProblem`), `<Game>LobbyRoom.tsx`, `<Game>Game.tsx`, rules dialog, `sfx.ts`, `<game>.css`. |
| Routes | `src/app/lobby/<game>/page.tsx`, `src/app/<game>/[roomId]/page.tsx` | Game page (create room, join by code, rules, `<MatchHistory game="<game>">`) and the match. |

`party/game-room.ts` (`GameRoom<S>`) already handles: Supabase token auth (close 4001 refused, 4002 Supabase unreachable),
the verified name as identity, lobby grace (15 s), "disconnected" mid game, several tabs of one player, pausing an empty room,
storage persistence and restore, kicking, reactions, WebRTC signal relay (`supportsCall()`), and writing `match_history` with
the server key and `room_id = historyPrefix() + roomCode`. With `perViewer()` true it sends one message per connection
(`stateMessage(state, viewerId)`); viewer `null` = someone only watching.

### The room kit (use it for a new game)

The ten newest games share everything that is not the game itself; a new one should start from here instead of copying an older game:

- `src/lib/roomkit/`: `seats.ts` (seats, host, bots, the `SeatMessage` protocol, `?bots=&level=`), `controller.ts` (`SeatController`: host permissions,
  pause, game clock, timers; a game implements `start`, `play`, `toLobby`, `schedule`), `feed.ts` (`diffWith`). Rabisco, Conchavo, Memória and Damas
  were written before `SeatController` and have controllers of their own, with the same messages.
- `party/seat-room.ts` (`SeatRoom`): `GameRoom` for a state with `version`, `phase` and `players`; a game's room is its controller, `toView` and the
  history row. `party/seat-room.test.ts` runs the same contract against every one of them: add yours to `ROOMS`.
- `src/components/roomkit/`: `useSeatSession`, `WithUser` + `RoomScreens` (login, connecting, kicked, changing game), `SeatLobby` + `Choice`, `GameFrame`
  (header, status, reactions, rules, leaving, end panel; the table goes inside `.kit-stage`, a size container named `kit`), `TimeBar`, `useEventSounds`,
  `GameLobbyPage`. A draw is `winnerId: null` with `MatchEnd.headline`, and `"Empate"` (`DRAW`) as the winner's name in the history. When a pair wins together, set `MatchEnd.won` (Sinuca).

### Between rooms: changing game and the room list

- `src/lib/games.ts` is the catalog of games (label, `party`, route, seats, color, emoji) used by both features; `games.test.ts` checks the
  seats against each engine. It must stay light: the menu loads it, so never import an engine there.
- **Changing game** (`party/room-link.ts`, `RoomLink`, used by `GameRoom` and by Fodinha): `change_game` from the host, in any phase, makes the room
  call `receiveGroup` on a room of the other game (RPC between Durable Objects, `sendGroup` in `worker/adapter.ts`), which seats the group with
  the host first and gives them 30 s to arrive. Then the old room broadcasts `moved {game, room, by}` and forgets its own state. It keeps
  answering `moved` to anyone who connects for 6 h (`MOVED_TTL_MS`), unless a group comes back to it. A target with people in it, or with a
  match saved, refuses the group and another code is tried. On the client `usePartyRoom` follows `moved` by itself (`router.replace`).
- `RoomSwitch` (`src/components/rooms/`) wraps the content of each `<Game>Room.tsx`; `ChangeGameButton` (lobby, header) shows only for
  the host, and `GameOverPanel` already includes it. `RoomTitle` in the match header keeps the room code readable on phones.
- **Room list**: a room calls `report()` after anything that changes who is there or the phase (`GameRoom` does it), `RoomLink` drops the repeats
  and sends a heartbeat every 60 s; `RoomDirectory` (`party/directory.ts`) lives in memory in ONE `Directory` object and serves `GET /rooms` to
  whoever has a valid login. Nothing about the match may go into `RoomEntry` (a test checks its keys).
- `usePartyRoom` also asks for a seat when one frees up in the lobby and I am only watching (`freeSeatKey` in `roomRules.ts`), until `leave` is sent. A join that gets
  no answer in 5 s (`joinWasLost`: a lobby with a free seat, without me and without an error) makes it connect again, up to 3 times.

### Secrets

Anything a player must not see (hands, secret word, secret character, flipped cards, other people's answers, the deck) never
leaves the server: it is cut in `toView(state, viewerId)` and checked by a room test that reads the raw messages of the other
player and of a spectator. Reveal it in `toView` only when the phase allows (round end, game over).

### Adding a new game (checklist)

1. `src/lib/<game>/` engine, timing, controller, protocol, feed, summary + their tests.
2. `party/<game>.ts` + `party/<game>.test.ts` (use `makeHarness` and `stubSupabase` from `party/test-utils.ts`; token `user:<name>`).
3. `worker/index.ts`: import and `export const <Binding> = partyServer(<Game>Room, "<game>")`. `worker/env.d.ts`: the binding and `<GAME>_SPEED`.
4. `wrangler.jsonc`: a binding (its NAME is the URL segment `/parties/<binding lowercased>/<room>`, the client's `party:`)
   and a NEW migration tag listing the class. Never edit an existing tag. Used: v1 Main/Ludo/Dobble/Uno/Forca, v2 Mimica,
   v3 Monopoly/Banco, v4 Domino/Adedonha, v5 Cara, v6 Directory (the room list), v7 Rabisco/Conchavo/Memoria/Damas/Minas/Vinteum/Botao/Sinuca/Minigolfe/Trivia. Next game: v8.
5. `src/lib/matchHistory.ts`: add to `Game`, `HISTORY_PREFIX` (`"<GAME>:"`) and `describeResult`; `src/components/lobby/MatchHistory.tsx`:
   a `BADGE`; cases in `src/lib/matchHistory.test.ts`. `src/lib/games.ts`: its entry in `GAMES` (then `room-link.test.ts` covers moving to and from it).
   In the screens: `<RoomSwitch>` around the content of `<Game>Room.tsx`, `<ChangeGameButton>` in the lobby and in the match header.
6. Menu card in `src/app/lobby/page.tsx` (`GameCard` with an art component, accent color, chips, animation delay). The grid is
   6 columns on `lg` with each card spanning 2; keep the last row centered with `lg:col-start-*`.
7. E2E: `e2e/suites/<game>.cjs`, register it in `e2e/run.cjs` (`SUITES` and the header), pass `<GAME>_SPEED` in `e2e/kit.cjs`
   (`startStack`) and warm the routes there, bump the game count in `e2e/suites/menu.cjs`.
8. README: title, game table, a section, speed knobs, E2E table, migration note. Then update this file.

## Each game

- **Fodinha** (`party/server.ts`, binding `Main`, `/game/[sala]`, `src/lib/game/`, `src/components/game/`): the first game, NOT on `GameRoom`;
  its own `RoomHandler` with a state machine (`state-machine.ts`), rules (`rules.ts`) and `view.ts` (`fodinhaView`: only your own
  cards, except the blind one card round, where it is the opposite). Test mode bots are players whose id has a fixed prefix and no
  connection. The waiting room (`src/lib/game/lobby.ts`: seats, order, host) is on the server next to the match, sent as `lobby` messages;
  `useFodinhaSession` holds the one connection, `RoomManager` draws the waiting room and `GameBoard` subscribes to the match. After a match any
  player can start the next one, with whoever is connected. History rows have NO prefix.
- **Ludo** (`ludo`): bots (`?bots=3&level=hard&color=red`), `board.ts` geometry (SVG), `trail.ts` (last move path), 3D die. Public state.
- **Dobble** (`dobble`): `cards.ts` builds the 55 card deck from a projective plane of order 7 (any two cards share one symbol);
  modes Torre/Poço; the deck never leaves the server; each click carries the round number so a late click doesn't count; reaction
  time is measured on the server.
- **Uno** (`uno`): `perViewer` hands (others only get counts), bots, the server checks the +4 rule, catching a forgotten UNO.
- **Forca** (`forca`): no bots; a person types the word, which only exists on the server (`perViewer`), 40 s per move with an
  automatic guess, `words.ts` normalization (accents, phrases).
- **Mímica Love Songs** (`mimica`): `perViewer` (the card only to the actor), `songs.ts` catalog of 600 (header says how it was curated),
  `titles.ts` fuzzy matching (one typo, never another song's title), WebRTC mesh call (`src/lib/call/`, `src/components/call/`,
  `supportsCall()`), TURN credentials from `POST /api/turn`. E2E needs a `.y4m` fake camera.
- **Monopoly / Banco Imobiliário** (`monopoly` + `banco`, both in `party/monopoly.ts`): ONE engine (`src/lib/monopoly/`) and two editions as
  data (`editions/`), two bindings and prefixes. `actionsFor(state, id)` drives both the screen and the bots; `engine.fuzz.test.ts` checks
  invariants over thousands of random actions; `geometry.ts` maps the 40 squares; a dropped player becomes a bot. `monopoly.css`
  makes the board the largest square that fits.
- **Dominó** (`domino`): pairs with 4 (host arranges seats), boneyard with 2 or 3, automatic passes, bots (easy/medium/hard),
  `perViewer` hands; `chainLayout.ts` lays the snake of tiles (pure, tested never to overlap or leave the table).
- **Adedonha** (`adedonha`): no bots, 2 to 10; `categories.ts`; answers are `perViewer` while writing and saved as the person types (a
  reload loses nothing); after STOP the server accepts answers for a 1.5 s network grace window (not sped up by `ADEDONHA_SPEED`);
  majority "não vale" voting.
- **Cara a Cara** (`cara`): 2 players, best of 1/3/5, guess mode `single` (a miss loses the round) or `free` (a miss passes the turn,
  is logged as a `"miss"` entry in `questions` and flips that card for the guesser), `yesAgain` (a Sim keeps the turn with the asker),
  one test bot the host can seat (`bot:1`, `bot.ts`: random answers, random
  questions from `QUESTION_IDEAS`, a random guess after 3 questions; the controller plays it after `TIMING.BOT_THINK_*`; never host,
  always ready, kept connected on restore, its matches stay out of the history). Decks in `src/lib/cara/catalog.ts`: Pokémon (30 of 1025 per round,
  names/types in `pokemonData.ts` generated by `scripts/build-cara-pokemon.mjs`), Anime (86 characters of 7 series) and four one-series
  decks listed in `src/lib/cara/decks/` (JoJo 121, Hora de Aventura 197, Arcane 57, X-Men 150), where `series` is a group (part, Fionna
  e Cake, city, hero or villain) shown as the card's badge. Ids are unique across decks (`characterOf` has one index). A new deck: a
  `DeckId`, its entries, `DECK_LABEL`/`DECK_BLURB`/`DECK_FACES`/`QUESTION_IDEAS`, its groups in `SERIES`, its pictures; the server
  checks deck ids with `isDeck`, so the Worker must be deployed before the screens offer it. All pictures are local WebP files in
  `public/cara/<deck>/` built by `scripts/build-cara-images.mjs` (anime sources listed there, the other decks' in
  `scripts/cara-sources/<deck>.json`: wiki path, cache key, width, focus, zoom); nothing is loaded from other sites, and the E2E suite
  checks it. Secret character and flipped cards are `perViewer`; the other side only gets a
  count of cards still up; secrets revealed at round end. No turn timer: after 60 s away the other player can claim a walkover. Questions
  and answers happen in the game (typed question, Sim/Não/Não sei buttons), so no call is needed; players who do talk (a call, side by
  side) can skip typing: `passAloud` lets either one pass the asker's turn, with a `seen` question count so two taps pass only once. The board grid picks 10x3, 6x5, 5x6 or
  3x10 from its container's aspect (`cara.css`). Two E2E suites: `cara` (the main flows) and
  `cara-edge` (join by code, kick, leave, watchers, reloads, simultaneous taps, repeated guess, Back button, rematch).
- **Memória** (`memoria`): `board` and the bots' `memory` never leave the server (`toView` sends `faces`, null = down); `chooseFlip` may only
  match positions in its memory. `settle` closes the two open cards after `MISS_MS`/`PAIR_MS`. `components/memoria/layout.ts` picks the columns
  (pure, tested); `azulejos.ts` holds the 24 tiles as data. `Cards.tsx` drops a face from the DOM once the card has turned back. Deck and size
  also come from `?deck=&pairs=`.
- **Campo Minado** (`minas`): one `mines` layout, and per player `open`/`flags`; `toView` sends only my `squares` (a string, one letter per
  square: `0-8 ? f x`, plus `m w` at the end) and everybody's percent, so mines never leave the server before the end. `layout.ts` (pure) sizes
  the squares and decides what a tap means (`tapOn`). Bots cheat by design (they know the safe squares; the level sets pace and slips), and
  `nextBot` keeps their pace across other people's moves. Setup also comes from `?field=`.
- **Damas** (`damas`): public state, but `toView` sends `moves` only to whoever has the turn. `board.ts` has the rules (squares 0..63, majority
  law), `steps.ts` turns legal moves into touches (next landing, ambiguous routes) and keeps each piece's identity, and `useBoard.ts` replays
  the rival's move hop by hop. A move is sent only when whole. `awaySince` restarts when the room is restored.
- **Conchavo** (`conchavo`): steps `action`, `react`, `block`, `lose`, `ransom`, `swap`; replies carry `stepNo`, so a late click is refused, and
  a pass while others still think keeps the same step and clock. `ACTIONS` in `cards.ts` drives rules, screen and bots; bots only use their own
  hand, face up cards and their own peeks (tested by shuffling the rest). `toView` never says whether a claim is true.
  `components/conchavo/table.ts` (pure, tested) holds what the screen says; the reveal covers rivals and scene, never the decision panel.
- **Vinte e Um** (`vinteum`): toy chips only, 100 per match. Everybody acts at once, so the controller keeps one due time per bot or dropped
  player. Public state except the house's second card and the deck (`toView`). The server settles a round in one step; `useHouseReveal` opens the
  house's cards on the server clock and holds results, chips and feed lines until the last one. `testkit.ts` deals fixed hands for tests. Rounds
  also come from `?rounds=`.
- **Futebol de Botão** (`botao`): only the flick travels. The server runs `physics.ts` (fixed step, only + - * / and sqrt, so every machine
  agrees) and each screen replays it from `replay.from` (`film.ts`, `usePlayback.ts`), then settles on `table`; nothing on screen may reveal the
  result before the film ends. `settle` keeps the ball off the border and buttons out of the keepers. `aim.ts` maps screen to pitch for both
  sides, lying or standing (pure, tested). `Pitch.tsx` moves the pieces without React. Goals also come from `?goals=`.
- **Rabisco** (`rabisco`): no bots, 2 to 10. The drawing is NOT in the state: `ink` (one pen movement, relayed to all but its sender) and
  `canvas` (everything: on connect, on a new turn, or to a drawer whose ink was refused), saved under the storage key `drawing` at most once a
  second. `ink.ts` `applyInk` runs on both sides. `components/rabisco/sketch.ts` paints outside React, on the same canvas size for everybody
  (the bucket works on pixels) and segment by segment. The word and the "close" result are cut in `toView`.
- **Sinuca** (`sinuca`): public state; only the shot travels (`{no, vx, vy, cue?}`). The server runs `physics.ts` (fixed step, only + - * / and
  sqrt), and screens replay `replay` (`film.ts`, `usePlayback.ts`) before settling on `table`; nothing may reveal the result earlier. `judge` in
  `engine.ts` holds the fouls. `player.side` is 0/1 by seat parity, `group` belongs to side 0, and `winnerId` is the first player of the winning
  side. `aim.ts` maps the screen to the table, lying or standing (pure, tested); its `ROOM` numbers must match `sinuca.css`. After changing the
  physics, check the break and bot strength again (`simulation.test.ts`).
- **Trivia** (`trivia`): the bank (`questions/`, `bank.ts`) is server only; screens import values only from `config.ts`, `feed.ts` and `setup.ts`
  (`bank.test.ts` walks the imports). `toView` cuts the right answer and others' choices until `reveal`. `used` survives rematches so questions
  don't repeat. `answer` and `next` carry `no`, so late clicks don't count. Setup also comes from `?themes=&count=&seconds=`.
- **Minigolfe** (`minigolfe`): public state; only the putt travels (`{vx, vy, at}`). The server runs `physics.ts` (fixed step, only + - * / and sqrt) on
  arrival, but the result only counts at `land`. Screens replay `roll` by the hole's clock (`film.ts`, `clock.ts`), so a reload stays in step. Moving
  obstacles are a pure function of that clock. `fit.ts` maps the screen to the hole, lying or standing. After changing the physics or `holes.ts`,
  check bot strength again (`bot.test.ts`). Holes also come from `?holes=`.

## Screens and layout

- Layout with container queries on a stage that measures the space under the header (`container-type: size`), not tuned `vh`
  values. A container query adds no specificity: put overrides AFTER the base rules they change.
- Verify at real usable viewports: 1536x730 (the owner's), 1366x633, 960x945, 412x780, 360x650. Nothing overflows sideways, the
  main button is on screen and clickable (`elementFromPoint`), and look at the screenshots, not only the numbers.
- `usePartyRoom` closes the socket on `pagehide` when the page goes into the back/forward cache (Chrome would keep it open, frozen,
  and the room would never see the player go) and reconnects on `pageshow`.
- Never put a button the match depends on inside an `AnimatePresence` with exit animations (`mode="wait"` above all): when the key changes
  again before the old child has left, framer-motion can keep the old child for good. It froze Monopoly turns (no roll button) until fixed.
- Shared pieces: `GameOverPanel` + `resultHeadline` (`src/lib/gameResult.ts`), `EventFeed` (`src/lib/feed.ts`), `ConnectionProblem`,
  `useTurnAlert`, `src/lib/audio.ts` (one sound switch), `REACTION_EMOJIS`, themes in `src/lib/themes.ts`.

## Testing

- Unit: engine (every rule and corner), controller with `manualClock()` and `mulberry32` from `src/lib/testing/clock.ts` (no real
  waiting), feed, summary, simulations of whole matches. Room: `party/<game>.test.ts` with fake connections against the real server.
- E2E (`e2e/`, `node e2e/run.cjs <suites>`): fake Supabase on :4010 (token `user:<name>`, keeps the history rows in
  `stack.mock.history`), `wrangler dev` :1999 with `*_SPEED` vars, `next dev` :3000, one system Chrome per person (`kit.newUser`).
  `kit.peek(room, party, name)` reads one person's raw view without taking a seat; check the screen against it. Ports are killed
  and `.next` is deleted on start. A Next compile error looks like a timeout: run `node e2e/stack.cjs` and open the page.
  `ATTACH=1 node e2e/run.cjs <suite>` uses the stack that `node e2e/stack.cjs` left running (nothing is restarted or killed): the quick way to repeat a suite.
  `LANES=3` runs three suites at a time on the same stack (`rooms` and `server` always run alone); a suite must only touch rooms it
  created. Screenshots go to `e2e/out/`. Leaving a page with `goto("about:blank")` may put it in Chrome's back/forward cache (its JS heap
  survives a `goBack()`); the screen follows the server a few ms after a `peek` sees a change, so wait on the screen too.

## No files from other sites

The games must not depend on another site for a file (picture, font, sound, script), neither on a deploy nor while loading: put it in the
repo (`public/`, or `src/app/fonts/` with `next/font/local`; never `next/font/google`, whose download once failed a production build).
`src/lib/outside.test.ts` refuses outside addresses in `src/` and `public/`; the E2E browsers cannot reach other sites, and every run fails
if a page asked for one. Allowed: the site's own services (Supabase for login and profile photos, the room server, STUN/TURN for calls).

## Style

- Player-facing text in Brazilian Portuguese; code comments, README and this file in English.
- No em or en dashes in player-facing text (use a comma, colon or parentheses).
