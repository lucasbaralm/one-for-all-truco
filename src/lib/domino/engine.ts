// Brazilian "bar" dominoes as pure functions over a DominoState. Same pattern as Uno:
// the room server (party/domino.ts) is the authority and runs this code; the client
// only draws what it receives.
//
// Rules:
//  • 28 tiles (double-six), 7 per player. With 4 players: fixed partnerships, partners
//    sit across (seats 0+2 vs 1+3), every tile is dealt (no boneyard). With 2 or 3:
//    everyone for themselves and the rest is the boneyard ("dorme").
//  • First hand of the match: whoever holds the 6-6 starts with it. With 2 or 3 players,
//    if the 6-6 sleeps, the highest double held starts; with no double in any hand, the
//    heaviest tile. Later hands: whoever won the previous one starts, with any tile.
//  • A tile goes on one of the two open ends. Fits both with different numbers: the
//    player picks the end. No play: draw until you can play (2 or 3 players); with an
//    empty boneyard (or 4 players) you pass ("toca").
//  • Playing the last tile ("batida"): simple 1 point, "carroça" (a double) 2,
//    "lá-e-lô" (a non-double that fits both ends) 3, "cruzada" (a double that fits
//    both ends) 4. With 4 players the points go to the partnership.
//  • Blocked ("trancou": nobody can play, boneyard empty): pips left in hand are summed
//    (per partnership with 4 players); the lowest sum wins 1 point. Tie: nobody scores
//    and the next hand is started by whoever played the last tile.
//  • The match goes to the target the host picks (3, 6 or 10 points).
//
// Each hand is secret: what goes to the clients is toView(state, viewer); all hands
// are revealed only when a hand ends.

import { DOUBLE_SIX, TILES, TILE_COUNT, otherHalf, pipsOf, shuffle, tileId, tileOf } from "./tiles";

export type BotLevel = "easy" | "medium" | "hard";
export type DominoPhase = "lobby" | "playing" | "hand_over" | "game_over";
export type Side = "left" | "right";
export type FinishKind = "simple" | "carroca" | "laelo" | "cruzada";
/** Why the hand's starter starts (public: it is the rule, not the tiles). */
export type OpeningReason = "six" | "double" | "heaviest" | "winner" | "tie";

export const BOT_PREFIX = "bot:";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const HAND_SIZE = 7;
export const TARGET_OPTIONS = [3, 6, 10] as const;
export const DEFAULT_TARGET = 6;
export const FINISH_POINTS: Record<FinishKind, number> = { simple: 1, carroca: 2, laelo: 3, cruzada: 4 };

type Rng = () => number;

/** A tile on the line: `left` and `right` are its numbers in line order (left end to right end). */
export interface PlacedTile {
  tile: number;
  left: number;
  right: number;
  /** Who played it (public: everyone at the table saw it). */
  by?: string;
}

export interface Ends {
  left: number;
  right: number;
}

export interface DominoStats {
  played: number;
  drawn: number;
  passes: number;
  /** Points this player won for their side (own batidas and won locks). */
  points: number;
  simple: number;
  carroca: number;
  laelo: number;
  cruzada: number;
}
export const emptyStats = (): DominoStats => ({ played: 0, drawn: 0, passes: 0, points: 0, simple: 0, carroca: 0, laelo: 0, cruzada: 0 });

export interface DominoPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  hand: number[];
}

export type HandResult =
  | { kind: "batida"; playerId: string; side: number; finish: FinishKind; points: number; tile: number }
  /** sums: pips left per side; side: who won the lock (null = tie, nobody scores). */
  | { kind: "trancou"; sums: number[]; side: number | null; points: number };

/** What happened in the last action: becomes a feed line and an animation on screen. */
export type DominoEvent =
  | { t: "deal"; hand: number; p: string; reason: OpeningReason }
  | { t: "play"; p: string; tile: number; side: Side }
  | { t: "draw"; p: string; n: number }
  | { t: "pass"; p: string }
  | { t: "batida"; p: string; finish: FinishKind; points: number }
  | { t: "trancou"; sums: number[]; side: number | null; points: number };

export interface Standing extends DominoStats {
  playerId: string;
  name: string;
  side: number;
  /** Final score of the player's side (the partnership with 4 players). */
  sidePoints: number;
}

export interface DominoState {
  phase: DominoPhase;
  players: DominoPlayer[];
  hostId: string | null;
  target: number;
  /** Seat (index in players) of who plays now. */
  turn: number;
  /** The line, from the left end to the right end. */
  chain: PlacedTile[];
  /** Index in `chain` of the first tile of the hand (the line grows both ways from it). */
  start: number;
  /** Boneyard (server secret): the next tile is the last one. */
  boneyard: number[];
  /** Points per side: per partnership with 4 players, per player with 2 or 3. */
  scores: number[];
  handNumber: number;
  /** Tile the starter must open with (first hand of the match); null = any tile. */
  opening: number | null;
  /** Seat that starts the next hand. */
  nextStarter: number | null;
  /** Seat of whoever played the last tile on the line. */
  lastPlayer: number | null;
  /** Public knowledge: numbers each player is known not to hold (from passes and draws this hand). */
  lacks: Record<string, number[]>;
  result: HandResult | null;
  events: DominoEvent[];
  /** Goes up on every action that changed the game: the screen uses it to tell what is new. */
  eventSeq: number;
  winnerSide: number | null;
  standings: Standing[] | null;
  /** Goes up on every match started. */
  gameNumber: number;
  stats?: Record<string, DominoStats>;
}

export type Result = { ok: true; state: DominoState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: DominoState): Result => ({ ok: true, state });

export const isBotId = (id: string) => id.startsWith(BOT_PREFIX);

/** Number of sides: 2 partnerships with 4 players, otherwise one per player. */
export const sideCount = (players: number) => (players === 4 ? 2 : players);
export const sideOf = (players: number, seat: number) => (players === 4 ? seat % 2 : seat);
export const seatsOfSide = (players: number, side: number) => (players === 4 ? [side, side + 2] : [side]);
/** Seat of the partner (4 players only). */
export const partnerSeat = (players: number, seat: number): number | null => (players === 4 ? (seat + 2) % 4 : null);

export function createLobby(): DominoState {
  return {
    phase: "lobby",
    players: [],
    hostId: null,
    target: DEFAULT_TARGET,
    turn: 0,
    chain: [],
    start: 0,
    boneyard: [],
    scores: [],
    handNumber: 0,
    opening: null,
    nextStarter: null,
    lastPlayer: null,
    lacks: {},
    result: null,
    events: [],
    eventSeq: 0,
    winnerSide: null,
    standings: null,
    gameNumber: 0,
    stats: {},
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: DominoPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current && !p.bot)) return current;
  return players.find((p) => !p.bot)?.id ?? null;
}

const newPlayer = (id: string, name: string, avatarUrl: string | null | undefined, bot?: BotLevel): DominoPlayer => ({
  id,
  name,
  avatarUrl: avatarUrl ?? null,
  bot,
  connected: true,
  hand: [],
});

export function joinLobby(state: DominoState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
  const existing = state.players.find((p) => p.id === who.id);
  if (existing) {
    // Reconnection (or refresh): only refresh name/photo and mark as connected.
    return ok({
      ...state,
      players: state.players.map((p) => (p.id === who.id ? { ...p, name: who.name, avatarUrl: who.avatarUrl ?? null, connected: true } : p)),
      hostId: pickHost(state.players, state.hostId),
    });
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  const players = [...state.players, newPlayer(who.id, who.name, who.avatarUrl)];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: DominoState, id: string, connected: boolean): DominoState {
  if (!state.players.some((p) => p.id === id)) return state;
  return { ...state, players: state.players.map((p) => (p.id === id && !p.bot ? { ...p, connected } : p)) };
}

/** Leaves the lobby; during a match only marks as disconnected (a bot plays for them). */
export function removePlayer(state: DominoState, id: string): DominoState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

const BOT_NAMES = ["Robô Zeca", "Robô Bia", "Robô Tião", "Robô Dani"];

export function addBot(state: DominoState, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  let n = 1;
  while (state.players.some((p) => p.id === `${BOT_PREFIX}${n}`)) n++;
  return ok({ ...state, players: [...state.players, newPlayer(`${BOT_PREFIX}${n}`, BOT_NAMES[(n - 1) % BOT_NAMES.length], null, level)] });
}

export function setBotLevel(state: DominoState, botId: string, level: BotLevel): Result {
  if (!state.players.some((p) => p.id === botId && p.bot)) return fail("not_a_bot");
  return ok({ ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level } : p)) });
}

export function setTarget(state: DominoState, target: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(TARGET_OPTIONS as readonly number[]).includes(target)) return fail("bad_target");
  return ok({ ...state, target });
}

/** Swaps two seats (with 4 players that is how partnerships are chosen: 0+2 vs 1+3). */
export function swapSeats(state: DominoState, a: string, b: string): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  const i = state.players.findIndex((p) => p.id === a);
  const j = state.players.findIndex((p) => p.id === b);
  if (i === -1 || j === -1 || i === j) return fail("not_in_room");
  const players = [...state.players];
  [players[i], players[j]] = [players[j], players[i]];
  return ok({ ...state, players });
}

export function canStart(state: DominoState): boolean {
  return state.phase === "lobby" && state.players.length >= MIN_PLAYERS && state.players.length <= MAX_PLAYERS;
}

// ── The line ───────────────────────────────────────────────────────────────

export const currentPlayer = (state: DominoState): DominoPlayer | undefined => state.players[state.turn];

/** The two open ends (null while the line is empty). */
export function endsOf(chain: PlacedTile[]): Ends | null {
  if (chain.length === 0) return null;
  return { left: chain[0].left, right: chain[chain.length - 1].right };
}

/** Ends on which this tile fits. Empty line: any tile fits (reported as "right"). */
export function fitsSides(tile: number, ends: Ends | null): Side[] {
  if (!ends) return ["right"];
  const t = tileOf(tile);
  const out: Side[] = [];
  if (t.a === ends.left || t.b === ends.left) out.push("left");
  if (t.a === ends.right || t.b === ends.right) out.push("right");
  return out;
}

/** The player has to pick the end: fits both and the two ends show different numbers. */
export const needsSideChoice = (sides: Side[], ends: Ends | null) => sides.length === 2 && !!ends && ends.left !== ends.right;

export interface LegalMove {
  tile: number;
  sides: Side[];
}

/** Moves a hand has against these ends (ignores the opening rule). */
export function movesFor(hand: number[], ends: Ends | null): LegalMove[] {
  const out: LegalMove[] = [];
  for (const tile of hand) {
    const sides = fitsSides(tile, ends);
    if (sides.length > 0) out.push({ tile, sides });
  }
  return out;
}

/** What the player can play now (empty if it is not their turn). */
export function legalMoves(state: DominoState, playerId: string): LegalMove[] {
  if (state.phase !== "playing") return [];
  const p = currentPlayer(state);
  if (!p || p.id !== playerId) return [];
  if (state.chain.length === 0 && state.opening !== null) return p.hand.includes(state.opening) ? [{ tile: state.opening, sides: ["right"] }] : [];
  return movesFor(p.hand, endsOf(state.chain));
}

/** Can draw now: it is their turn, nothing fits and the boneyard has tiles. */
export function canDraw(state: DominoState, playerId: string): boolean {
  return state.phase === "playing" && currentPlayer(state)?.id === playerId && state.boneyard.length > 0 && legalMoves(state, playerId).length === 0;
}

/** Stuck: their turn, nothing fits and nothing to draw (the server passes for them). */
export function mustPass(state: DominoState, playerId: string): boolean {
  return state.phase === "playing" && currentPlayer(state)?.id === playerId && state.boneyard.length === 0 && legalMoves(state, playerId).length === 0;
}

/** Pips left in a hand. */
export const handPips = (hand: number[]) => hand.reduce((n, t) => n + pipsOf(t), 0);

/** The kind of batida this last tile makes against these ends. */
export function finishOf(tile: number, ends: Ends): FinishKind {
  const t = tileOf(tile);
  if (t.a === t.b) return ends.left === t.a && ends.right === t.a ? "cruzada" : "carroca";
  const both = (ends.left === t.a && ends.right === t.b) || (ends.left === t.b && ends.right === t.a);
  return both ? "laelo" : "simple";
}

/** Nobody can play anymore and there is nothing to draw. */
export function isBlocked(state: DominoState): boolean {
  if (state.chain.length === 0 || state.boneyard.length > 0) return false;
  const ends = endsOf(state.chain);
  return state.players.every((p) => movesFor(p.hand, ends).length === 0);
}

/** Puts a tile on the line (it must fit `side`). */
export function place(chain: PlacedTile[], start: number, tile: number, side: Side, by?: string): { chain: PlacedTile[]; start: number } {
  const ends = endsOf(chain);
  const t = tileOf(tile);
  const who = by ? { by } : {};
  if (!ends) return { chain: [{ tile, left: t.a, right: t.b, ...who }], start: 0 };
  if (side === "left") return { chain: [{ tile, left: otherHalf(tile, ends.left), right: ends.left, ...who }, ...chain], start: start + 1 };
  return { chain: [...chain, { tile, left: ends.right, right: otherHalf(tile, ends.right), ...who }], start };
}

const bump = (stats: Record<string, DominoStats> | undefined, id: string, field: keyof DominoStats, by = 1) => ({
  ...stats,
  [id]: { ...emptyStats(), ...stats?.[id], [field]: (stats?.[id]?.[field] ?? 0) + by },
});

const addLacks = (lacks: Record<string, number[]>, id: string, numbers: number[]) => ({
  ...lacks,
  [id]: [...new Set([...(lacks[id] ?? []), ...numbers])].sort((x, y) => x - y),
});

// ── Dealing ────────────────────────────────────────────────────────────────

/** Who opens the first hand of a match and with what (null tile = any). */
export function openingOf(hands: number[][]): { seat: number; tile: number; reason: OpeningReason } {
  const holder = (tile: number) => hands.findIndex((h) => h.includes(tile));
  const six = holder(DOUBLE_SIX);
  if (six !== -1) return { seat: six, tile: DOUBLE_SIX, reason: "six" };
  for (let d = 5; d >= 0; d--) {
    const tile = tileId(d, d);
    const seat = holder(tile);
    if (seat !== -1) return { seat, tile, reason: "double" };
  }
  // No double in any hand: the heaviest tile (sum, then the bigger half; it is unique).
  let best = -1;
  for (const h of hands) for (const t of h) if (best === -1 || pipsOf(t) > pipsOf(best) || (pipsOf(t) === pipsOf(best) && tileOf(t).b > tileOf(best).b)) best = t;
  return { seat: holder(best), tile: best, reason: "heaviest" };
}

function deal(state: DominoState, handNumber: number, rng: Rng): DominoState {
  const n = state.players.length;
  const deck = shuffle(
    TILES.map((t) => t.id),
    rng
  );
  const hands: number[][] = state.players.map((_, i) => deck.slice(i * HAND_SIZE, (i + 1) * HAND_SIZE));
  const boneyard = deck.slice(n * HAND_SIZE);

  let turn: number;
  let opening: number | null = null;
  let reason: OpeningReason;
  if (handNumber === 1) {
    const o = openingOf(hands);
    turn = o.seat;
    opening = o.tile;
    reason = o.reason;
  } else {
    turn = state.nextStarter ?? 0;
    reason = state.result?.kind === "trancou" && state.result.side === null ? "tie" : "winner";
  }

  return {
    ...state,
    phase: "playing",
    players: state.players.map((p, i) => ({ ...p, hand: hands[i] })),
    turn,
    chain: [],
    start: 0,
    boneyard,
    handNumber,
    opening,
    nextStarter: null,
    lastPlayer: null,
    lacks: {},
    result: null,
    events: [{ t: "deal", hand: handNumber, p: state.players[turn].id, reason }],
    eventSeq: state.eventSeq + 1,
  };
}

export function startGame(state: DominoState, rng: Rng = Math.random): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  if (state.players.length > MAX_PLAYERS) return fail("room_full");
  const fresh: DominoState = {
    ...state,
    scores: Array.from({ length: sideCount(state.players.length) }, () => 0),
    winnerSide: null,
    standings: null,
    gameNumber: state.gameNumber + 1,
    stats: {},
    result: null,
    nextStarter: null,
  };
  return ok(deal(fresh, 1, rng));
}

/** Back to the lobby after the match (rematch), keeping bots and whoever is still connected. */
export function returnToLobby(state: DominoState): DominoState {
  const players = state.players.filter((p) => p.bot || p.connected).map((p) => ({ ...p, hand: [] }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    turn: 0,
    chain: [],
    start: 0,
    boneyard: [],
    scores: [],
    handNumber: 0,
    opening: null,
    nextStarter: null,
    lastPlayer: null,
    lacks: {},
    result: null,
    events: [],
    winnerSide: null,
    standings: null,
  };
}

// ── Playing ────────────────────────────────────────────────────────────────

function buildStandings(state: DominoState): Standing[] {
  const n = state.players.length;
  return state.players
    .map((p, seat) => ({
      ...emptyStats(),
      ...state.stats?.[p.id],
      playerId: p.id,
      name: p.name,
      side: sideOf(n, seat),
      sidePoints: state.scores[sideOf(n, seat)] ?? 0,
    }))
    .sort((a, b) => b.sidePoints - a.sidePoints || a.side - b.side || b.points - a.points);
}

/** Ends the hand as blocked: lowest pip count wins 1 point (a tie scores nothing). */
function lockHand(state: DominoState): DominoState {
  const n = state.players.length;
  const sums = Array.from({ length: sideCount(n) }, (_, side) => seatsOfSide(n, side).reduce((acc, seat) => acc + handPips(state.players[seat].hand), 0));
  const min = Math.min(...sums);
  const lowest = sums.map((s, i) => (s === min ? i : -1)).filter((i) => i !== -1);
  const side = lowest.length === 1 ? lowest[0] : null;
  let nextStarter = state.lastPlayer ?? state.turn;
  let stats = state.stats;
  const scores = [...state.scores];
  if (side !== null) {
    scores[side] += 1;
    // Starts the next hand: the winning side's player with the fewest pips (tie: whoever played last, then the lower seat).
    const seats = seatsOfSide(n, side);
    const pips = (seat: number) => handPips(state.players[seat].hand);
    const best = Math.min(...seats.map(pips));
    const candidates = seats.filter((seat) => pips(seat) === best);
    nextStarter = candidates.includes(state.lastPlayer ?? -1) ? state.lastPlayer! : candidates[0];
    stats = bump(stats, state.players[nextStarter].id, "points");
  }
  const event: DominoEvent = { t: "trancou", sums, side, points: side === null ? 0 : 1 };
  return {
    ...state,
    phase: "hand_over",
    scores,
    stats,
    nextStarter,
    result: { kind: "trancou", sums, side, points: side === null ? 0 : 1 },
    events: [...state.events, event],
  };
}

/** After a move that did not end the hand: lock check, then the next seat. */
function advanceTurn(state: DominoState): DominoState {
  if (isBlocked(state)) return lockHand(state);
  return { ...state, turn: (state.turn + 1) % state.players.length };
}

export function playTile(state: DominoState, playerId: string, tile: number, side?: Side): Result {
  if (state.phase !== "playing") return fail("not_playing");
  const me = currentPlayer(state);
  if (!me || me.id !== playerId) return fail("not_your_turn");
  if (!Number.isInteger(tile) || tile < 0 || tile >= TILE_COUNT || !me.hand.includes(tile)) return fail("not_in_hand");
  if (side !== undefined && side !== "left" && side !== "right") return fail("bad_side");
  if (state.chain.length === 0 && state.opening !== null && tile !== state.opening) return fail("must_open");
  const ends = endsOf(state.chain);
  const sides = fitsSides(tile, ends);
  if (sides.length === 0) return fail("illegal_tile");

  let chosen: Side;
  if (!ends) chosen = "right";
  else if (side !== undefined) {
    if (!sides.includes(side)) return fail("illegal_tile");
    chosen = side;
  } else if (sides.length === 1) chosen = sides[0];
  else if (ends.left !== ends.right) return fail("choose_side");
  else {
    // Same number on both ends: the choice does not change the game; grow the shorter arm.
    chosen = state.start < state.chain.length - 1 - state.start ? "left" : "right";
  }

  const placed = place(state.chain, state.start, tile, chosen, me.id);
  const hand = me.hand.filter((t) => t !== tile);
  const players = state.players.map((p) => (p.id === me.id ? { ...p, hand } : p));
  const events: DominoEvent[] = [{ t: "play", p: me.id, tile, side: chosen }];
  let stats = bump(state.stats, me.id, "played");
  const base: DominoState = {
    ...state,
    players,
    chain: placed.chain,
    start: placed.start,
    opening: null,
    lastPlayer: state.turn,
    events,
    stats,
    eventSeq: state.eventSeq + 1,
  };

  if (hand.length === 0) {
    // Batida: the kind depends on the ends BEFORE the tile went down.
    const finish: FinishKind = ends ? finishOf(tile, ends) : "simple";
    const points = FINISH_POINTS[finish];
    const n = state.players.length;
    const mySide = sideOf(n, state.turn);
    const scores = [...state.scores];
    scores[mySide] += points;
    stats = bump(bump(stats, me.id, finish), me.id, "points", points);
    return ok({
      ...base,
      phase: "hand_over",
      scores,
      stats,
      nextStarter: state.turn,
      result: { kind: "batida", playerId: me.id, side: mySide, finish, points, tile },
      events: [...events, { t: "batida", p: me.id, finish, points }],
    });
  }
  return ok(advanceTurn(base));
}

/** Draws from the boneyard until a tile fits (or it runs out): one click, as many tiles as needed. */
export function drawTiles(state: DominoState, playerId: string): Result {
  if (state.phase !== "playing") return fail("not_playing");
  const me = currentPlayer(state);
  if (!me || me.id !== playerId) return fail("not_your_turn");
  if (legalMoves(state, playerId).length > 0) return fail("can_play");
  if (state.boneyard.length === 0) return fail("boneyard_empty");

  const ends = endsOf(state.chain);
  const boneyard = [...state.boneyard];
  const hand = [...me.hand];
  let n = 0;
  while (boneyard.length > 0) {
    const t = boneyard.pop()!;
    hand.push(t);
    n++;
    if (fitsSides(t, ends).length > 0) break;
  }
  const players = state.players.map((p) => (p.id === me.id ? { ...p, hand } : p));
  // Whoever draws had neither end number (and only the last tile drawn can have one: they will have to play it).
  const lacks = ends ? addLacks(state.lacks, me.id, [ends.left, ends.right]) : state.lacks;
  const next: DominoState = {
    ...state,
    players,
    boneyard,
    lacks,
    events: [{ t: "draw", p: me.id, n }],
    eventSeq: state.eventSeq + 1,
    stats: bump(state.stats, me.id, "drawn", n),
  };
  // Boneyard ran out with nothing that fits: maybe nobody can play anymore.
  return ok(isBlocked(next) ? lockHand(next) : next);
}

/** Pass ("toca"): only when nothing fits and there is nothing to draw. */
export function passTurn(state: DominoState, playerId: string): Result {
  if (state.phase !== "playing") return fail("not_playing");
  const me = currentPlayer(state);
  if (!me || me.id !== playerId) return fail("not_your_turn");
  if (legalMoves(state, playerId).length > 0) return fail("can_play");
  if (state.boneyard.length > 0) return fail("must_draw");
  const ends = endsOf(state.chain);
  const next: DominoState = {
    ...state,
    lacks: ends ? addLacks(state.lacks, me.id, [ends.left, ends.right]) : state.lacks,
    events: [{ t: "pass", p: me.id }],
    eventSeq: state.eventSeq + 1,
    stats: bump(state.stats, me.id, "passes"),
  };
  return ok(advanceTurn(next));
}

/** Side that reached the target (null = the match goes on). */
export const sideAtTarget = (state: DominoState): number | null => {
  const i = state.scores.findIndex((s) => s >= state.target);
  return i === -1 ? null : i;
};

/** After the reveal of a finished hand: next hand, or the end of the match. */
export function nextHand(state: DominoState, rng: Rng = Math.random): Result {
  if (state.phase !== "hand_over") return fail("not_hand_over");
  const winner = sideAtTarget(state);
  if (winner !== null) {
    const over: DominoState = { ...state, phase: "game_over", winnerSide: winner, events: [], eventSeq: state.eventSeq + 1 };
    return ok({ ...over, standings: buildStandings(over) });
  }
  return ok(deal(state, state.handNumber + 1, rng));
}

// ── What each client sees ──────────────────────────────────────────────────

export interface DominoPlayerView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  /** How many tiles they hold (the other hands never leave the server). */
  tiles: number;
  side: number;
}

export interface DominoView {
  phase: DominoPhase;
  players: DominoPlayerView[];
  hostId: string | null;
  target: number;
  turn: number;
  chain: PlacedTile[];
  start: number;
  ends: Ends | null;
  /** How many tiles sleep in the boneyard (never which ones). */
  boneyard: number;
  scores: number[];
  handNumber: number;
  /** MY hand (empty for spectators). */
  hand: number[];
  /** What I can play now. */
  legal: LegalMove[];
  canDraw: boolean;
  /** My turn and I am stuck: the server passes for me in a moment. */
  autoPass: boolean;
  /** Every hand, face up: only after a hand ends. */
  revealed: Record<string, number[]> | null;
  lacks: Record<string, number[]>;
  result: HandResult | null;
  events: DominoEvent[];
  eventSeq: number;
  winnerSide: number | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export function toView(state: DominoState, viewerId: string | null): DominoView {
  const n = state.players.length;
  const me = state.players.find((p) => p.id === viewerId);
  const reveal = state.phase === "hand_over" || (state.phase === "game_over" && state.result !== null);
  return {
    phase: state.phase,
    players: state.players.map((p, seat) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      bot: p.bot,
      connected: p.connected,
      tiles: p.hand.length,
      side: sideOf(n, seat),
    })),
    hostId: state.hostId,
    target: state.target,
    turn: state.turn,
    chain: state.chain,
    start: state.start,
    ends: endsOf(state.chain),
    boneyard: state.boneyard.length,
    scores: state.scores,
    handNumber: state.handNumber,
    hand: me ? [...me.hand] : [],
    legal: me ? legalMoves(state, me.id) : [],
    canDraw: !!me && canDraw(state, me.id),
    autoPass: !!me && mustPass(state, me.id),
    revealed: reveal ? Object.fromEntries(state.players.map((p) => [p.id, [...p.hand]])) : null,
    lacks: state.lacks,
    result: state.result,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerSide: state.winnerSide,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
