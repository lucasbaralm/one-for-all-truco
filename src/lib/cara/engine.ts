// Rules of Cara a Cara (a "Guess Who?" style game) as pure functions over a CaraState, same mold as the other
// games: the room server (party/cara.ts) is the authority and runs this code.
//
// How to play (2 people; anyone else in the room watches):
//  • Each round the server draws 30 characters from the chosen deck (Pokémon or Anime) and lays out the SAME board
//    for both players. Each one gets a different secret character from that board.
//  • On your turn you either ask a yes/no question (typed) or try to guess the other's character.
//  • The other answers Sim, Não or Não sei, and the turn passes to them. Each player flips down, on their own board,
//    the characters that no longer fit (at any time during the round; nobody else sees which ones, only how many
//    are still standing).
//  • Guessing: right, you win the round; wrong, the other wins it (the classic rule).
//  • The match is best of 1, 3 or 5 rounds (the host picks); the first player of each round alternates.
//  • Whoever stays when the other is gone for a minute can end the match and keep the win (walkover).
//
// SECRECY: each player's character and flipped-down cards never leave the server for anyone else while the round is
// open (toView); both characters are shown to everyone once the round ends.

import { DeckId, deckPool, isDeck } from "./catalog";
import { TIMING } from "./timing";

export type CaraPhase = "lobby" | "playing" | "round_end" | "game_over";
export type Answer = "yes" | "no" | "unsure";
export const ANSWERS: readonly Answer[] = ["yes", "no", "unsure"];

export const PLAYERS = 2;
export const BOARD_SIZE = 30;
export const BEST_OF_CHOICES = [1, 3, 5] as const;
export const DEFAULT_BEST_OF = 3;
/**
 * What a wrong guess costs (host's choice in the lobby). "single": the classic rule, one guess, a miss hands the round to the
 * other. "free": a miss only passes the turn (and flips that card down for whoever guessed); only a right guess ends the round.
 */
export type GuessMode = "single" | "free";
export const GUESS_MODES: readonly GuessMode[] = ["single", "free"];
export const DEFAULT_GUESS_MODE: GuessMode = "single";
/** Host's choice in the lobby: a "Sim" lets whoever asked ask again (the turn stays) instead of passing the turn. */
export const DEFAULT_YES_AGAIN = false;
export const MIN_QUESTION_CHARS = 3;
export const MAX_QUESTION_CHARS = 140;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const CARA_VERSION = 1;

type Rng = () => number;

export interface CaraStats {
  questions: number;
  rightGuesses: number;
  wrongGuesses: number;
  roundsWon: number;
}
export const emptyStats = (): CaraStats => ({ questions: 0, rightGuesses: 0, wrongGuesses: 0, roundsWon: 0 });

export interface CaraPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  /** Rounds won in this match. */
  wins: number;
  /** Since when (game clock) this player is gone; null = connected (or not known yet). */
  awaySince: number | null;
}

/**
 * How an entry of the round's log ended: answered on screen; "aloud" = asked and answered outside the game (a call, in
 * person); "miss" = not a question but a wrong guess in free guess mode (the turn passed).
 */
export type QuestionResult = Answer | "aloud" | "miss";

export interface Question {
  by: string;
  /** Empty for a question asked aloud and for a missed guess. */
  text: string;
  /** null = still waiting for the answer. */
  answer: QuestionResult | null;
  /** The character a missed guess named (answer "miss"). */
  characterId?: string;
}

export interface FinalGuess {
  by: string;
  characterId: string;
  correct: boolean;
}

export interface RoundState {
  n: number;
  /** The 30 character ids, in the order both boards show them. */
  board: string[];
  /** playerId → their secret character. SECRET until the round ends. */
  secrets: Record<string, string>;
  /** playerId → the characters they flipped down. Only their own owner ever sees it. */
  down: Record<string, string[]>;
  starterId: string;
  questions: Question[];
  guess: FinalGuess | null;
  winnerId: string | null;
}

export type CaraEvent =
  | { t: "round"; n: number; starter: string }
  | { t: "ask"; p: string; text: string }
  | { t: "answer"; p: string; asker: string; answer: Answer; text: string }
  /** `p` asked aloud and `by` (either player) tapped that it was answered: the turn passed. */
  | { t: "aloud"; p: string; by: string }
  | { t: "guess"; p: string; character: string; correct: boolean }
  /** A wrong guess in free guess mode: the turn passed to the other. */
  | { t: "miss"; p: string; character: string }
  | { t: "round_won"; p: string; reason: "right" | "wrong" }
  | { t: "walkover"; p: string };

export interface Standing extends CaraStats {
  playerId: string;
  name: string;
  wins: number;
}

export interface CaraState {
  version: number;
  phase: CaraPhase;
  players: CaraPlayer[];
  hostId: string | null;
  deck: DeckId;
  bestOf: number;
  guessMode: GuessMode;
  /** A "Sim" keeps the turn with whoever asked (they ask again or guess). */
  yesAgain: boolean;
  roundNo: number;
  round: RoundState | null;
  /** Who acts now: the one who asks or guesses (step "ask") or the one who answers (step "answer"). */
  turnId: string | null;
  step: "ask" | "answer" | null;
  /** Round end: who already pressed "Próxima rodada". */
  ready: string[];
  /** Round end: when (game clock) the next round starts on its own. */
  nextAt: number;
  events: CaraEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  /** The match ended because the other player was gone (walkover). */
  walkover: boolean;
  gameNumber: number;
  stats: Record<string, CaraStats>;
}

export type Result = { ok: true; state: CaraState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: CaraState): Result => ({ ok: true, state });

export function createLobby(): CaraState {
  return {
    version: CARA_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    deck: "pokemon",
    bestOf: DEFAULT_BEST_OF,
    guessMode: DEFAULT_GUESS_MODE,
    yesAgain: DEFAULT_YES_AGAIN,
    roundNo: 0,
    round: null,
    turnId: null,
    step: null,
    ready: [],
    nextAt: 0,
    events: [],
    eventSeq: 0,
    winnerId: null,
    standings: null,
    walkover: false,
    gameNumber: 0,
    stats: {},
  };
}

/** Rounds a player needs to win the match (best of 3 → 2). */
export const winsNeeded = (bestOf: number) => Math.floor(bestOf / 2) + 1;

// ── Lobby ──────────────────────────────────────────────────────────────────

/**
 * The test bot: a seat with this id prefix has no connection and is always "connected"; the controller plays its moves
 * at random (bot.ts). Only for trying the game alone: its matches do not go to the history.
 */
export const BOT_PREFIX = "bot:";
export const BOT_ID = `${BOT_PREFIX}1`;
export const BOT_NAME = "Robô (teste)";
export const isBotId = (id: string) => id.startsWith(BOT_PREFIX);
const isHuman = (p: CaraPlayer) => !isBotId(p.id);

/** The host is always a person: the bot cannot start the match or change the settings. */
function pickHost(players: CaraPlayer[], current: string | null): string | null {
  if (current && !isBotId(current) && players.some((p) => p.id === current)) return current;
  return players.find(isHuman)?.id ?? null;
}

export function joinLobby(state: CaraState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
  const existing = state.players.find((p) => p.id === who.id);
  if (existing) {
    return ok({
      ...state,
      players: state.players.map((p) => (p.id === who.id ? { ...p, name: who.name, avatarUrl: who.avatarUrl ?? null, connected: true, awaySince: null } : p)),
      hostId: pickHost(state.players, state.hostId),
    });
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= PLAYERS) return fail("room_full");
  const players = [...state.players, { id: who.id, name: who.name, avatarUrl: who.avatarUrl ?? null, connected: true, wins: 0, awaySince: null }];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: CaraState, id: string, connected: boolean, now: number): CaraState {
  const p = state.players.find((x) => x.id === id);
  if (!p || p.connected === connected) return state;
  return { ...state, players: state.players.map((x) => (x.id === id ? { ...x, connected, awaySince: connected ? null : now } : x)) };
}

/**
 * Removes from the lobby; in a running match it only marks the player as gone (the other may claim the walkover later).
 * When the last person leaves the lobby the bot goes too: a room never stays with the bot alone.
 */
export function removePlayer(state: CaraState, id: string, now: number): CaraState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false, now);
  let players = state.players.filter((p) => p.id !== id);
  if (!players.some(isHuman)) players = [];
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

/** Seats the test bot in the free seat (lobby only). */
export function addBot(state: CaraState): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length >= PLAYERS || state.players.some((p) => isBotId(p.id))) return fail("no_seat_for_bot");
  const bot: CaraPlayer = { id: BOT_ID, name: BOT_NAME, avatarUrl: null, connected: true, wins: 0, awaySince: null };
  return ok({ ...state, players: [...state.players, bot] });
}

export function setDeck(state: CaraState, deck: unknown): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!isDeck(deck)) return fail("bad_deck");
  return ok({ ...state, deck });
}

export function setBestOf(state: CaraState, bestOf: unknown): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (typeof bestOf !== "number" || !(BEST_OF_CHOICES as readonly number[]).includes(bestOf)) return fail("bad_best_of");
  return ok({ ...state, bestOf });
}

export function setGuessMode(state: CaraState, mode: unknown): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (typeof mode !== "string" || !(GUESS_MODES as readonly string[]).includes(mode)) return fail("bad_guess_mode");
  return ok({ ...state, guessMode: mode as GuessMode });
}

export function setYesAgain(state: CaraState, on: unknown): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (typeof on !== "boolean") return fail("bad_yes_again");
  return ok({ ...state, yesAgain: on });
}

export const canStart = (state: CaraState) => state.phase === "lobby" && state.players.length === PLAYERS;

// ── Rounds ──────────────────────────────────────────────────────────────────

/** `count` different items of `pool`, in random order. */
export function sample<T>(pool: readonly T[], count: number, rng: Rng): T[] {
  const copy = [...pool];
  const n = Math.min(count, copy.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rng() * (copy.length - i));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

const opponentOf = (state: CaraState, id: string) => state.players.find((p) => p.id !== id);

/** Draws a new board and the two secret characters; `starterId` asks first. */
function beginRound(state: CaraState, n: number, starterId: string, rng: Rng): CaraState {
  const board = sample(deckPool(state.deck), BOARD_SIZE, rng);
  const [a, b] = sample(board, PLAYERS, rng);
  const secrets: Record<string, string> = { [state.players[0].id]: a, [state.players[1].id]: b };
  const down: Record<string, string[]> = Object.fromEntries(state.players.map((p) => [p.id, []]));
  return {
    ...state,
    phase: "playing",
    roundNo: n,
    round: { n, board, secrets, down, starterId, questions: [], guess: null, winnerId: null },
    turnId: starterId,
    step: "ask",
    ready: [],
    nextAt: 0,
    events: [{ t: "round", n, starter: starterId }],
    eventSeq: state.eventSeq + 1,
  };
}

export function startGame(state: CaraState, rng: Rng): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length !== PLAYERS) return fail("not_enough_players");
  const starter = state.players[Math.floor(rng() * PLAYERS)].id;
  const fresh: CaraState = {
    ...state,
    players: state.players.map((p) => ({ ...p, wins: 0, awaySince: null })),
    winnerId: null,
    standings: null,
    walkover: false,
    gameNumber: state.gameNumber + 1,
    stats: Object.fromEntries(state.players.map((p) => [p.id, emptyStats()])),
  };
  return ok(beginRound(fresh, 1, starter, rng));
}

const bump = (stats: Record<string, CaraStats>, id: string, field: keyof CaraStats) => ({
  ...stats,
  [id]: { ...(stats[id] ?? emptyStats()), [field]: (stats[id]?.[field] ?? 0) + 1 },
});

/** Whitespace squeezed, control characters out: what the question shows as. */
export function cleanQuestion(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

export const validQuestion = (text: string) => text.length >= MIN_QUESTION_CHARS && text.length <= MAX_QUESTION_CHARS;

/** The player on turn asks a yes/no question; the other must answer it. */
export function ask(state: CaraState, playerId: string, raw: unknown): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  if (state.step !== "ask" || state.turnId !== playerId) return fail("not_your_turn");
  if (typeof raw !== "string") return fail("bad_question");
  const text = cleanQuestion(raw);
  if (!validQuestion(text)) return fail("bad_question");
  const other = opponentOf(state, playerId);
  if (!other) return fail("not_playing");
  return ok({
    ...state,
    round: { ...state.round, questions: [...state.round.questions, { by: playerId, text, answer: null }] },
    turnId: other.id,
    step: "answer",
    stats: bump(state.stats, playerId, "questions"),
    events: [{ t: "ask", p: playerId, text }],
    eventSeq: state.eventSeq + 1,
  });
}

/** The asked player answers; then it is their turn to ask (or guess). With `yesAgain`, a "Sim" keeps the turn with the asker. */
export function answer(state: CaraState, playerId: string, value: unknown): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  if (state.step !== "answer" || state.turnId !== playerId) return fail("not_your_turn");
  if (typeof value !== "string" || !(ANSWERS as readonly string[]).includes(value)) return fail("bad_answer");
  const questions = state.round.questions;
  const last = questions[questions.length - 1];
  if (!last || last.answer !== null) return fail("no_question");
  const given = value as Answer;
  const again = given === "yes" && state.yesAgain === true;
  return ok({
    ...state,
    round: { ...state.round, questions: [...questions.slice(0, -1), { ...last, answer: given }] },
    turnId: again ? last.by : playerId,
    step: "ask",
    events: [{ t: "answer", p: playerId, asker: last.by, answer: given, text: last.text }],
    eventSeq: state.eventSeq + 1,
  });
}

/**
 * A question asked and answered outside the game (on a call, in person): on the asker's turn either player taps it and
 * the turn passes, as after a typed question and its answer. `seen` = how many questions the tapping screen showed:
 * when both tap at once, the second tap finds the list already grown and changes nothing.
 */
export function passAloud(state: CaraState, playerId: string, seen: unknown): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  if (!state.players.some((p) => p.id === playerId)) return fail("not_a_player");
  const questions = state.round.questions;
  if (typeof seen !== "number" || !Number.isInteger(seen) || seen < 0 || seen > questions.length) return fail("no_question");
  if (seen < questions.length) return ok(state); // the turn already moved on: nothing to do
  if (state.step !== "ask" || !state.turnId) return fail("not_your_turn");
  const asker = state.turnId;
  const other = opponentOf(state, asker);
  if (!other) return fail("not_playing");
  return ok({
    ...state,
    round: { ...state.round, questions: [...questions, { by: asker, text: "", answer: "aloud" }] },
    turnId: other.id,
    step: "ask",
    stats: bump(state.stats, asker, "questions"),
    events: [{ t: "aloud", p: asker, by: playerId }],
    eventSeq: state.eventSeq + 1,
  });
}

/** The characters `playerId` already guessed wrong this round (free guess mode). */
export const missedBy = (round: RoundState, playerId: string) =>
  round.questions.filter((q) => q.by === playerId && q.answer === "miss").map((q) => q.characterId!);

/**
 * The player on turn names the other's character: right wins the round. Wrong, in "single" mode the round goes to the
 * other; in "free" mode the turn passes to the other, the log keeps the miss and that card is flipped down for the guesser.
 */
export function guess(state: CaraState, playerId: string, characterId: unknown, now: number): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  if (state.step !== "ask" || state.turnId !== playerId) return fail("not_your_turn");
  if (typeof characterId !== "string" || !state.round.board.includes(characterId)) return fail("not_on_board");
  const other = opponentOf(state, playerId);
  if (!other) return fail("not_playing");
  const correct = state.round.secrets[other.id] === characterId;
  if (!correct && state.guessMode === "free") {
    const round = state.round;
    if (missedBy(round, playerId).includes(characterId)) return fail("already_guessed");
    const mine = round.down[playerId] ?? [];
    return ok({
      ...state,
      round: {
        ...round,
        questions: [...round.questions, { by: playerId, text: "", answer: "miss", characterId }],
        down: { ...round.down, [playerId]: mine.includes(characterId) ? mine : [...mine, characterId] },
      },
      turnId: other.id,
      step: "ask",
      stats: bump(state.stats, playerId, "wrongGuesses"),
      events: [{ t: "miss", p: playerId, character: characterId }],
      eventSeq: state.eventSeq + 1,
    });
  }
  const winnerId = correct ? playerId : other.id;
  let stats = bump(state.stats, playerId, correct ? "rightGuesses" : "wrongGuesses");
  stats = bump(stats, winnerId, "roundsWon");
  return ok({
    ...state,
    phase: "round_end",
    players: state.players.map((p) => (p.id === winnerId ? { ...p, wins: p.wins + 1 } : p)),
    round: { ...state.round, guess: { by: playerId, characterId, correct }, winnerId },
    turnId: null,
    step: null,
    ready: [],
    nextAt: now + TIMING.ROUND_END_MS,
    stats,
    events: [
      { t: "guess", p: playerId, character: characterId, correct },
      { t: "round_won", p: winnerId, reason: correct ? "right" : "wrong" },
    ],
    eventSeq: state.eventSeq + 1,
  });
}

/** Flips one card down (or back up) on the player's OWN board. Allowed any time during the round. */
export function flip(state: CaraState, playerId: string, characterId: unknown, down: unknown): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  if (!state.players.some((p) => p.id === playerId)) return fail("not_a_player");
  if (typeof characterId !== "string" || !state.round.board.includes(characterId)) return fail("not_on_board");
  if (typeof down !== "boolean") return fail("bad_flip");
  const mine = state.round.down[playerId] ?? [];
  const has = mine.includes(characterId);
  if (has === down) return ok(state);
  const next = down ? [...mine, characterId] : mine.filter((id) => id !== characterId);
  return ok({ ...state, round: { ...state.round, down: { ...state.round.down, [playerId]: next } } });
}

/** Stands every card of the player's board back up. */
export function resetFlips(state: CaraState, playerId: string): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  if (!state.players.some((p) => p.id === playerId)) return fail("not_a_player");
  if ((state.round.down[playerId] ?? []).length === 0) return ok(state);
  return ok({ ...state, round: { ...state.round, down: { ...state.round.down, [playerId]: [] } } });
}

// ── Between rounds and end ─────────────────────────────────────────────────

function finishGame(state: CaraState, winnerId: string, extra: Partial<CaraState> = {}): CaraState {
  const standings: Standing[] = state.players
    .map((p) => ({ ...emptyStats(), ...state.stats[p.id], playerId: p.id, name: p.name, wins: p.wins }))
    .sort((a, b) => (a.playerId === winnerId ? -1 : b.playerId === winnerId ? 1 : b.wins - a.wins));
  return {
    ...state,
    ...extra,
    phase: "game_over",
    turnId: null,
    step: null,
    ready: [],
    nextAt: 0,
    winnerId,
    standings,
    eventSeq: state.eventSeq + 1,
  };
}

/** From the finished round to the next one (the other player starts), or to the end of the match. */
export function advanceRound(state: CaraState, rng: Rng): Result {
  if (state.phase !== "round_end" || !state.round) return fail("not_round_end");
  const champion = state.players.find((p) => p.wins >= winsNeeded(state.bestOf));
  if (champion) return ok(finishGame(state, champion.id, { events: [] }));
  const nextStarter = opponentOf(state, state.round.starterId)?.id ?? state.round.starterId;
  return ok(beginRound(state, state.roundNo + 1, nextStarter, rng));
}

/** "Próxima rodada": when every connected person pressed it, the round ends right away (the bot is always ready). */
export function markReady(state: CaraState, playerId: string, rng: Rng): Result {
  if (state.phase !== "round_end") return fail("not_round_end");
  if (!state.players.some((p) => p.id === playerId)) return fail("not_a_player");
  const ready = state.ready.includes(playerId) ? state.ready : [...state.ready, playerId];
  const everyone = state.players.filter((p) => p.connected && isHuman(p)).every((p) => ready.includes(p.id));
  if (everyone) return advanceRound({ ...state, ready }, rng);
  return ok({ ...state, ready });
}

/** True when `playerId` may end the match because the other player has been gone long enough. */
export function canClaimWalkover(state: CaraState, playerId: string, now: number): boolean {
  if (state.phase !== "playing" && state.phase !== "round_end") return false;
  const me = state.players.find((p) => p.id === playerId);
  const other = opponentOf(state, playerId);
  if (!me || !me.connected || !other || other.connected || other.awaySince === null) return false;
  return now - other.awaySince >= TIMING.WALKOVER_MS;
}

export function claimWalkover(state: CaraState, playerId: string, now: number): Result {
  if (!canClaimWalkover(state, playerId, now)) return fail("cannot_claim");
  return ok(finishGame(state, playerId, { walkover: true, events: [{ t: "walkover", p: playerId }] }));
}

/** Back to the lobby after the match (rematch), keeping whoever is still connected and the settings. */
export function returnToLobby(state: CaraState): CaraState {
  const players = state.players.filter((p) => p.connected).map((p) => ({ ...p, wins: 0, awaySince: null }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    roundNo: 0,
    round: null,
    turnId: null,
    step: null,
    ready: [],
    nextAt: 0,
    events: [],
    winnerId: null,
    standings: null,
    walkover: false,
  };
}

/** The game resumes after everyone was gone: whoever is still away gets a fresh walkover window, and a finished round its full pause. */
export function refreshClocks(state: CaraState, now: number): CaraState {
  if (state.phase !== "playing" && state.phase !== "round_end") return state;
  return {
    ...state,
    players: state.players.map((p) => (p.connected ? p : { ...p, awaySince: now })),
    nextAt: state.phase === "round_end" ? now + TIMING.ROUND_END_MS : state.nextAt,
  };
}

// ── What the clients see ─────────────────────────────────────────────

export interface CaraPlayerView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  wins: number;
  awaySince: number | null;
  /** How many cards are still standing on this player's board (public, like the back of the real board). */
  standing: number;
  /** The test bot (plays at random). */
  bot: boolean;
}

export interface CaraView {
  phase: CaraPhase;
  players: CaraPlayerView[];
  hostId: string | null;
  deck: DeckId;
  bestOf: number;
  guessMode: GuessMode;
  yesAgain: boolean;
  winsNeeded: number;
  roundNo: number;
  board: string[];
  turnId: string | null;
  step: "ask" | "answer" | null;
  questions: Question[];
  /** The viewer's own secret character (null for whoever is only watching). */
  mySecret: string | null;
  /** The cards the viewer flipped down. */
  myDown: string[];
  /** Both secret characters (playerId → character): only once the round is over. */
  secrets: Record<string, string> | null;
  guess: FinalGuess | null;
  roundWinnerId: string | null;
  ready: string[];
  nextAt: number;
  events: CaraEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  walkover: boolean;
  gameNumber: number;
}

/** The view of `viewerId` (null = someone only watching): secrets and flipped cards stay with their owner. */
export function toView(state: CaraState, viewerId: string | null): CaraView {
  const round = state.round;
  const over = !!round && (state.phase === "round_end" || state.phase === "game_over");
  const seated = viewerId !== null && state.players.some((p) => p.id === viewerId);
  return {
    phase: state.phase,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      connected: p.connected,
      wins: p.wins,
      awaySince: p.awaySince,
      standing: round ? round.board.length - (round.down[p.id]?.length ?? 0) : 0,
      bot: isBotId(p.id),
    })),
    hostId: state.hostId,
    deck: state.deck,
    bestOf: state.bestOf,
    // a room saved before the setting existed plays the classic rule
    guessMode: state.guessMode ?? DEFAULT_GUESS_MODE,
    yesAgain: state.yesAgain ?? DEFAULT_YES_AGAIN,
    winsNeeded: winsNeeded(state.bestOf),
    roundNo: state.roundNo,
    board: round ? round.board : [],
    turnId: state.turnId,
    step: state.step,
    questions: round ? round.questions : [],
    mySecret: round && seated ? (round.secrets[viewerId] ?? null) : null,
    myDown: round && seated ? (round.down[viewerId] ?? []) : [],
    secrets: round && over ? round.secrets : null,
    guess: round ? round.guess : null,
    roundWinnerId: round ? round.winnerId : null,
    ready: state.ready,
    nextAt: state.nextAt,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    walkover: state.walkover,
    gameNumber: state.gameNumber,
  };
}
