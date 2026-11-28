// Dobble (Spot It!) rules as pure functions over a DobbleState, the same
// pattern as Fodinha and Ludo: the room server (party/dobble.ts) is the authority
// and runs this code; the client only draws what it receives.
//
// Each player has one card face up in front of them and there is one card in the center.
// The center card and any player's card ALWAYS share exactly one symbol
// in common: whoever finds it and "shouts" first (by clicking it) wins the round.
//
// Two modes, as in the game's box:
//  • Torre (tower): the winner takes the center card and puts it on top of their pile
//    (it becomes their card). When the center cards run out, whoever has the
//    largest pile wins.
//  • Poço (well): everyone has a face-down pile; the round winner plays their
//    card into the center and flips the next one. Whoever empties their pile first wins.
//
// As with the vaza judgment in Fodinha, the won round stays still on the table
// (phase "round_end") before advancing: everyone sees who found it and which symbol it was.

import { cardHasSymbol, commonSymbol, newDeck } from "./cards";

export type BotLevel = "easy" | "medium" | "hard";
export type DobbleMode = "tower" | "well";
export type DobblePhase = "lobby" | "countdown" | "playing" | "round_end" | "game_over";

export const BOT_PREFIX = "bot:";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
/** Got the symbol wrong: cannot play for this long. */
export const LOCK_MS = 2000;

export interface DobblePlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  /** The card face up in front of the player (null = not flipped yet / ran out). */
  hand: number | null;
  /** Poço: the face-down pile (the order is a server secret). */
  pile: number[];
  /** Torre: how many cards the player has (the starting one counts). */
  stack: number;
}

export interface Claim {
  seq: number;
  round: number;
  playerId: string;
  symbol: number;
  /** How long the round took to be won (server clock); null if unknown. */
  reactionMs: number | null;
  /** The two cards at the moment of the hit (the state only swaps them when advancing). */
  centerCard: number;
  handCard: number;
}

export interface Wrong {
  seq: number;
  playerId: string;
  symbol: number;
}

/** Per-player match numbers (only for the end-of-game screen, they do not touch the rules). */
export interface DobbleStats {
  /** Rounds won. */
  won: number;
  /** Clicks on a wrong symbol. */
  wrong: number;
  /** Best time (ms) among the rounds won. */
  fastestMs: number | null;
}

export const emptyStats = (): DobbleStats => ({ won: 0, wrong: 0, fastestMs: null });

export interface Standing extends DobbleStats {
  playerId: string;
  name: string;
  /** Torre: cards in the pile. Poço: cards still left to play. */
  cards: number;
}

export interface DobbleState {
  phase: DobblePhase;
  mode: DobbleMode;
  players: DobblePlayer[];
  hostId: string | null;
  center: number | null;
  /** Torre: center cards still face down (server secret). */
  draw: number[];
  round: number;
  lastClaim: Claim | null;
  claimSeq: number;
  lastWrong: Wrong | null;
  wrongSeq: number;
  /** Until when (ms, server clock) each player is locked out. */
  lockedUntil: Record<string, number>;
  winnerId: string | null;
  standings: Standing[] | null;
  /** Goes up every match, the UI uses it to reset animations. */
  gameNumber: number;
  /** When (server clock) the current round opened, the basis of reaction time. */
  roundStartedAt?: number;
  /** Per-player stats (absent in rooms saved before this field existed). */
  stats?: Record<string, DobbleStats>;
}

export type Result = { ok: true; state: DobbleState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: DobbleState): Result => ({ ok: true, state });

export const isBotId = (id: string) => id.startsWith(BOT_PREFIX);

export function createLobby(): DobbleState {
  return {
    phase: "lobby",
    mode: "tower",
    players: [],
    hostId: null,
    center: null,
    draw: [],
    round: 0,
    lastClaim: null,
    claimSeq: 0,
    lastWrong: null,
    wrongSeq: 0,
    lockedUntil: {},
    winnerId: null,
    standings: null,
    gameNumber: 0,
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

const blank = (): Pick<DobblePlayer, "hand" | "pile" | "stack"> => ({ hand: null, pile: [], stack: 0 });

function pickHost(players: DobblePlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current && !p.bot)) return current;
  return players.find((p) => !p.bot)?.id ?? null;
}

export function joinLobby(state: DobbleState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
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
  const players = [
    ...state.players,
    { id: who.id, name: who.name, avatarUrl: who.avatarUrl ?? null, connected: true, ...blank() },
  ];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: DobbleState, id: string, connected: boolean): DobbleState {
  if (!state.players.some((p) => p.id === id)) return state;
  return { ...state, players: state.players.map((p) => (p.id === id && !p.bot ? { ...p, connected } : p)) };
}

/** Removes from the lobby; in a running match only marks as disconnected. */
export function removePlayer(state: DobbleState, id: string): DobbleState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

export function setMode(state: DobbleState, mode: DobbleMode): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (mode !== "tower" && mode !== "well") return fail("bad_mode");
  return ok({ ...state, mode });
}

const BOT_NAMES = ["Robô Zeca", "Robô Bia", "Robô Tião", "Robô Dani", "Robô Juca", "Robô Lia", "Robô Nando", "Robô Mel"];

export function addBot(state: DobbleState, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  let n = 1;
  while (state.players.some((p) => p.id === `${BOT_PREFIX}${n}`)) n++;
  const bot: DobblePlayer = {
    id: `${BOT_PREFIX}${n}`,
    name: BOT_NAMES[(n - 1) % BOT_NAMES.length],
    avatarUrl: null,
    bot: level,
    connected: true,
    ...blank(),
  };
  return ok({ ...state, players: [...state.players, bot] });
}

export function setBotLevel(state: DobbleState, botId: string, level: BotLevel): Result {
  if (!state.players.some((p) => p.id === botId && p.bot)) return fail("not_a_bot");
  return ok({ ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level } : p)) });
}

export function canStart(state: DobbleState): boolean {
  return state.phase === "lobby" && state.players.length >= MIN_PLAYERS;
}

/** Shuffles, deals and opens the countdown (cards are not shown yet). */
export function startGame(state: DobbleState, rng: () => number = Math.random): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");

  const deck = newDeck(rng);
  const center = deck.pop()!;
  const n = state.players.length;
  let draw: number[] = [];
  let players: DobblePlayer[];

  if (state.mode === "tower") {
    // One card for each player; the rest becomes the pile the center cards come from.
    players = state.players.map((p) => ({ ...p, hand: deck.pop()!, pile: [], stack: 1 }));
    draw = deck;
  } else {
    // Poço: the deck is split evenly (leftovers stay out), everything face down.
    const per = Math.floor(deck.length / n);
    players = state.players.map((p, i) => {
      const pile = deck.slice(i * per, (i + 1) * per);
      return { ...p, hand: null, pile, stack: pile.length };
    });
  }

  return ok({
    ...state,
    phase: "countdown",
    players,
    center,
    draw,
    round: 0,
    lastClaim: null,
    lastWrong: null,
    lockedUntil: {},
    winnerId: null,
    standings: null,
    gameNumber: state.gameNumber + 1,
    roundStartedAt: 0,
    stats: {},
  });
}

/** End of the countdown: flips the cards and opens the first round (`now`: server clock, for reaction time). */
export function beginPlay(state: DobbleState, now = 0): Result {
  if (state.phase !== "countdown") return fail("not_countdown");
  const players =
    state.mode === "well"
      ? state.players.map((p) => ({ ...p, hand: p.pile[0] ?? null, pile: p.pile.slice(1) }))
      : state.players;
  return ok({ ...state, phase: "playing", players, round: 1, roundStartedAt: now });
}

/** Back to the lobby after the match, keeping mode, bots and whoever is still connected. */
export function returnToLobby(state: DobbleState): DobbleState {
  const players = state.players.filter((p) => p.bot || p.connected).map((p) => ({ ...p, ...blank() }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    center: null,
    draw: [],
    round: 0,
    lastClaim: null,
    lastWrong: null,
    lockedUntil: {},
    winnerId: null,
    standings: null,
  };
}

// ── Game ───────────────────────────────────────────────────────────────────

/** Cards the player still has (Torre: the pile; Poço: what is left to play). */
export function cardsOf(state: DobbleState, p: DobblePlayer): number {
  return state.mode === "tower" ? p.stack : p.pile.length + (p.hand !== null ? 1 : 0);
}

/** The right symbol for the player right now (used by bots and tests). */
export function matchFor(state: DobbleState, playerId: string): number | null {
  const p = state.players.find((x) => x.id === playerId);
  if (!p || p.hand === null || state.center === null) return null;
  return commonSymbol(p.hand, state.center);
}

/**\n * A player shouted a symbol. Right: wins the round. Wrong: locked out\n * (LOCK_MS). The mistake is not an "API error", it is part of the game, so it\n * returns ok with the new state (everyone sees who got it wrong).\n */
export function claim(state: DobbleState, playerId: string, symbol: number, round: number, now: number): Result {
  if (state.phase !== "playing") return fail("not_playing");
  if (round !== state.round) return fail("late");
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return fail("not_in_room");
  if (!Number.isInteger(symbol)) return fail("bad_symbol");
  if ((state.lockedUntil[playerId] ?? 0) > now) return fail("locked");
  if (player.hand === null || state.center === null) return fail("no_card");

  const mine = state.stats?.[playerId] ?? emptyStats();

  if (cardHasSymbol(player.hand, symbol) && cardHasSymbol(state.center, symbol)) {
    const seq = state.claimSeq + 1;
    const reactionMs = state.roundStartedAt ? Math.max(0, now - state.roundStartedAt) : null;
    const fastestMs = reactionMs === null ? mine.fastestMs : mine.fastestMs === null ? reactionMs : Math.min(mine.fastestMs, reactionMs);
    return ok({
      ...state,
      phase: "round_end",
      claimSeq: seq,
      lastClaim: { seq, round, playerId, symbol, reactionMs, centerCard: state.center, handCard: player.hand },
      stats: { ...state.stats, [playerId]: { ...mine, won: mine.won + 1, fastestMs } },
      players: state.mode === "tower" ? state.players.map((p) => (p.id === playerId ? { ...p, stack: p.stack + 1 } : p)) : state.players,
    });
  }

  const seq = state.wrongSeq + 1;
  return ok({
    ...state,
    wrongSeq: seq,
    lastWrong: { seq, playerId, symbol },
    stats: { ...state.stats, [playerId]: { ...mine, wrong: mine.wrong + 1 } },
    lockedUntil: { ...state.lockedUntil, [playerId]: now + LOCK_MS },
  });
}

function buildStandings(state: DobbleState, winnerId: string): Standing[] {
  return state.players
    .map((p) => ({ ...emptyStats(), ...state.stats?.[p.id], playerId: p.id, name: p.name, cards: cardsOf(state, p) }))
    .sort((a, b) => {
      if (a.playerId === winnerId) return -1;
      if (b.playerId === winnerId) return 1;
      // Torre: more cards is better. Poço: fewer cards left is better.
      return state.mode === "tower" ? b.cards - a.cards : a.cards - b.cards;
    });
}

/** Moves from the won round (still on the table) to the next one, or to the end of the game. */
export function advanceRound(state: DobbleState, now = 0): Result {
  if (state.phase !== "round_end" || !state.lastClaim) return fail("not_round_end");
  const { playerId: winnerId, centerCard, handCard } = state.lastClaim;
  const base = { ...state, lockedUntil: {} };

  if (state.mode === "tower") {
    // The winner takes the center card: it becomes their card.
    const players = state.players.map((p) => (p.id === winnerId ? { ...p, hand: centerCard } : p));
    if (state.draw.length === 0) {
      const done = { ...base, players, center: null };
      // Torre ends when the center empties: whoever has more cards wins (tie: seat order decides).
      const top = [...players].sort((a, b) => b.stack - a.stack)[0];
      return ok({ ...done, phase: "game_over", winnerId: top.id, standings: buildStandings(done, top.id) });
    }
    const draw = state.draw.slice(0, -1);
    return ok({ ...base, players, draw, center: state.draw[state.draw.length - 1], phase: "playing", round: state.round + 1, roundStartedAt: now });
  }

  // Poço: the winner plays their card into the center and flips the next one from the pile.
  const players = state.players.map((p) =>
    p.id === winnerId ? { ...p, hand: p.pile[0] ?? null, pile: p.pile.slice(1) } : p
  );
  const winner = players.find((p) => p.id === winnerId)!;
  if (winner.hand === null) {
    const done = { ...base, players, center: handCard };
    return ok({ ...done, phase: "game_over", winnerId, standings: buildStandings(done, winnerId) });
  }
  return ok({ ...base, players, center: handCard, phase: "playing", round: state.round + 1, roundStartedAt: now });
}

// ── What clients see ───────────────────────────────────────────────────────

export interface DobblePlayerView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  hand: number | null;
  /** Torre: pile. Poço: cards left. */
  cards: number;
}

/**\n * Public state: what is face up (cards in front of each player and in the\n * center) shows; the order of the piles (a secret, it would let someone "prepare"\n * for the next round) never leaves the server. During the countdown everything\n * is face down.\n */
export interface DobbleView {
  phase: DobblePhase;
  mode: DobbleMode;
  players: DobblePlayerView[];
  hostId: string | null;
  center: number | null;
  /** Torre: cards that will still enter the center. */
  drawCount: number;
  round: number;
  lastClaim: Claim | null;
  lastWrong: Wrong | null;
  lockedUntil: Record<string, number>;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export function toView(state: DobbleState): DobbleView {
  const faceUp = state.phase === "playing" || state.phase === "round_end" || state.phase === "game_over";
  return {
    phase: state.phase,
    mode: state.mode,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      bot: p.bot,
      connected: p.connected,
      hand: faceUp ? p.hand : null,
      cards: state.phase === "lobby" ? 0 : cardsOf(state, p),
    })),
    hostId: state.hostId,
    center: faceUp ? state.center : null,
    drawCount: state.draw.length,
    round: state.round,
    lastClaim: state.lastClaim,
    lastWrong: state.lastWrong,
    lockedUntil: state.lockedUntil,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
