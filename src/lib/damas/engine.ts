// A match of Damas (Brazilian draughts, 2 people) as pure functions over a DamasState: the seats, whose turn it is, how
// it ends. The rules of the board are in board.ts. Everything is public: there is no secret to keep from the clients.

import { Board, Move, Side, applyMove, countOf, crowns, isKing, legalMoves, other, startBoard } from "./board";
import { TIMING } from "./timing";

export type BotLevel = "easy" | "medium" | "hard";
export const BOT_LEVELS: readonly BotLevel[] = ["easy", "medium", "hard"];
export type DamasPhase = "lobby" | "playing" | "game_over";

export const BOT_PREFIX = "bot:";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 2;
/** Moves in a row (of both sides) with kings only and no capture: a draw. */
export const QUIET_LIMIT = 40;
/** The same position this many times: a draw. */
export const REPEAT_LIMIT = 3;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const DAMAS_VERSION = 1;

export interface DamasPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  /** When they dropped (server clock); 0 = here. */
  awaySince: number;
  /** Matches won in this room. */
  wins: number;
}

/** Why it ended. `stuck` = no pieces left or none can move. */
export type EndReason = "stuck" | "resigned" | "away" | "quiet" | "repeat";

export type DamasEvent =
  | { t: "start"; white: string }
  | { t: "move"; p: string; side: Side; from: number; to: number; captured: number; crowned: boolean }
  | { t: "end"; reason: EndReason; winner: string | null };

export interface DamasState {
  version: number;
  phase: DamasPhase;
  players: DamasPlayer[];
  hostId: string | null;
  board: Board;
  /** Who plays white (white starts); swaps on every rematch. */
  whiteId: string | null;
  turn: Side;
  /** The last move, for the screen to animate and highlight. */
  last: Move | null;
  moveNo: number;
  quiet: number;
  /** Positions already seen (board + turn) and how many times, since the last capture or man move. */
  seen: Record<string, number>;
  events: DamasEvent[];
  eventSeq: number;
  /** null in a finished match = a draw. */
  winnerId: string | null;
  reason: EndReason | null;
  gameNumber: number;
}

export type Result = { ok: true; state: DamasState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: DamasState): Result => ({ ok: true, state });

export function createLobby(): DamasState {
  return {
    version: DAMAS_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    board: startBoard(),
    whiteId: null,
    turn: "white",
    last: null,
    moveNo: 0,
    quiet: 0,
    seen: {},
    events: [],
    eventSeq: 0,
    winnerId: null,
    reason: null,
    gameNumber: 0,
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: DamasPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current && !p.bot)) return current;
  return players.find((p) => !p.bot)?.id ?? null;
}

export function joinLobby(state: DamasState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
  const avatarUrl = who.avatarUrl ?? null;
  if (state.players.some((p) => p.id === who.id)) {
    return ok({
      ...state,
      players: state.players.map((p) => (p.id === who.id ? { ...p, name: who.name, avatarUrl, connected: true, awaySince: 0 } : p)),
      hostId: pickHost(state.players, state.hostId),
    });
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  const players = [...state.players, { id: who.id, name: who.name, avatarUrl, connected: true, awaySince: 0, wins: 0 }];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: DamasState, id: string, connected: boolean, now: number): DamasState {
  const p = state.players.find((x) => x.id === id && !x.bot);
  if (!p || p.connected === connected) return state;
  return { ...state, players: state.players.map((x) => (x.id === id ? { ...x, connected, awaySince: connected ? 0 : now } : x)) };
}

/** Removes from the lobby; in a running match it only marks as gone. */
export function removePlayer(state: DamasState, id: string, now: number): DamasState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false, now);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

const BOT_NAME: Record<BotLevel, string> = { easy: "Robô Peão", medium: "Robô Diagonal", hard: "Robô Dama" };

export function addBot(state: DamasState, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level)) return fail("bad_level");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  return ok({ ...state, players: [...state.players, { id: `${BOT_PREFIX}1`, name: BOT_NAME[level], avatarUrl: null, bot: level, connected: true, awaySince: 0, wins: 0 }] });
}

export function setBotLevel(state: DamasState, botId: string, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level)) return fail("bad_level");
  if (!state.players.some((p) => p.id === botId && p.bot)) return fail("not_a_bot");
  return ok({ ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level, name: BOT_NAME[level] } : p)) });
}

export const canStart = (state: DamasState) => state.phase === "lobby" && state.players.length === MAX_PLAYERS;

// ── The match ──────────────────────────────────────────────────────────────

/** A position: the board and who plays. */
export const keyOf = (board: Board, turn: Side) => `${turn[0]}${board.join("")}`;

export function startGame(state: DamasState, rng: () => number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!canStart(state)) return fail("not_enough_players");
  // The first match draws who gets white; the next ones take turns.
  const before = state.players.findIndex((p) => p.id === state.whiteId);
  const white = state.players[before === -1 ? Math.floor(rng() * 2) : 1 - before];
  const board = startBoard();
  return ok({
    ...state,
    phase: "playing",
    board,
    whiteId: white.id,
    turn: "white",
    last: null,
    moveNo: 0,
    quiet: 0,
    seen: { [keyOf(board, "white")]: 1 },
    winnerId: null,
    reason: null,
    gameNumber: state.gameNumber + 1,
    events: [{ t: "start", white: white.id }],
    eventSeq: state.eventSeq + 1,
  });
}

/** Goes back to the lobby after the match (rematch), keeping whoever is still here, the score and who had white. */
export function returnToLobby(state: DamasState): DamasState {
  const players = state.players.filter((p) => p.connected);
  return { ...createLobby(), players, hostId: pickHost(players, state.hostId), whiteId: state.whiteId, eventSeq: state.eventSeq, gameNumber: state.gameNumber };
}

export const sideOfPlayer = (state: DamasState, id: string): Side | null => (!state.players.some((p) => p.id === id) || !state.whiteId ? null : id === state.whiteId ? "white" : "black");
export const playerOfSide = (state: Pick<DamasState, "players" | "whiteId">, side: Side): DamasPlayer | undefined => state.players.find((p) => (p.id === state.whiteId) === (side === "white"));

function end(state: DamasState, winnerId: string | null, reason: EndReason): DamasState {
  return {
    ...state,
    phase: "game_over",
    winnerId,
    reason,
    players: state.players.map((p) => (p.id === winnerId ? { ...p, wins: p.wins + 1 } : p)),
    events: [...state.events, { t: "end", reason, winner: winnerId }],
  };
}

/** `path` = every square the piece lands on, in order: two captures may start and end on the same squares. */
export function playMove(state: DamasState, id: string, from: number, path: number[]): Result {
  if (state.phase !== "playing") return fail("not_playing");
  if (playerOfSide(state, state.turn)?.id !== id) return fail("not_your_turn");
  const legal = legalMoves(state.board, state.turn);
  const move = legal.find((m) => m.from === from && m.path.length === path.length && m.path.every((sq, i) => sq === path[i]));
  if (!move) return fail(legal[0]?.captured.length > 0 ? "must_capture" : "illegal_move");

  const crowned = crowns(state.board, move);
  const quietMove = move.captured.length === 0 && isKing(state.board[from]);
  const board = applyMove(state.board, move);
  const turn = other(state.turn);
  const key = keyOf(board, turn);
  // A capture or a man's step can't be undone: no earlier position can come back.
  const seen = quietMove ? { ...state.seen, [key]: (state.seen[key] ?? 0) + 1 } : { [key]: 1 };
  const next: DamasState = {
    ...state,
    board,
    turn,
    last: move,
    moveNo: state.moveNo + 1,
    quiet: quietMove ? state.quiet + 1 : 0,
    seen,
    events: [{ t: "move", p: id, side: state.turn, from, to: path[path.length - 1], captured: move.captured.length, crowned }],
    eventSeq: state.eventSeq + 1,
  };
  if (legalMoves(board, turn).length === 0) return ok(end(next, id, "stuck"));
  if (seen[key] >= REPEAT_LIMIT) return ok(end(next, null, "repeat"));
  if (next.quiet >= QUIET_LIMIT) return ok(end(next, null, "quiet"));
  return ok(next);
}

export function resign(state: DamasState, id: string): Result {
  if (state.phase !== "playing") return fail("not_playing");
  const rival = state.players.find((p) => p.id !== id);
  if (!rival || !state.players.some((p) => p.id === id)) return fail("not_in_room");
  return ok(end({ ...state, events: [], eventSeq: state.eventSeq + 1 }, rival.id, "resigned"));
}

/** The other person has been gone for too long: whoever stayed takes the match. */
export function claimWin(state: DamasState, id: string, now: number): Result {
  if (state.phase !== "playing") return fail("not_playing");
  const rival = state.players.find((p) => p.id !== id);
  if (!rival || !state.players.some((p) => p.id === id)) return fail("not_in_room");
  if (rival.connected || now - rival.awaySince < TIMING.AWAY_MS) return fail("still_waiting");
  return ok(end({ ...state, events: [], eventSeq: state.eventSeq + 1 }, id, "away"));
}

// ── What the clients see ───────────────────────────────────────────────────

export interface DamasView {
  phase: DamasPhase;
  players: DamasPlayer[];
  hostId: string | null;
  board: Board;
  whiteId: string | null;
  turn: Side;
  /** My side; null = only watching. */
  mySide: Side | null;
  /** My legal moves, empty when it is not my turn. */
  moves: Move[];
  last: Move | null;
  moveNo: number;
  /** Pieces left. */
  left: Record<Side, number>;
  /** Moves until the draw by lack of progress, once it is close; null otherwise. */
  drawIn: number | null;
  events: DamasEvent[];
  eventSeq: number;
  winnerId: string | null;
  reason: EndReason | null;
  gameNumber: number;
}

export function toView(state: DamasState, viewerId: string | null): DamasView {
  const mySide = viewerId === null || state.phase === "lobby" ? null : sideOfPlayer(state, viewerId);
  return {
    phase: state.phase,
    players: state.players,
    hostId: state.hostId,
    board: state.board,
    whiteId: state.whiteId,
    turn: state.turn,
    mySide,
    moves: state.phase === "playing" && mySide === state.turn ? legalMoves(state.board, state.turn) : [],
    last: state.last,
    moveNo: state.moveNo,
    left: { white: countOf(state.board, "white"), black: countOf(state.board, "black") },
    drawIn: state.phase === "playing" && state.quiet >= QUIET_LIMIT / 2 ? QUIET_LIMIT - state.quiet : null,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    reason: state.reason,
    gameNumber: state.gameNumber,
  };
}
