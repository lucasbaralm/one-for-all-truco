// Ludo rules as pure functions over a LudoState, the same pattern as
// Fodinha's state-machine.ts: the server (party/ludo.ts) and the local mode
// against bots run exactly this code, so they never diverge.
//
// Implemented rules (the most common in Brazil):
//  • You need a 6 to take a piece out of the base.
//  • Rolling a 6 gives another roll; three 6s in a row lose the turn.
//  • Landing on a square with a lone enemy piece sends it back to the base
//    (and gives another roll). Safe squares (exits and stars) do not capture.
//  • Two pieces of the same color on the same square form a barrier: they cannot
//    be captured.
//  • Reaching home (56) needs the exact number and also gives another roll.
//  • Whoever gets all 4 pieces home first wins.

import {
  COLORS,
  FINISHED,
  IN_BASE,
  LudoColor,
  PIECES_PER_PLAYER,
  isOnRing,
  isSafeRingIndex,
  ringIndexOf,
} from "./board";

export type BotLevel = "easy" | "medium" | "hard";
export type LudoPhase = "lobby" | "rolling" | "moving" | "game_over";
export type ExtraReason = "six" | "capture" | "home";

export const BOT_PREFIX = "bot:";
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;

export interface LudoPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  color: LudoColor;
  /** Filled in when controlled by the server/local mode (AI level). */
  bot?: BotLevel;
  connected: boolean;
  /** 4 pieces: -1 base, 0..50 ring, 51..55 final stretch, 56 home. */
  pieces: number[];
}

export interface LudoMove {
  piece: number;
  from: number;
  to: number;
}

export interface Capture {
  playerId: string;
  piece: number;
  /** Progress the captured piece had (relative to ITS color). */
  from: number;
}

export interface LastRoll {
  seq: number;
  playerId: string;
  value: number;
  forfeited: boolean;
}

export interface LastMove {
  seq: number;
  playerId: string;
  piece: number;
  from: number;
  to: number;
  dice: number;
  captures: Capture[];
  finished: boolean;
}

/** Per-player match numbers (only for the end-of-game screen, they do not touch the rules). */
export interface LudoStats {
  rolls: number;
  sixes: number;
  /** Enemy pieces this player sent back to the base. */
  captures: number;
  /** Pieces of this player that were sent back to the base. */
  captured: number;
}

export const emptyStats = (): LudoStats => ({ rolls: 0, sixes: 0, captures: 0, captured: 0 });

export interface Standing extends LudoStats {
  playerId: string;
  name: string;
  color: LudoColor;
  finished: number;
  progress: number;
}

export interface LudoState {
  phase: LudoPhase;
  players: LudoPlayer[];
  hostId: string | null;
  /** Index (in players) of whose turn it is. */
  turn: number;
  dice: number | null;
  sixStreak: number;
  /** The last 6 was the third in a row: the move is lost. */
  forfeit: boolean;
  rollSeq: number;
  moveSeq: number;
  lastRoll: LastRoll | null;
  lastMove: LastMove | null;
  /** Why the current player plays again (null = normal turn). */
  extraTurn: ExtraReason | null;
  winnerId: string | null;
  standings: Standing[] | null;
  /** Goes up every match started, the UI uses it to reset animations. */
  gameNumber: number;
  /** Per-player stats (absent in rooms saved before this field existed). */
  stats?: Record<string, LudoStats>;
}

export type Result = { ok: true; state: LudoState } | { ok: false; error: string };

const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: LudoState): Result => ({ ok: true, state });

export const isBotId = (id: string) => id.startsWith(BOT_PREFIX);

export function freshPieces(): number[] {
  return Array.from({ length: PIECES_PER_PLAYER }, () => IN_BASE);
}

export function createLobby(): LudoState {
  return {
    phase: "lobby",
    players: [],
    hostId: null,
    turn: 0,
    dice: null,
    sixStreak: 0,
    forfeit: false,
    rollSeq: 0,
    moveSeq: 0,
    lastRoll: null,
    lastMove: null,
    extraTurn: null,
    winnerId: null,
    standings: null,
    gameNumber: 0,
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

// With 2 players the default second color is the opposite one (blue), as on the physical board.
const COLOR_PICK_ORDER: LudoColor[] = ["red", "blue", "green", "yellow"];

function firstFreeColor(players: LudoPlayer[]): LudoColor | null {
  return COLOR_PICK_ORDER.find((c) => !players.some((p) => p.color === c)) ?? null;
}

function pickHost(players: LudoPlayer[], current: string | null): string | null {
  const stillHere = players.find((p) => p.id === current && !p.bot);
  if (stillHere) return stillHere.id;
  return players.find((p) => !p.bot)?.id ?? null;
}

export function joinLobby(
  state: LudoState,
  who: { id: string; name: string; avatarUrl?: string | null },
  color?: LudoColor
): Result {
  const existing = state.players.find((p) => p.id === who.id);
  if (existing) {
    // Reconnection (or refresh): only updates name/photo and marks as connected.
    return ok({
      ...state,
      players: state.players.map((p) =>
        p.id === who.id ? { ...p, name: who.name, avatarUrl: who.avatarUrl ?? null, connected: true } : p
      ),
      hostId: pickHost(state.players, state.hostId),
    });
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");

  const wanted = color && !state.players.some((p) => p.color === color) ? color : firstFreeColor(state.players);
  if (!wanted) return fail("room_full");

  const players = [
    ...state.players,
    {
      id: who.id,
      name: who.name,
      avatarUrl: who.avatarUrl ?? null,
      color: wanted,
      connected: true,
      pieces: freshPieces(),
    },
  ];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: LudoState, id: string, connected: boolean): LudoState {
  if (!state.players.some((p) => p.id === id)) return state;
  return {
    ...state,
    players: state.players.map((p) => (p.id === id && !p.bot ? { ...p, connected } : p)),
  };
}

/** Removes the player from the room (lobby only); in a running match only marks as disconnected. */
export function removePlayer(state: LudoState, id: string): LudoState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

export function changeColor(state: LudoState, id: string, color: LudoColor): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!state.players.some((p) => p.id === id)) return fail("not_in_room");
  if (state.players.some((p) => p.color === color && p.id !== id)) return fail("color_taken");
  return ok({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, color } : p)) });
}

const BOT_NAMES = ["Robô Zeca", "Robô Bia", "Robô Tião", "Robô Dani", "Robô Juca", "Robô Lia"];

export function addBot(state: LudoState, level: BotLevel, color?: LudoColor): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  const wanted = color && !state.players.some((p) => p.color === color) ? color : firstFreeColor(state.players);
  if (!wanted) return fail("room_full");

  let n = 1;
  while (state.players.some((p) => p.id === `${BOT_PREFIX}${n}`)) n++;
  const bot: LudoPlayer = {
    id: `${BOT_PREFIX}${n}`,
    name: BOT_NAMES[(n - 1) % BOT_NAMES.length],
    avatarUrl: null,
    color: wanted,
    bot: level,
    connected: true,
    pieces: freshPieces(),
  };
  return ok({ ...state, players: [...state.players, bot] });
}

export function setBotLevel(state: LudoState, botId: string, level: BotLevel): Result {
  const bot = state.players.find((p) => p.id === botId && p.bot);
  if (!bot) return fail("not_a_bot");
  return ok({ ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level } : p)) });
}

export function canStart(state: LudoState): boolean {
  return state.phase === "lobby" && state.players.length >= MIN_PLAYERS;
}

export function startGame(state: LudoState, rng: () => number = Math.random): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");

  // Turns follow the board's clockwise direction, so sort by color.
  const players = [...state.players]
    .sort((a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color))
    .map((p) => ({ ...p, pieces: freshPieces() }));

  return ok({
    ...state,
    phase: "rolling",
    players,
    turn: Math.floor(rng() * players.length),
    dice: null,
    sixStreak: 0,
    forfeit: false,
    lastRoll: null,
    lastMove: null,
    extraTurn: null,
    winnerId: null,
    standings: null,
    gameNumber: state.gameNumber + 1,
    stats: {},
  });
}

/** Back to the lobby after a match (rematch), keeping bots and whoever is still connected. */
export function returnToLobby(state: LudoState): LudoState {
  const players = state.players
    .filter((p) => p.bot || p.connected)
    .map((p) => ({ ...p, pieces: freshPieces() }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    turn: 0,
    dice: null,
    sixStreak: 0,
    forfeit: false,
    extraTurn: null,
    winnerId: null,
    standings: null,
  };
}

// ── Game ───────────────────────────────────────────────────────────────────

export function currentPlayer(state: LudoState): LudoPlayer | undefined {
  return state.players[state.turn];
}

export function legalMoves(state: LudoState): LudoMove[] {
  if (state.phase !== "moving" || state.dice === null || state.forfeit) return [];
  const player = currentPlayer(state);
  if (!player) return [];
  const d = state.dice;
  const moves: LudoMove[] = [];
  player.pieces.forEach((from, piece) => {
    if (from === FINISHED) return;
    if (from === IN_BASE) {
      if (d === 6) moves.push({ piece, from, to: 0 });
      return;
    }
    const to = from + d;
    if (to <= FINISHED) moves.push({ piece, from, to });
  });
  return moves;
}

/**\n * Moves that are really different from each other: several pieces in the base\n * (or stacked on the same square) lead to the same result, so they count as one.\n */
export function distinctMoves(moves: LudoMove[]): LudoMove[] {
  const seen = new Set<number>();
  return moves.filter((m) => {
    if (seen.has(m.from)) return false;
    seen.add(m.from);
    return true;
  });
}

export function rollDice(state: LudoState, playerId: string, value: number): Result {
  if (state.phase !== "rolling") return fail("not_rolling");
  if (currentPlayer(state)?.id !== playerId) return fail("not_your_turn");
  if (!Number.isInteger(value) || value < 1 || value > 6) return fail("bad_dice");

  const sixStreak = value === 6 ? state.sixStreak + 1 : 0;
  const forfeit = sixStreak >= 3;
  const mine = state.stats?.[playerId] ?? emptyStats();
  return ok({
    ...state,
    stats: { ...state.stats, [playerId]: { ...mine, rolls: mine.rolls + 1, sixes: mine.sixes + (value === 6 ? 1 : 0) } },
    phase: "moving",
    dice: value,
    sixStreak,
    forfeit,
    extraTurn: null,
    rollSeq: state.rollSeq + 1,
    lastRoll: { seq: state.rollSeq + 1, playerId, value, forfeited: forfeit },
  });
}

function capturesAt(players: LudoPlayer[], mover: LudoPlayer, to: number): Capture[] {
  if (!isOnRing(to)) return [];
  const idx = ringIndexOf(mover.color, to);
  if (isSafeRingIndex(idx)) return [];

  const captures: Capture[] = [];
  for (const other of players) {
    if (other.id === mover.id) continue;
    const here: { piece: number; progress: number }[] = [];
    other.pieces.forEach((progress, piece) => {
      if (isOnRing(progress) && ringIndexOf(other.color, progress) === idx) here.push({ piece, progress });
    });
    // Two or more of the same color form a barrier: nobody is captured.
    if (here.length === 1) captures.push({ playerId: other.id, piece: here[0].piece, from: here[0].progress });
  }
  return captures;
}

export function buildStandings(players: LudoPlayer[], stats: Record<string, LudoStats> = {}): Standing[] {
  return players
    .map((p) => ({
      ...emptyStats(),
      ...stats[p.id],
      playerId: p.id,
      name: p.name,
      color: p.color,
      finished: p.pieces.filter((x) => x === FINISHED).length,
      progress: p.pieces.reduce((sum, x) => sum + (x === IN_BASE ? 0 : x + 1), 0),
    }))
    .sort((a, b) => b.finished - a.finished || b.progress - a.progress);
}

function nextTurn(state: LudoState): number {
  return (state.turn + 1) % state.players.length;
}

export function movePiece(state: LudoState, playerId: string, piece: number): Result {
  if (state.phase !== "moving") return fail("not_moving");
  const mover = currentPlayer(state);
  if (!mover || mover.id !== playerId) return fail("not_your_turn");
  const move = legalMoves(state).find((m) => m.piece === piece);
  if (!move || state.dice === null) return fail("illegal_move");

  const captures = capturesAt(state.players, mover, move.to);
  const finished = move.to === FINISHED;

  const players = state.players.map((p) => {
    if (p.id === mover.id) {
      return { ...p, pieces: p.pieces.map((x, i) => (i === piece ? move.to : x)) };
    }
    const hit = captures.filter((c) => c.playerId === p.id);
    if (hit.length === 0) return p;
    return { ...p, pieces: p.pieces.map((x, i) => (hit.some((c) => c.piece === i) ? IN_BASE : x)) };
  });

  const lastMove: LastMove = {
    seq: state.moveSeq + 1,
    playerId,
    piece,
    from: move.from,
    to: move.to,
    dice: state.dice,
    captures,
    finished,
  };
  // Captures count for whoever captured and for whoever lost the piece.
  const stats: Record<string, LudoStats> = { ...state.stats };
  if (captures.length > 0) {
    const mine = stats[mover.id] ?? emptyStats();
    stats[mover.id] = { ...mine, captures: mine.captures + captures.length };
    for (const c of captures) {
      const theirs = stats[c.playerId] ?? emptyStats();
      stats[c.playerId] = { ...theirs, captured: theirs.captured + 1 };
    }
  }
  const base = { ...state, players, stats, moveSeq: state.moveSeq + 1, lastMove, dice: null, forfeit: false };

  const moverNow = players.find((p) => p.id === mover.id)!;
  if (moverNow.pieces.every((x) => x === FINISHED)) {
    return ok({
      ...base,
      phase: "game_over",
      winnerId: mover.id,
      standings: buildStandings(players, stats),
      extraTurn: null,
    });
  }

  const extra: ExtraReason | null =
    captures.length > 0 ? "capture" : finished ? "home" : state.dice === 6 ? "six" : null;

  if (extra) {
    return ok({
      ...base,
      phase: "rolling",
      sixStreak: state.dice === 6 ? state.sixStreak : 0,
      extraTurn: extra,
    });
  }
  return ok({ ...base, phase: "rolling", turn: nextTurn(state), sixStreak: 0, extraTurn: null });
}

/** No possible move (or three 6s in a row): passes the turn. */
export function passTurn(state: LudoState): Result {
  if (state.phase !== "moving") return fail("not_moving");
  if (legalMoves(state).length > 0) return fail("has_moves");

  // A 6 with no move still gives another roll, unless it was the third.
  const rollsAgain = state.dice === 6 && !state.forfeit;
  return ok({
    ...state,
    phase: "rolling",
    dice: null,
    forfeit: false,
    turn: rollsAgain ? state.turn : nextTurn(state),
    sixStreak: rollsAgain ? state.sixStreak : 0,
    extraTurn: rollsAgain ? "six" : null,
  });
}

export function pieceProgressTotal(player: LudoPlayer): number {
  return player.pieces.reduce((sum, x) => sum + (x === IN_BASE ? 0 : x + 1), 0);
}
