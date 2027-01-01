// Rules of Memória (the classic pairs game, 2 to 6 people) as pure functions over a MemoriaState, same mold as the other
// games: the room server (party/memoria.ts) is the authority and runs this code.
//
//  • On your turn, flip two cards. A pair is yours and you go again; two different ones go back down and the turn passes.
//  • Whoever has the most pairs wins; a tie goes to the longest run of pairs, then to whoever missed less.
//
// What is under a card that is down never leaves the server: toView only sends the faces of what is up or already taken.

import { DeckId, FACES, isDeck } from "./decks";
import { BOT_MEMORY, TIMING } from "./timing";

export type BotLevel = "easy" | "medium" | "hard";
export const BOT_LEVELS: readonly BotLevel[] = ["easy", "medium", "hard"];
export type MemoriaPhase = "lobby" | "playing" | "game_over";

export const BOT_PREFIX = "bot:";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Pairs on the board: 16, 24, 36 or 48 cards. */
export const PAIR_CHOICES = [8, 12, 18, 24] as const;
export const DEFAULT_PAIRS = 12;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const MEMORIA_VERSION = 1;

type Rng = () => number;
export interface Ctx {
  rng: Rng;
  now: number;
}

export interface MemoriaPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  pairs: number;
  misses: number;
  /** Pairs in a row right now, and the best run of the match. */
  run: number;
  best: number;
}

export type MemoriaEvent =
  | { t: "start"; p: string; pairs: number }
  | { t: "flip"; p: string; at: number }
  | { t: "pair"; p: string; face: number; run: number }
  | { t: "miss"; p: string }
  | { t: "pass"; p: string };

export interface Standing {
  playerId: string;
  name: string;
  pairs: number;
  misses: number;
  best: number;
}

export interface MemoriaState {
  version: number;
  phase: MemoriaPhase;
  players: MemoriaPlayer[];
  hostId: string | null;
  deck: DeckId;
  pairs: number;
  /** The face at each position, SECRET while it is down. */
  board: number[];
  /** Who took the card at each position. */
  taken: (string | null)[];
  /** Positions up right now (0 to 2). With 2 the table is only looking. */
  open: number[];
  turn: number;
  /** Until when (server clock) the current person can flip. */
  deadline: number;
  /** What each bot remembers (positions), server secret. */
  memory: Record<string, number[]>;
  events: MemoriaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export type Result = { ok: true; state: MemoriaState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: MemoriaState): Result => ({ ok: true, state });

export function createLobby(): MemoriaState {
  return {
    version: MEMORIA_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    deck: "bichos",
    pairs: DEFAULT_PAIRS,
    board: [],
    taken: [],
    open: [],
    turn: 0,
    deadline: 0,
    memory: {},
    events: [],
    eventSeq: 0,
    winnerId: null,
    standings: null,
    gameNumber: 0,
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: MemoriaPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current && !p.bot)) return current;
  return players.find((p) => !p.bot)?.id ?? null;
}

const ZERO = { pairs: 0, misses: 0, run: 0, best: 0 };

export function joinLobby(state: MemoriaState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
  const avatarUrl = who.avatarUrl ?? null;
  if (state.players.some((p) => p.id === who.id)) {
    return ok({
      ...state,
      players: state.players.map((p) => (p.id === who.id ? { ...p, name: who.name, avatarUrl, connected: true } : p)),
      hostId: pickHost(state.players, state.hostId),
    });
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  const players = [...state.players, { id: who.id, name: who.name, avatarUrl, connected: true, ...ZERO }];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: MemoriaState, id: string, connected: boolean): MemoriaState {
  const p = state.players.find((x) => x.id === id && !x.bot);
  if (!p || p.connected === connected) return state;
  return { ...state, players: state.players.map((x) => (x.id === id ? { ...x, connected } : x)) };
}

/** Removes from the lobby; in a running match it only marks as disconnected (their turns are skipped). */
export function removePlayer(state: MemoriaState, id: string): MemoriaState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

const BOT_NAMES = ["Robô Caju", "Robô Pitanga", "Robô Umbu", "Robô Jaca", "Robô Cajá", "Robô Açaí"];

export function addBot(state: MemoriaState, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level)) return fail("bad_level");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  let n = 1;
  while (state.players.some((p) => p.id === `${BOT_PREFIX}${n}`)) n++;
  const bot: MemoriaPlayer = { id: `${BOT_PREFIX}${n}`, name: BOT_NAMES[(n - 1) % BOT_NAMES.length], avatarUrl: null, bot: level, connected: true, ...ZERO };
  return ok({ ...state, players: [...state.players, bot] });
}

export function setBotLevel(state: MemoriaState, botId: string, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level)) return fail("bad_level");
  if (!state.players.some((p) => p.id === botId && p.bot)) return fail("not_a_bot");
  return ok({ ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level } : p)) });
}

export function setDeck(state: MemoriaState, deck: unknown): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  return isDeck(deck) ? ok({ ...state, deck }) : fail("bad_deck");
}

export function setPairs(state: MemoriaState, pairs: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  return (PAIR_CHOICES as readonly number[]).includes(pairs) ? ok({ ...state, pairs }) : fail("bad_pairs");
}

export const canStart = (state: MemoriaState) => state.phase === "lobby" && state.players.length >= MIN_PLAYERS;

// ── The match ──────────────────────────────────────────────────────────────

function shuffled<T>(items: T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function startGame(state: MemoriaState, { rng, now }: Ctx): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  const faces = shuffled(Array.from({ length: FACES }, (_, i) => i), rng).slice(0, state.pairs);
  const turn = Math.floor(rng() * state.players.length);
  return ok({
    ...state,
    phase: "playing",
    players: state.players.map((p) => ({ ...p, ...ZERO })),
    board: shuffled([...faces, ...faces], rng),
    taken: Array.from({ length: state.pairs * 2 }, () => null),
    open: [],
    turn,
    deadline: now + TIMING.FLIP_MS,
    memory: {},
    winnerId: null,
    standings: null,
    gameNumber: state.gameNumber + 1,
    events: [{ t: "start", p: state.players[turn].id, pairs: state.pairs }],
    eventSeq: state.eventSeq + 1,
  });
}

/** Goes back to the lobby after the match (rematch), keeping the bots, the settings and whoever is still connected. */
export function returnToLobby(state: MemoriaState): MemoriaState {
  const players = state.players.filter((p) => p.connected).map((p) => ({ ...p, ...ZERO }));
  return { ...createLobby(), deck: state.deck, pairs: state.pairs, players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, gameNumber: state.gameNumber };
}

export const currentPlayer = (state: MemoriaState): MemoriaPlayer | undefined => (state.phase === "playing" ? state.players[state.turn] : undefined);
export const canFlip = (state: MemoriaState, id: string) => currentPlayer(state)?.id === id && state.open.length < 2;

/** Every bot has its chance to memorize the card that has just been shown. */
function remember(state: MemoriaState, at: number, rng: Rng): Record<string, number[]> {
  const memory = { ...state.memory };
  for (const p of state.players) {
    if (p.bot && rng() < BOT_MEMORY[p.bot] && !memory[p.id]?.includes(at)) memory[p.id] = [...(memory[p.id] ?? []), at];
  }
  return memory;
}

export function flip(state: MemoriaState, id: string, at: number, { rng, now }: Ctx): Result {
  if (state.phase !== "playing") return fail("not_playing");
  if (currentPlayer(state)?.id !== id) return fail("not_your_turn");
  if (state.open.length >= 2) return fail("wait");
  if (!Number.isInteger(at) || at < 0 || at >= state.board.length || state.taken[at] !== null || state.open.includes(at)) return fail("bad_card");

  const open = [...state.open, at];
  const next: MemoriaState = {
    ...state,
    open,
    memory: remember(state, at, rng),
    deadline: now + TIMING.FLIP_MS,
    events: [{ t: "flip", p: id, at }],
    eventSeq: state.eventSeq + 1,
  };
  if (open.length < 2) return ok(next);

  const face = state.board[at];
  const pair = state.board[open[0]] === face;
  const me = currentPlayer(state)!;
  const run = pair ? me.run + 1 : 0;
  const after = pair ? { pairs: me.pairs + 1, run, best: Math.max(me.best, run) } : { misses: me.misses + 1, run };
  return ok({
    ...next,
    players: state.players.map((p) => (p.id === id ? { ...p, ...after } : p)),
    taken: pair ? state.taken.map((t, i) => (open.includes(i) ? id : t)) : state.taken,
    events: [...next.events, pair ? { t: "pair", p: id, face, run } : { t: "miss", p: id }],
  });
}

/** After the table looked at the two cards: they go down (or stay with whoever took them) and the match goes on. */
export function settle(state: MemoriaState, now: number): Result {
  if (state.phase !== "playing" || state.open.length < 2) return fail("not_now");
  const pair = state.taken[state.open[0]] !== null;
  const next: MemoriaState = { ...state, open: [], events: [], deadline: now + TIMING.FLIP_MS };
  if (!pair) return ok({ ...next, turn: (state.turn + 1) % state.players.length });
  return ok(state.taken.every((t) => t !== null) ? finish(next) : next);
}

/** Time ran out, or whoever should play is gone. */
export function passTurn(state: MemoriaState, now: number): Result {
  const p = currentPlayer(state);
  if (!p || state.open.length >= 2) return fail("not_now");
  return ok({
    ...state,
    players: state.players.map((x) => (x.id === p.id ? { ...x, run: 0 } : x)),
    open: [],
    turn: (state.turn + 1) % state.players.length,
    deadline: now + TIMING.FLIP_MS,
    events: [{ t: "pass", p: p.id }],
    eventSeq: state.eventSeq + 1,
  });
}

function finish(state: MemoriaState): MemoriaState {
  const standings: Standing[] = state.players
    .map((p) => ({ playerId: p.id, name: p.name, pairs: p.pairs, misses: p.misses, best: p.best }))
    .sort((a, b) => b.pairs - a.pairs || b.best - a.best || a.misses - b.misses);
  return { ...state, phase: "game_over", deadline: 0, standings, winnerId: standings[0].playerId, eventSeq: state.eventSeq + 1 };
}

export const refreshClock = (state: MemoriaState, now: number): MemoriaState => (state.phase === "playing" ? { ...state, deadline: now + TIMING.FLIP_MS } : state);

// ── Bots ───────────────────────────────────────────────────────────────────

/** Where the bot flips next: a pair it knows, the match of the card that is up, or a card nobody has shown it yet. */
export function chooseFlip(state: MemoriaState, id: string, rng: Rng): number {
  const down = state.board.flatMap((_, i) => (state.taken[i] === null && !state.open.includes(i) ? [i] : []));
  const known = (state.memory[id] ?? []).filter((i) => down.includes(i));
  const pick = (from: number[]) => from[Math.floor(rng() * from.length)];
  if (state.open.length === 1) {
    const match = known.find((i) => state.board[i] === state.board[state.open[0]]);
    if (match !== undefined) return match;
  } else {
    const first = known.find((i) => known.some((j) => j !== i && state.board[j] === state.board[i]));
    if (first !== undefined) return first;
  }
  const fresh = down.filter((i) => !known.includes(i));
  return pick(fresh.length > 0 ? fresh : down);
}

// ── What the clients see ───────────────────────────────────────────────────

export interface MemoriaView {
  phase: MemoriaPhase;
  players: MemoriaPlayer[];
  hostId: string | null;
  deck: DeckId;
  pairs: number;
  /** The face at each position; null = down (nobody but the server knows). */
  faces: (number | null)[];
  taken: (string | null)[];
  open: number[];
  /** Id of whoever plays. */
  turn: string | null;
  canFlip: boolean;
  deadline: number;
  events: MemoriaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export function toView(state: MemoriaState, viewerId: string | null): MemoriaView {
  return {
    phase: state.phase,
    players: state.players,
    hostId: state.hostId,
    deck: state.deck,
    pairs: state.pairs,
    faces: state.board.map((face, i) => (state.taken[i] !== null || state.open.includes(i) ? face : null)),
    taken: state.taken,
    open: state.open,
    turn: currentPlayer(state)?.id ?? null,
    canFlip: viewerId !== null && canFlip(state, viewerId),
    deadline: state.deadline,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
