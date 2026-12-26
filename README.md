# Fodinha, Ludo, Dobble, Uno, Forca, Mímica, Monopoly, Banco Imobiliário, Dominó, Adedonha & Cara a Cara

Multiplayer board and card games in Next.js + PartyServer (Cloudflare Workers/Durable Objects) + Supabase (login). After
login, `/lobby` is the menu where you pick the game:

| Game | Lobby | Match |
| --- | --- | --- |
| Fodinha | `/lobby/fodinha` | `/game/[sala]` (binding `Main`, `party/server.ts`) |
| Ludo | `/lobby/ludo` | `/ludo/[sala]` (binding `Ludo`, `party/ludo.ts`) |
| Dobble (Spot It!) | `/lobby/dobble` | `/dobble/[sala]` (binding `Dobble`, `party/dobble.ts`) |
| Uno | `/lobby/uno` | `/uno/[sala]` (binding `Uno`, `party/uno.ts`) |
| Forca (Hangman) | `/lobby/forca` | `/forca/[sala]` (binding `Forca`, `party/forca.ts`) |
| Mímica Love Songs | `/lobby/mimica` | `/mimica/[sala]` (binding `Mimica`, `party/mimica.ts`) |
| Monopoly | `/lobby/monopoly` | `/monopoly/[sala]` (binding `Monopoly`, `party/monopoly.ts`) |
| Banco Imobiliário | `/lobby/banco` | `/banco/[sala]` (binding `Banco`, `party/monopoly.ts`) |
| Dominó | `/lobby/domino` | `/domino/[sala]` (binding `Domino`, `party/domino.ts`) |
| Adedonha (Stop) | `/lobby/adedonha` | `/adedonha/[sala]` (binding `Adedonha`, `party/adedonha.ts`) |
| Cara a Cara (Guess Who) | `/lobby/cara` | `/cara/[sala]` (binding `Cara`, `party/cara.ts`) |

Ludo, Dobble and Uno have "Contra Bots" (against bots): it is a regular server room with the URL
`?bots=3&level=hard&color=red` (Ludo), `?bots=3&level=hard&mode=tower` (Dobble) or `?bots=3&level=hard` (Uno). The room
owner sets up and starts the match alone, and the server plays for the bots (like Fodinha's test mode).
**Forca** has no bots: the word for each round is chosen by a person (typing it), and the hint is spoken on a call.
**Monopoly** and **Banco Imobiliário** also have "Contra Bots": `?bots=3&level=hard&limit=40` (limit = rounds; without it, play until bankruptcy).
So does **Dominó**: `?bots=3&level=hard&target=6` (with 3 bots it is played in pairs, you and one bot against two bots; target = points to win the match).
**Adedonha** has no bots: it is meant to be played with people, 2 to 10 of them.
**Cara a Cara** is meant for two people, each guessing the other's secret character; a test bot that plays at random can fill the second seat.
**Mímica Love Songs** has no bots either, and the call is part of the game: WebRTC video chat inside the room (see
[Video call](#video-call-mímica)).

## Running

```bash
cp .dev.vars.example .dev.vars   # once: the Worker's SUPABASE_URL and SUPABASE_ANON_KEY (same project as .env.local)
npm run dev            # Next on :3000
npm run party:dev      # room servers (all eleven games) on :1999, `wrangler dev`
npm test               # vitest
npm run typecheck:worker   # Worker types (the root `tsc` is the browser one)
```

All eleven games run in the SAME Worker (`worker/index.ts`, configured in `wrangler.jsonc`): one Durable Object
per game, one instance per room. The binding name is the URL segment (`/parties/ludo/ABCD`), so a room code
from one game never collides with another's. The client finds the Worker through `NEXT_PUBLIC_PARTY_HOST`
(the old name `NEXT_PUBLIC_PARTYKIT_HOST` still works as a fallback).

## Changing the game of a room, and the live room list

- **Trocar de jogo**: the host of a room (any game) has a "Trocar de jogo" button in the lobby, in the header of the match and in the end panel.
  They pick another game and confirm, and everybody in the room, whoever only watches included, is taken to a room of that game, with the same
  host, the same seat order and, when it is free there, the same room code. If the new game has fewer seats the picker says how many people
  will only watch; a match that was on ends without a winner; test bots stay behind.
- **Under the hood** (`party/room-link.ts`): the old room asks a room of the new game to keep the group's seats (server to server, so
  the first one to arrive does not become the host), and then tells every connection where to go. The old room remembers the new address for
  6 hours, so a player who was reloading, or somebody who opens the old link, is sent there too. A seat nobody shows up for is freed after 30 s.
- **Salas agora** (`src/components/rooms/RoomList.tsx`): the menu lists every room with people in it, open lobbies first, then the matches that
  already started, refreshed every 4 s while the tab is visible (6 rooms at first, 3 on phones, then "Ver todas as salas"). A click takes a seat (**Entrar**), watches (**Assistir**, when the match
  started or the room is full) or returns to my own room (**Voltar**). A person watching takes a seat by themselves when one frees up in the lobby.
- **Where the list comes from**: each room reports what it looks like (game, code, phase, host, names, photos; never anything of the match) to one
  `Directory` Durable Object when that changes and once a minute (`party/directory.ts`, `worker/directory.ts`), and the page asks for
  `GET /rooms` on the Worker with the Supabase login. The list lives in memory: rooms that go silent for 150 s fall off it.

## How it is built

Ludo, Dobble, Uno, Forca and Mímica follow the same mold: rules as pure functions → controller (permissions + what
happens on its own) → thin room server → screens.

- `src/lib/<jogo>/engine.ts`: pure rules. Ludo: leaving the base with a 6, captures, safe squares,
  barrier, three 6s lose the turn, exact finish. Dobble: a 55-card deck (projective plane of
  order 7, so any two cards share exactly ONE symbol), Torre (Tower) and Poço (Well) modes, penalty for mistakes. Uno: 108 cards,
  Skip/Reverse/+2/Wild/+4 (the +4 only without the current color in hand, and the server checks), drawing and playing, calling UNO and
  getting caught by whoever saw it. Forca (2 to 4 people): each round one person picks the word or phrase by typing it (no
  category), the others guess and share ONE figure of 10 parts (head, torso, arms, legs, eyes, nose, mouth and
  the hat last), the turn passes on every guess, a wrong full-word guess costs 2 parts, 40 s per move
  with an automatic guess, and the picker earns 10 per drawn part if the table gets it right (nothing if the figure is completed). Mímica (2 to 8 people): each turn
  one person gets a card of 4 songs (3 from Brazil and 1 international) drawn from 600 (300 Brazilian and 300 worldwide from the last ~40 years: plenty of MPB and Brazilian rock,
  pagode, axé, sertanejo, hits from the 80s/90s/2000s and today, curated by decade and checked against Spotify totals; see the
  header of `src/lib/mimica/songs.ts` for how they were chosen and how to swap one), and picks one within 25 s; they act it out for 90 s while the others
  type the title (ignoring accents and punctuation, forgiving one small typo, but never the title of ANOTHER song in the catalog);
  the first to get it right earns the song's value (10 Brazil / 15 world) + 1 to 5 for speed, and the person acting earns the value; at halfway
  through the time the first letter of each word appears; the person acting can accept a guess the server rejected. The
  "bonus track" card from the boxed game does not exist.
- `src/lib/<jogo>/controller.ts`: applies players' actions with permissions (host, turn) and drives what
  happens on its own: bots, passing the turn, countdown, holding the won round on the table
  (like Fodinha's vaza, or trick). Timings live in `timing.ts`.
- `worker/`: the ONLY end that knows about PartyServer: `adapter.ts` wraps a room server in a PartyServer `Server`,
  `index.ts` exports one class per game and routes requests (`routePartykitRequest`). The room servers
  (`party/*.ts`) depend only on the interfaces in `party/room-types.ts`, which is why the PartyKit → PartyServer switch
  touched neither game rules nor the integration tests (`party/test-utils.ts` plugs the same interfaces into a
  fake room).
- `party/game-room.ts`: base of the room servers. It authenticates with the Supabase token (a refused login closes
  with 4001; Supabase unreachable/slow closes with 4002 after 3s, and the screen says which of the two happened),
  grace period in the lobby, a dropped player becomes "disconnected", an empty room pauses, state lives in the room's own
  storage (no new tables) and the result goes to `match_history` (`room_id` with prefix `LUDO:` /
  `DOBBLE:` / `UNO:` / `FORCA:`). `party/<jogo>.ts` only says what is specific to each game.
- Dobble: the server never sends the deck or the face-down cards (`toView` only has what is
  face up), and every symbol click carries the round number so a delayed click does not count.
- Uno and Forca keep secrets, each in its own way. **Uno**: each player's hand goes only to them. The `GameRoom` base
  has `perViewer()` + `stateMessage(state, viewer)` and sends ONE message per connection (`toView(state, viewerId)`: your
  own hand and what can be played; for the others only the count; the deck never leaves the server). **Forca**: the word only
  exists on the server, also per person: `toView(state, viewerId)` sends the pattern with the letters already guessed, the
  full word only to the person who chose it and, to everyone, after the round ends (the turn and the deadline use the server
  clock, as in Dobble). A room saved in the old format goes back to the lobby instead of breaking.
- `src/lib/party/usePartyRoom.ts`: the connection to the room (token, join, close codes) used
  by the screens of all the games; `src/components/ConnectionProblem.tsx` is the "could not connect" panel.
- `src/components/ludo/`, `dobble/`, `uno/` and `forca/`: UI. SVG board with pawns animated square by
  square and a 3D die (Ludo); circular cards with 8 emojis, penalty, card flying to the winner (Dobble); fanned hand,
  deck, pile with the active color and the Wild color picker (Uno); SVG hangman that draws itself (the figure gets a face and a hat), a field to pick the word, a word/phrase that is revealed, an A to Z keyboard (and the computer's own) and a bar with the turn's time (Forca);
  synthesized sounds (`src/lib/audio.ts`) and container-query layout (portrait/landscape).

## Monopoly and Banco Imobiliário

A **single engine** (`src/lib/monopoly/`), two **editions** as data (`editions/`): each edition has its own binding/server
(`/parties/monopoly/<sala>` and `/parties/banco/<sala>`: the same room code in each game is a different room), history prefix
(`MONOPOLY:` / `BANCO:`), lobby and match route.

| | Monopoly | Banco Imobiliário |
| --- | --- | --- |
| Board | classic American (Mediterranean Avenue ... Boardwalk) | neighborhoods of Rio and São Paulo (Leblon, Av. Paulista, Ipanema, Morumbi...) |
| Money / salary | $1.500 / $200 | R$ 2.500 / R$ 200 |
| Declined free square | **auction** among everyone | the property simply stays free (**no auction**) |
| Cards | Chance + Community Chest (16 + 16) | a single deck, "Sorte ou Revés" (24); "Habeas Corpus" gets you out of jail |
| Transport | 4 railroads (25/50/100/200) + 2 utilities (4×/10× the dice) | 6 companies (25 ... 400 by how many you own) |
| Special square | Luxury Tax | "Lucros ou Dividendos" (+R$ 100) |

The streets sit on the same squares and have the same economy (price, rent per house, house cost) in both, so the balance is that of
classic Monopoly. The names of the neighborhoods and companies in Banco Imobiliário follow the classic board, but the **values** (prices,
rents, cards) are a balanced adaptation, not a copy of the boxed game. Rules: building only with the whole color group and
**evenly** (the bank has 32 houses and 12 hotels), mortgage (half; lifting it costs +10%), jail (bail, card or doubles; 3 doubles in a row
go to jail), debt (sell houses/mortgage or declare bankruptcy: everything goes to the creditor), trades (money, properties and cards in both
directions, with no buildings in the group), giving up, and **length**: until bankruptcy or 20/40 rounds (time is up? the highest net worth wins).
When only bots are left, the match ends by net worth. Bots do not propose trades (but they answer yours).

- `engine.ts`: the rules, pure. Each action returns `{ok, state}` or `{ok:false, error}` and is tested by `engine.*.test.ts` (rules, cards, auction,
  building/mortgage, trades, debt/bankruptcy/limit, actions) plus a **fuzzer** (`engine.fuzz.test.ts`: thousands of random legal actions checking
  invariants: money never negative, building only with the whole group and evenly, bank stock, cards conserved, `step` consistent with
  `debt`/`auction`). `actionsFor(state, id)` says what each person can do right now; the screen and the bots use it (`view.me`).
- `bot.ts` (easy/medium/hard: buying, bids, building, debt, answering trades), `controller.ts` (permissions + what happens on its own:
  bots, a disconnected player becomes a bot, automatic auction and trade), `protocol.ts`, `feed.ts` (history), `summary.ts`/`labels.ts` (texts), `geometry.ts`
  (the 40 squares on an 11×11 grid and the piece's path).
- `party/monopoly.ts`: `MonopolyRoom` and `BancoRoom` (the same base class, one per edition). Per-person state (`view.me`); the deck never leaves the server.
- `src/components/monopoly/`: board (pieces that walk square by square, dice, the drawn card in the middle), panels, auction, debt, properties
  (build/mortgage), trades, lobby, rules. `monopoly.css` measures the stage and the board becomes the largest square that fits.
- The server accepts `MONOPOLY_SPEED` / `BANCO_SPEED` in end-to-end tests.

## Dominó

Brazilian "bar" dominoes, double six (28 tiles), 2 to 4 people (`src/lib/domino/`, `party/domino.ts`, `src/components/domino/`).

- **Table:** with 4, fixed pairs (your partner sits across: seats 0 and 2 against 1 and 3), 7 tiles each and no boneyard. With 2 or 3, everyone plays
  for themselves, 7 tiles each, and the rest sleep in the boneyard: whoever has no move draws until they can play ("Comprar" draws until a tile fits or the boneyard
  runs out); with the boneyard empty, they pass. Passing is automatic: the server passes the turn of whoever has nothing to do.
- **Who starts:** in the first hand, whoever holds the double six (carroça de sena, 6|6), playing it. With 2 or 3, if the double six sleeps in the boneyard, the highest double
  in hand starts and, with no double, the heaviest tile. In the following hands whoever won the previous one starts, with any tile.
- **Winning a hand (batida):** a simple one is worth 1, with a carroça (double) 2, lá-e-lô 3 (the last tile fit both ends) and cruzada 4 (a double that fit both ends).
  **Blocked** (nobody can play and the boneyard is gone): count the points left in hand (per pair, with 4), the lowest total earns 1; a tie, nobody scores.
- **Match:** up to 3, 6 (default) or 10 points, chosen by the host. With 4, the host swaps people between seats to set up the pairs.
- **Bots:** easy (any tile that fits), medium (drops the heavy ones and the doubles early) and hard (counts the tiles that have already been played and the
  passes, plays for the partner's number, blocks the opponent's and looks for a batida with a carroça, lá-e-lô or cruzada). Whoever drops becomes a medium bot.
- **Secrecy:** each person receives only their own hand (`perViewer`); for the others, the count; the boneyard never leaves the server. At the end of the hand
  all hands are shown face up.
- `chainLayout.ts` draws the line as a snake that bends at the table's edges (doubles placed crosswise), a pure function tested to never
  overlap a tile or leave the table with up to 28 tiles.

## Adedonha (Stop)

2 to 10 people, no bots (`src/lib/adedonha/`, `party/adedonha.ts`, `src/components/adedonha/`).

- **Lobby:** the host ticks the categories (Nome, CEP, Animal, Fruta/Legume/Verdura, Cor, Objeto, Profissão, Marca, Comida, Parte do corpo,
  Filme/Série, Minha sogra é…; from 3 to 12) and can create up to 4 of their own; picks 3, 5, 8 or 10 rounds and 60, 90, 120 or 180 seconds per
  round. K, W, X and Y are left out of the draw, unless the host turns on "letras difíceis" (hard letters).
- **Round:** the server draws a letter that has not come up yet and everyone writes at the same time. Answers are **secret** until the
  review (`perViewer`: each person receives only their own; for the others, how many fields they have filled). The screen sends the answers while the
  person types and the server stores them, so reloading the page loses nothing.
- **STOP:** you can only shout it with every field filled. After STOP (or when time runs out) the server still accepts, for 1.5 s, the
  answers that were already on their way. That window is network time: it does not speed up with `ADEDONHA_SPEED`.
- **Review:** an empty answer, or one that does not start with the letter (ignoring accents), is worth 0 on its own. Each person can mark "não vale" (doesn't count) on
  other people's answers; an answer is dropped when MORE than half of the other players mark it. Everyone presses "Pronto" (or time runs out, or the
  host ends it).
- **Points:** a valid, unique answer is worth 10; a repeated one (ignoring case, accents and punctuation) is worth 5 to each; the rest, 0. A tie in the
  ranking shares the place.

## Cara a Cara (Guess Who)

Two people (or one and the test bot) (`src/lib/cara/`, `party/cara.ts`, `src/components/cara/`). The host picks the deck, best of 1, 3 or 5 rounds, the guess mode and what a Sim does.

- **Decks** (`src/lib/cara/catalog.ts`): **Pokémon** draws 30 at random from all 1025 (Bulbasaur to Pecharunt) every round, with the
  official artwork, the dex number and the types. Names and types live in `pokemonData.ts`, generated by `node scripts/build-cara-pokemon.mjs`
  from the PokeAPI CSVs (rerun it when new Pokémon come out). **Anime** draws 30 of 86 characters from Arcane, Chainsaw Man, X-Men '97,
  Frieren, Spider-Verse, Fionna and Cake and JoJo (every JoJo plus close allies). Four decks of one series each, their lists in
  `src/lib/cara/decks/`, every card with the badge of its group: **JoJo** (121, the main cast of parts 1 to 9, grouped by part),
  **Hora de Aventura** (197, with the Fionna and Cake cast as its own group; Brazilian dub names where there is one), **Arcane** (57,
  every named character of both seasons with a picture, grouped as Piltover, Zaun, Noxus or Runeterra) and **X-Men** (150, mostly as
  the animated series draws them, a few from the comics; heroes and villains, Brazilian code names). Character ids are unique across
  decks (`jj-`, `at-`, `ar-`, `xm-` prefixes).
- **Pictures:** every card picture is a small WebP in `public/cara/` (`pokemon/<dex>.webp`, 192x192; `<deck>/<id>.webp`, 288x320 for
  the other decks, about 23 MB in all), so the game loads nothing from other sites. `node scripts/build-cara-images.mjs` builds them: the
  Pokémon artwork from the PokeAPI sprites repository on GitHub, and the other pictures from each series' Fandom wiki (the anime deck's
  are listed in the script, the other decks' in `scripts/cara-sources/<deck>.json`, each with an optional download width, focus point
  and zoom; the wiki CDN only serves browsers, so the script loads them through the system Chrome). Transparent renders are trimmed to the
  character and cropped from the top of the head. The script only builds what is missing (`--force` rebuilds, `--only <deck>`,
  `--ids a,b` for some pictures).
  A picture that fails to load shows the initials on the series color.
- **Round:** both see the same board, and each gets a different secret character from it. On your turn you either ask a yes/no
  question (typed, 3 to 140 characters; the screen offers suggestions) that the other answers with Sim, Não or Não sei, and then the turn passes; or
  you guess: right, you take the round. A wrong guess depends on the **guess mode** (`guessMode`, host's choice in the room lobby):
  **Chute único** (the classic, default): the round goes to the other; **Chute livre**: only the turn passes, the round's log shows
  the miss, that card is flipped down for whoever guessed, and the same player cannot guess it again that round (`already_guessed`).
  A room saved before the setting existed plays the classic rule.
- **After a Sim** (`yesAgain`, host's choice in the room lobby, "Depois de um Sim"): **Passa a vez** (default) or **Pergunta de novo**:
  a Sim keeps the turn with whoever asked, who may ask again (and again) or guess; Não and Não sei pass the turn as always. It
  combines with either guess mode; the feed says who asks again. Asking aloud needs nothing special: the turn only passes when
  someone taps, so after a spoken Sim the asker just keeps asking. Flipping cards down is private, allowed at any time and survives a reload.
  Whoever started the previous round does not start the next one.
- **Test bot:** alone in the room, the host can seat "Robô (teste)" in the free seat ("Testar contra o robô" in the room lobby;
  kick removes it). It is only for trying the game: it answers Sim, Não or Não sei at random, asks one of the deck's question ideas
  (`QUESTION_IDEAS`, the same chips the screen suggests), and after 3 questions in a round guesses a random card 30% of its turns
  (`src/lib/cara/bot.ts`), thinking 1.2 to 2.8 s per move. It is never the host, is always ready for the next round, stays through a
  rematch and a restart of the room server, leaves with the last person in the lobby, and its matches are not written to the history.
- **Asking aloud (optional):** players on a call or side by side can skip the typing. On the asker's turn either one taps a button
  ("Respondi, minha vez" for the one who answered, "Perguntei por voz" for the one who asked) and the turn passes (`passAloud`); the
  round's log shows "pergunta por voz" in its place. Typed and spoken questions mix freely. The tap carries how many questions its
  screen showed, so two taps at once (or a double tap) pass the turn only once.
- **Round end:** both secrets are revealed for 12 s (or until both press the button), then the next round deals a new board.
- **Secrecy:** `perViewer`. Your secret and the cards you flipped go only to you; the other side only gets how many cards you still have up.
  The secrets list reaches everyone only once the round is over. Anyone watching gets no secret at all.
- **No turn timer** (typing a question takes as long as it takes). If the other player is gone for 60 s, the one left can claim a walkover
  (W.O.). An empty room pauses, and the 60 s start over when someone comes back.
- History prefix `CARA:` (score = rounds won). The server accepts `CARA_SPEED` in end-to-end tests.

## Themes

`src/lib/themes.ts` is the single registry (icon, label, background, dark layer, card backs, borders, group). 23 themes in 3 groups: Clássicos (the original 11),
**Hora de Aventura** (Adventure Time: Bubbline, Finn & Jake, BMO, Ice Kingdom, Marceline, Fire Kingdom) and Mais temas (Space, Neon, Forest, Beach,
Halloween, Arcade). The 12 new ones are original SVG illustrations (`public/themes/bg_*.svg` and `card_back_*.svg`); to swap one for a photo, just
point the entry's `bg`/`cardBacks` at another file. New theme = drop the files in `public/themes/` and add ONE entry to `DEFS`
(`src/lib/themes.test.ts` checks ids, files and SVGs).

## Match feedback (the same in the five games)

- **History** (`src/components/feed/EventFeed.tsx`, `src/lib/feed.ts`): each game turns state changes
  into lines ("Zeca rolou 6", "Bia capturou uma peça sua", "Você achou 🐵 em 0,9 s", "Beto errou: apostou 1,
  fez 0 (+1 ponto 💀)") with pure functions: `diffLudo` / `diffDobble` / `diffFodinha` / `diffUno` / `diffForca` (`src/lib/*/feed.ts`).
  On a wide screen the history takes a fixed gap in the layout (it never overlaps anything); on any screen, the button
  in the header opens the full list.
- **End of match** (`src/components/GameOverPanel.tsx`, `src/lib/gameResult.ts`): the text speaks to whoever is looking
  (won / came in Nth place / was watching), your own row is highlighted and each row carries the
  match statistics (Ludo: captures and sixes; Dobble: rounds won and best time; Fodinha: correct bets; Uno: cards
  played/drawn, catches and forgotten UNOs; Forca: correct letters, mistakes, words completed, words picked and the ones nobody got).
- **Turn while off the tab** (`src/lib/useTurnAlert.ts`): with the tab hidden, the title flashes "🔔 Sua vez!".
- **Sound**: the five games use the same on/off switch (`src/lib/audio.ts`).
- Ludo: a big die in the center of the board, trail of the last move, path preview and a "ghost" pawn
  at the destination, a small progress bar per pawn. Dobble: a banner for who won the round with the reaction
  time (measured on the server), "+1" on the winner's card, each player with a color. Fodinha: a meter
  for the sum of the bets, a warning for the blocked number, "+N 💀" rising on the scoreboard. Uno: how many cards each person has (with "+1"
  rising), UNO!/PEGAR! button. Forca: "+N" on the points, key marked with the color of whoever guessed.

## Video call (Mímica)

Mímica has a video call inside the room (`src/lib/call/`, `src/components/call/`), in a WebRTC mesh: each pair of people
has ONE direct video and audio connection. The room server only relays the **signaling** (offer, answer, ICE candidates):
`rtc` messages that `GameRoom` delivers only between those at the table (`supportsCall()`; anyone only watching is left out). The video
does not go through it.

- `engine.ts` is the engine (pure TypeScript, tested with fake connections): whoever joins sends `hello`, whoever was already there replies,
  and **only the side with the lower id makes the offer** (never two offers at once); whoever reloads sends `hello` again and the connection is rebuilt.
  `useCall.ts` is the hook (camera, microphone, state). For a person with no camera or with permission denied the call goes on as "watch only"
  (they still **receive** the video of whoever is acting).
- Whoever is acting uploads video at higher quality (`bitrate.ts`: ≈4 Mbps of upload split across the connections, against ≈0.9 Mbps
  for the others) and has their **microphone cut** during the act (rule: no sound). Since it is a mesh, everyone's upload grows with the
  table: with 8 people all with cameras on, home internet struggles, and turning off the camera of those who only guess eases it.
- **STUN** (free) handles most networks. For closed networks (4G, corporate Wi-Fi, strict NAT) you need **TURN**, which
  relays the video and costs bandwidth. Environment variables for **Next** (server only: the `POST /api/turn` route requires login and
  hands out temporary credentials, nothing is embedded in the browser):
  - Cloudflare Realtime TURN: `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` (24 h credentials per person; billed per GB
    relayed, so check the current price);
  - or any TURN (coturn, Metered, Twilio...): `TURN_URLS` (comma separated), `TURN_USERNAME`, `TURN_CREDENTIAL`.
  With neither, the call uses STUN only, and the room screen warns that there is no relay.
- Camera and microphone are only allowed on secure pages: `https` or `localhost`. Opening the site by the local network IP (`http://192.168...`)
  on a phone does **not** allow the camera: the person joins watch only, with a notice in Portuguese.

## Service-down warnings

The game menu (`/lobby/*`) and the login screen check, every 15s, whether the game server
(`NEXT_PUBLIC_PARTY_HOST`) and Supabase respond, and show a warning at the top when either
does not (`src/components/ServiceStatus.tsx`). The game cards in the menu also get dimmed
with "Servidor offline" / "Supabase offline" (still clickable: the warning may be a false alarm). The
rooms do the same when they cannot connect: the panel names the service that went down.

## Tests

`npm test` runs everything (vitest, ~1s). The tests sit next to the code and cover the three layers of the games:

| Layer | What it guarantees | Where |
| --- | --- | --- |
| Rules (pure functions) | every rule of every game, including the corners (barriers, three 6s, manilhas (trump cards), the Dobble penalty, +4 only without the color, forgotten UNO, accents in Forca) | `src/lib/game`, `src/lib/ludo/engine*.test.ts`, `src/lib/dobble/engine.test.ts`, `src/lib/uno/engine.test.ts`, `src/lib/forca/engine.test.ts` |
| Properties and simulations | WHOLE matches played at random (2 to 8 players) checking the invariants at every step: unique cards, trick counts, valid board, the match always ends, same seed = same match | `simulation.test.ts`, `rules.properties.test.ts` |
| Bot AI | priorities (getting home, capturing, escaping danger, calling UNO) and that they never pick an illegal move | `src/lib/*/bot.test.ts`, `src/lib/dobble/controller.test.ts` |
| Controllers | permissions (host, turn), bot timers, countdown, pause, with a manual clock, no waiting | `src/lib/*/controller.test.ts` |
| Rooms | changing game from every game to every other with the real rooms, what each room tells the list, the directory and `GET /rooms`; the game catalog against each engine's seat limits | `party/room-link.test.ts`, `party/directory.test.ts`, `src/lib/games.test.ts`, `src/lib/rooms.test.ts` |
| Room servers | real integration: fake connections and messages against the real server, with a fake Supabase (login, restoring from the database, history, reconnection, kicking, secrecy: the Uno hand and the Forca word do not reach anyone who cannot see them) | `party/*.test.ts` (`party/test-utils.ts` is the kit) |
| Screens (no browser) | cards, die, board, history, end of match and the bet meter rendered on the server: which pieces are clickable, what shows up in each state | `src/components/**/*.test.tsx` |
| History and statistics | what becomes a history line (a roll, a capture, a correct answer with time, a wrong bet...), match counts in the engine, end-of-game texts | `src/lib/*/feed.test.ts`, `engine.stats.test.ts`, `summary.test.ts` |
| Service warnings | game server/Supabase down, timeouts, connection close codes | `src/lib/services.test.ts`, `src/lib/party/roomRules.test.ts` |

A new game with rooms inherits from `GameRoom` (`party/game-room.ts`) and gets its contract tested in
`party/game-room.test.ts` (done with a minimal "game" invented there).

## End-to-end testing

The room servers accept `LUDO_SPEED` / `DOBBLE_SPEED` / `UNO_SPEED` / `FORCA_SPEED` / `MIMICA_SPEED` / `MONOPOLY_SPEED` / `BANCO_SPEED` / `DOMINO_SPEED` / `ADEDONHA_SPEED` / `CARA_SPEED` (they divide all the bot and
animation waits; they do not exist in production) so whole matches run in minutes:
`npx wrangler dev --port 1999 --var LUDO_SPEED:8 --var DOBBLE_SPEED:8 --var UNO_SPEED:8 --var FORCA_SPEED:8 --var MIMICA_SPEED:8`
(a fake Supabase also plugs in here: `--var SUPABASE_URL:http://localhost:4010`, which takes precedence over `.dev.vars`).

### E2E suites (`e2e/`): Monopoly, Banco Imobiliário, Dominó, Adedonha, Cara a Cara, changing game and the room list

This brings up the real stack with no credentials: a fake Supabase (`:4010`, which recognizes the token `user:<name>`), `wrangler dev` (`:1999`),
`next dev` (`:3000`) and real browsers (Puppeteer + the system Chrome; `CHROME_PATH` changes the path), one per person, already "logged in"
with a fake session. No passwords, no production.

```bash
npm run e2e                               # everything (= node e2e/run.cjs) (about 10 min)
node e2e/run.cjs menu errors server    # only these
node e2e/run.cjs solo multi layout     # both editions
node e2e/run.cjs domino adedonha cara  # the newer games (about 4 min)
node e2e/run.cjs cara cara-edge        # Cara a Cara, main flows and corners (about 8 min)
node e2e/run.cjs rooms                 # changing the game of a room and the live room list
LANES=3 node e2e/run.cjs               # everything, three suites at a time (about 1 GB of free memory each)
SPEED=12 node e2e/run.cjs solo-banco   # bot waits ÷12
node e2e/stack.cjs                     # only brings up the stack (to open the game by hand / investigate a failure)
```

| Suite | What it proves |
| --- | --- |
| `menu` | the menu has the 11 games; each edition's lobby (bots, difficulty, length, create/join by code, rules); the 23-theme picker changes the background and remembers the choice |
| `server` | raw WebSocket: login (4001), the two editions kept separate, permissions (host, turn, step), junk input, kicking, spectator and a **marathon** of 6 rooms playing whole matches without a single rejected action |
| `solo-*` | one person playing THROUGH THE SCREEN against bots from the first move to the end and the rematch; the screen agrees with the server (money, pieces, owners, houses, dice, turn) at every check; history recorded |
| `multi-*` | two people + a bot: lobby/host/kicking, trades (propose, decline, cancel, accept), mortgage, auction (or "don't buy" in Banco), spectator, reloading, reaction, dropping the connection (bot takes over) and coming back, giving up, end of game and returning to the room |
| `layout-*` | 8 screen sizes (monitor, half screen, phone portrait/landscape, "desktop site"): nothing overflows, the board is a whole square, pieces inside it, main button visible and clickable (`elementFromPoint`); PNGs in `e2e/out/` |
| `errors` | no login, the site gate, login refused by the game server, lowercase code |
| `domino` | me + 3 bots in pairs playing THROUGH THE SCREEN to the target, with the screen checked against the server before every move (hand, playable tiles, line, scoreboard) and the choice of end; other people's hands never arrive; layout at 6 sizes with the long line (tiles inside the table and not overlapping); then two people with a boneyard (Comprar, target chosen only by the host); history with the winning pair |
| `adedonha` | three people, three rounds: lobby settings, secret answers (from others and from spectators), STOP only with everything filled, an answer typed at the instant of someone else's STOP counting, repeated 5, wrong letter 0, majority cancellation (1 vote out of 2 does not cancel), a round that ends on time, reloading in the middle without losing anything, screen points equal to the server's, end of game and history; layout while writing and checking at 5 sizes |
| `cara` | two people play a best of 3 THROUGH THE SCREEN: the lobby page creating a room with the deck (six of them), only the host changing deck or best of, secrets and flipped cards never reaching the other player or a spectator, a question answered, a question asked aloud passed from each side, a best of 1 against the test bot in free guess mode with "Pergunta de novo" on (a miss passes the turn, shows in the log and flips the card; after a Sim the robot keeps the turn; no history row), flips kept across a reload, a right guess and a wrong guess, the round end reveal, game over and history; then a Pokémon board and a walkover after the other player leaves; every card picture comes from the site itself and the match makes no request to another host; layout of the asking, answering and waiting (aloud button) screens at 5 sizes (all 30 cards on screen); a room of each one-series deck (JoJo, Hora de Aventura, Arcane, X-Men) against the robot, its 30 pictures and group badges; the deck pickers at 5 sizes |
| `cara-edge` | the corners of Cara a Cara, three people through the screen: joining by a typed code (lower case, stray spaces), a third person in a full lobby only watching and taking the seat when the host kicks someone (the kicked person sees the "removed" screen), the host leaving and the crown passing on, the question box limits and suggestion chips, cancelling a guess, a reload on both sides while a question waits, both players tapping the aloud buttons at once (the turn passes once), flips and "Desvirar todas", a free-guess miss and the same card guessed again (refused, with the notice), someone opening the room mid round only watching, reactions, the rules dialog and the questions log on a phone, a player leaving the tab (the room sees it even when Chrome keeps the page in its back/forward cache) and coming back with the Back button, "ready" from one player and the countdown, the round end on a 360x650 phone, the rematch and a second match, removing and calling the test robot again |
| `rooms` | four people through the screen: the menu's room list (empty, Entrar, Assistir, rooms that empty out leaving it, 401 without a login), the host changing the game in the lobby, mid match and from the end panel (only the host has the button), everybody arriving with the same host, seats and code, whoever watches and whoever was reloading included, a game with fewer seats and the seat that frees up being taken, an old link, a code in use in the other game, going back to the first game, the browser's Back button; Fodinha's waiting room (seats, dragging the order, start, reload, vote to end); the button in every lobby, the picker and the list at 5 sizes |

Prerequisites: Chrome installed and ports 3000/1999/4010 free (the suite kills whatever is on them and **deletes `.next`**, because Next caches what it
embedded from `NEXT_PUBLIC_*`). Puppeteer comes as a transitive dependency (old version: no new features in the scripts). A Next
compile failure shows up in the tests as "timeout waiting for the screen": run `node e2e/stack.cjs` and open the page to see the error.

## Deploying the game server (Cloudflare)

Next stays on Vercel; the room servers go to your Cloudflare account (the free plan supports Durable Objects
with SQLite, but check the current limits before promoting the game):

```bash
npx wrangler login                              # once
npx wrangler secret put SUPABASE_URL            # the same value as .env.local
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY  # the project's secret key: only the Worker writes match_history (see Security)
npm run party:deploy                            # prints https://fodinha-party.<subdominio>.workers.dev
```

Then, on Vercel, set `NEXT_PUBLIC_PARTY_HOST=fodinha-party.<subdominio>.workers.dev` (without `https://`) and do
a new Next deploy (`NEXT_PUBLIC_*` variables are embedded in the build). The old PartyKit stays up until
you delete it, so rolling back is just restoring the variable. No data to migrate: rooms are ephemeral and the
history stays in Supabase. When adding a new game: a class in `worker/index.ts`, a binding in `wrangler.jsonc` and a NEW
migration (`v2`...) listing the class; never edit `v1` after the deploy. `Mimica` is in `v2`, `Monopoly` + `Banco` in `v3`, `Domino` + `Adedonha` in `v4`, `Cara` in `v5` and `Directory` (the room list, not a game) in `v6`; the next game goes in `v7`.

**Keeping Supabase awake.** Supabase's free plan pauses a project that goes a week without database activity, and nothing on the
site touches Supabase while nobody is playing. So the Worker has a daily Cron Trigger (`triggers.crons` in
`wrangler.jsonc`, 12:00 UTC) that calls `keepSupabaseAwake` (`party/keepalive.ts`). It **writes** a heartbeat: it calls the
database's `keepalive()` function, which updates the date of one row in the `keepalive` table (only reading may not count as
activity). The function and the table are created by `node db-setup.js` (needs `SUPABASE_DB_URL` in `.env.local`); the anon
key can only call the function, never touch the table. While the function does not exist, the cron falls back to the old read of
one row from `rooms` and warns in the log.

If the write fails (project already paused, key changed, Supabase down), the run shows up as a failure in the Worker logs
(Cloudflare dashboard, Workers, `fodinha-party`, Logs). The cron only works while the Worker is published
(`npm run party:deploy`) and it **does not wake** a project that has already paused: that one has to be restored in the Supabase dashboard (it can
be restored up to 90 days after the pause). To test without waiting: `npx wrangler dev --test-scheduled` and
`curl "http://localhost:8787/__scheduled?cron=0+12+*+*+*"`.

**Waking it automatically.** If the project pauses anyway, the Worker wakes it: when someone opens the site and the browser sees Supabase
down, the screen calls `POST /wake-supabase` on the Worker (`party/supabaseWake.ts`), which checks that Supabase really is down,
reads the project's status from the Supabase management API and, if it is paused (`INACTIVE`), requests the restore. The screen shows
"Religando o Supabase" with a progress bar and the waiting time, checks every 5 s and says when it is back. A room that cannot
validate a login and the cron with a failing heartbeat ask for the same thing. The Worker requests at most one restore every 5 minutes and
caches the status for 15 s, so a lot of people at once does not turn into a lot of calls.

It needs a Supabase personal access token (dashboard, Account, Access Tokens) scoped to **only this site's project** and **only the
Project Settings: Read-write permission** (it covers reading the status and requesting the restore), stored as a Worker secret:
`npx wrangler secret put SUPABASE_ACCESS_TOKEN`. Without it none of this runs and the screen shows the usual warning. If the Supabase URL
is a custom domain, also set `SUPABASE_PROJECT_REF`. Remember the token expires: pick a long validity.

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).


## Security

What protects what (reviewed on 2026-11-28):

- **Site gate** (`src/proxy.ts`, `src/lib/gate.ts`): every page needs the `fodinha_gate` cookie, which is an HMAC of a fixed label keyed by
  `SITE_GATE_SECRET` (or, without it, `SITE_GATE_PASSWORD`). A hand-made cookie doesn't work, and changing the password logs everybody
  out of the gate. Note the gate only guards the site: Supabase sign-ups go through Supabase's own API, so turn off open sign-ups in
  Supabase if the site must stay private.
- **Secret game information** never leaves the room servers: each connection gets its own view (Fodinha, Uno, Dominó, Adedonha, Monopoly,
  Forca, Cara a Cara). Fodinha (`src/lib/game/view.ts`) sends only your own cards, except in the blind one-card round, where it is the opposite.
- **Game state** lives in each room's own storage (Durable Objects). Fodinha used to keep it in the Supabase `rooms` table with the public
  key; `db-setup.js` now removes all public access to that table.
- **Room list** (`GET /rooms`): any logged-in person sees every room with people in it (code, host, names and photos of who is there), and can open
  it: there are no private rooms. Only the rooms write to it, inside the Worker; the `Directory` object is not reachable from outside.
- **Match history**: everyone can read it; only the room servers write it, with the project's secret key (`SUPABASE_SERVICE_ROLE_KEY` on the
  Worker, `party/supabaseAdmin.ts`). `db-setup.js` removes the old public INSERT policy.
- **Avatars**: each user can only write inside their own folder, and the bucket only takes JPEG, PNG, WebP, GIF or AVIF up to 5 MB.
- **Worker secrets**: `SUPABASE_SERVICE_ROLE_KEY` (writes history) and `SUPABASE_ACCESS_TOKEN` (restores a paused project, scoped to this
  project with only "Project Settings: Read-write"). Keep two-factor login on the Cloudflare account, and remember the access token expires.

**Order when deploying these rules:** set `SUPABASE_SERVICE_ROLE_KEY`, deploy the Worker (`npm run party:deploy`), and only then run
`node db-setup.js`. The other way round, history writes fail until the Worker is deployed.

The E2E suite plays this against a fake Supabase that behaves like the locked-down database (`e2e/suites/security.cjs`, plus a final
check in `e2e/run.cjs` that no history write lacked the server key and nobody touched `rooms`).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
