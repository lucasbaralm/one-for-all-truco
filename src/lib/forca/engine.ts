// Rules of Forca (hangman, multiplayer, 2 to 4 people) as pure functions over a ForcaState, same
// mold as the other games: the room server (party/forca.ts) is the authority and runs this code.
//
// How to play:
//  • Each round ONE person chooses the word (or phrase) by typing it, with no category: the hint is
//    spoken by the group on the call. The others try to guess by picking letters on their turn, and share the SAME
//    figure: each miss draws one more part (head, torso, arms, legs, eyes, nose, mouth
//    and, last, the hat; with the hat the gallows closes).
//  • Right letter: +10 points for each time it appears. Wrong letter: the figure gets a part.
//    The turn passes to the next person on every guess, hit or miss.
//  • Whole-word guess: if right, +10 for each letter that was still hidden (and the round
//    ends); if wrong, the figure gets TWO parts.
//  • Whoever completes the word (last letter or right guess) gets +30.
//  • The chooser gets 10 for each figure part the table had to draw to find the word. A
//    hard word pays, but only if it can be guessed: if the figure closes, the chooser gets nothing.
//  • Each person chooses once per lap (in room order). After the rounds, whoever has the most points wins.
//
// The word NEVER leaves the server while the round is open (toView only shows what has already been
// revealed, and the whole word for the chooser).

import { ALPHABET, LETTER_ORDER, MAX_WORD_CHARS, normalize, parseWord } from "./words";
import { TIMING } from "./timing";

export type ForcaPhase = "lobby" | "choosing" | "playing" | "round_end" | "game_over";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
/** Figure parts: head, torso, 2 arms, 2 legs, eyes, nose, mouth and hat. */
export const MAX_LIVES = 10;
/** Parts that a wrong whole-word guess draws. */
export const WORD_PENALTY = 2;
export const LETTER_POINTS = 10;
export const FINISH_BONUS = 30;
/** Chooser points for each figure part drawn, when the table guesses the word. */
export const CHOOSER_POINTS_PER_ERROR = 10;
export const ROUND_CHOICES = [1, 2, 3, 4, 5] as const;
export const DEFAULT_ROUNDS = 3;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const FORCA_VERSION = 2;

type Rng = () => number;

export interface ForcaStats {
  /** Right letters guessed (each guess that hit). */
  hits: number;
  misses: number;
  /** Words that I completed as a guesser. */
  solved: number;
  /** Wrong whole-word guesses. */
  wordFails: number;
  /** Words that I chose. */
  chosen: number;
  /** Words that I chose and the table did not find out. */
  stumped: number;
}
export const emptyStats = (): ForcaStats => ({ hits: 0, misses: 0, solved: 0, wordFails: 0, chosen: 0, stumped: 0 });

export interface ForcaPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  score: number;
}

export interface Guess {
  letter: string;
  by: string;
  /** How many times the letter appears in the word (0 = missed). */
  hits: number;
  /** The server guessed because time ran out. */
  auto?: boolean;
}

export interface RoundState {
  n: number;
  /** The word/phrase with accents: SECRET of the server (and of the chooser) until the round ends. */
  word: string;
  /** Aligned with `word`: the letter without accent at each character, " " at spaces. */
  norm: string;
  guesses: Guess[];
  /** Figure parts still left to draw (from MAX_LIVES down to 0). */
  lives: number;
  status: "playing" | "won" | "lost";
  solvedBy: string | null;
}

export type ForcaEvent =
  | { t: "round"; n: number; chooser: string }
  | { t: "chosen"; p: string; letters: number; words: number }
  | { t: "skipped"; p: string }
  | { t: "away"; p: string }
  | { t: "letter"; p: string; letter: string; hits: number; auto?: boolean }
  | { t: "word"; p: string; ok: boolean }
  | { t: "won"; p: string; points: number; chooser: number }
  | { t: "lost"; word: string };

export interface Standing extends ForcaStats {
  playerId: string;
  name: string;
  score: number;
}

export interface ForcaState {
  version: number;
  phase: ForcaPhase;
  players: ForcaPlayer[];
  hostId: string | null;
  /** How many words the game has. */
  rounds: number;
  roundNo: number;
  /** Who chooses this round's word (null in the lobby and at game over). */
  chooserId: string | null;
  round: RoundState | null;
  /** Index (in players) of who acts: the chooser while choosing; the current guesser afterwards. */
  turn: number;
  /** Until when (server clock, ms) this person's turn is valid; 0 = no countdown. */
  turnDeadline: number;
  events: ForcaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
  stats?: Record<string, ForcaStats>;
}

export type Result = { ok: true; state: ForcaState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: ForcaState): Result => ({ ok: true, state });

export function createLobby(): ForcaState {
  return {
    version: FORCA_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    rounds: DEFAULT_ROUNDS,
    roundNo: 0,
    chooserId: null,
    round: null,
    turn: 0,
    turnDeadline: 0,
    events: [],
    eventSeq: 0,
    winnerId: null,
    standings: null,
    gameNumber: 0,
    stats: {},
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: ForcaPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current)) return current;
  return players[0]?.id ?? null;
}

const newPlayer = (id: string, name: string, avatarUrl: string | null | undefined): ForcaPlayer => ({
  id,
  name,
  avatarUrl: avatarUrl ?? null,
  connected: true,
  score: 0,
});

export function joinLobby(state: ForcaState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
  const existing = state.players.find((p) => p.id === who.id);
  if (existing) {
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

export function setPlayerConnected(state: ForcaState, id: string, connected: boolean): ForcaState {
  if (!state.players.some((p) => p.id === id)) return state;
  return { ...state, players: state.players.map((p) => (p.id === id ? { ...p, connected } : p)) };
}

/** Removes from the lobby; in a running game it only marks as disconnected (their turn is skipped). */
export function removePlayer(state: ForcaState, id: string): ForcaState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

export function setRounds(state: ForcaState, rounds: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(ROUND_CHOICES as readonly number[]).includes(rounds)) return fail("bad_rounds");
  return ok({ ...state, rounds });
}

export function canStart(state: ForcaState): boolean {
  return state.phase === "lobby" && state.players.length >= MIN_PLAYERS;
}

// ── Game pieces ───────────────────────────────────────────────────────────

const wrap = (n: number, i: number) => ((i % n) + n) % n;

export const currentPlayer = (state: ForcaState): ForcaPlayer | undefined => state.players[state.turn];
export const chooserOf = (state: ForcaState): ForcaPlayer | undefined => state.players.find((p) => p.id === state.chooserId);

/** Letters already guessed in the round (without accent, uppercase). */
export const triedLetters = (round: RoundState): Set<string> => new Set(round.guesses.map((g) => g.letter));

/** How many letters of the word are still hidden (counting each occurrence; a space does not count). */
export function hiddenCount(round: RoundState): number {
  const tried = triedLetters(round);
  return [...round.norm].filter((l) => l !== " " && !tried.has(l)).length;
}

/**
 * The word as the GUESSER sees it: the letter (with accent) where it was already revealed, " " at the spaces between
 * the words, null where it is still hidden. It is the only window to the secret word.
 */
export function publicPattern(round: RoundState, revealAll = false): (string | null)[] {
  const tried = triedLetters(round);
  return [...round.word].map((ch, i) => (round.norm[i] === " " ? " " : revealAll || tried.has(round.norm[i]) ? ch : null));
}

/** Next to guess after `from`, skipping whoever chose the word. */
function nextGuesser(state: ForcaState, from: number): number {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const i = wrap(n, from + step);
    if (state.players[i].id !== state.chooserId) return i;
  }
  return from;
}

const indexOfPlayer = (state: ForcaState, id: string | null) => state.players.findIndex((p) => p.id === id);

/** Opens round `n`: the current chooser has CHOOSE_MS to type the word. */
function beginChoosing(state: ForcaState, n: number, now: number): ForcaState {
  const chooser = state.players[(n - 1) % state.players.length];
  return {
    ...state,
    phase: "choosing",
    roundNo: n,
    chooserId: chooser.id,
    round: null,
    turn: indexOfPlayer(state, chooser.id),
    turnDeadline: now + TIMING.CHOOSE_MS,
    events: [{ t: "round", n, chooser: chooser.id }],
    eventSeq: state.eventSeq + 1,
  };
}

export function startGame(state: ForcaState, now = 0): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  return ok(
    beginChoosing(
      {
        ...state,
        players: state.players.map((p) => ({ ...p, score: 0 })),
        winnerId: null,
        standings: null,
        gameNumber: state.gameNumber + 1,
        stats: {},
      },
      1,
      now
    )
  );
}

/** Goes back to the lobby after the game (rematch), keeping whoever is still connected. */
export function returnToLobby(state: ForcaState): ForcaState {
  const players = state.players.filter((p) => p.connected).map((p) => ({ ...p, score: 0 }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    roundNo: 0,
    chooserId: null,
    round: null,
    turn: 0,
    turnDeadline: 0,
    events: [],
    winnerId: null,
    standings: null,
  };
}

const bump = (stats: Record<string, ForcaStats> | undefined, id: string, field: keyof ForcaStats, by = 1) => ({
  ...stats,
  [id]: { ...(stats?.[id] ?? emptyStats()), [field]: (stats?.[id]?.[field] ?? 0) + by },
});

const addScore = (players: ForcaPlayer[], id: string | null, points: number) => players.map((p) => (p.id === id ? { ...p, score: p.score + points } : p));

// ── Choosing the word ─────────────────────────────────────────────────────

/** The chooser types the word (or phrase): the round starts and the turn goes to the first guesser. */
export function chooseWord(state: ForcaState, playerId: string, raw: string, now: number): Result {
  if (state.phase !== "choosing") return fail("not_choosing");
  if (playerId !== state.chooserId) return fail("not_chooser");
  const parsed = parseWord(raw);
  if (!parsed) return fail("bad_word");
  const round: RoundState = { n: state.roundNo, word: parsed.word, norm: parsed.norm, guesses: [], lives: MAX_LIVES, status: "playing", solvedBy: null };
  const letters = parsed.norm.replace(/ /g, "").length;
  const words = parsed.norm.split(" ").length;
  return ok({
    ...state,
    phase: "playing",
    round,
    stats: bump(state.stats, playerId, "chosen"),
    turn: nextGuesser(state, indexOfPlayer(state, playerId)),
    turnDeadline: now + TIMING.TURN_MS,
    events: [{ t: "chosen", p: playerId, letters, words }],
    eventSeq: state.eventSeq + 1,
  });
}

/** The chooser took too long (or left): the round is skipped, with no points for anyone. */
export function skipChooser(state: ForcaState, now: number): Result {
  if (state.phase !== "choosing" || !state.chooserId) return fail("not_choosing");
  const skipped: ForcaEvent = { t: "skipped", p: state.chooserId };
  const next = nextRound(state, now);
  return ok({ ...next, events: [skipped, ...next.events] });
}

// ── Guessing ─────────────────────────────────────────────────────────────────

/** Closes the round (complete word or complete figure): the turn and the clock stop until the next one. */
function closeRound(state: ForcaState, round: RoundState, patch: Partial<ForcaState>): ForcaState {
  return { ...state, ...patch, round, phase: "round_end", turnDeadline: 0 };
}

/** The figure is complete (hat and all): the round ends with no bonus, and the chooser gets nothing. */
function loseRound(state: ForcaState, round: RoundState, stats: Record<string, ForcaStats> | undefined, events: ForcaEvent[]): ForcaState {
  const withStump = state.chooserId ? bump(stats, state.chooserId, "stumped") : stats;
  return closeRound(state, { ...round, lives: 0, status: "lost" }, { stats: withStump, events: [...events, { t: "lost", word: round.word }], eventSeq: state.eventSeq + 1 });
}

/** Single-letter guess (it is the guesser's turn). `auto` = the server guessed because time ran out. */
export function guessLetter(state: ForcaState, playerId: string, rawLetter: string, now: number, auto = false): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  const me = currentPlayer(state);
  if (!me || me.id !== playerId) return fail("not_your_turn");
  const letter = normalize(rawLetter);
  if (letter.length !== 1 || !ALPHABET.includes(letter)) return fail("bad_letter");
  const round = state.round;
  if (triedLetters(round).has(letter)) return fail("already_guessed");

  const hits = [...round.norm].filter((l) => l === letter).length;
  const guess: Guess = { letter, by: playerId, hits, ...(auto ? { auto: true } : {}) };
  const next: RoundState = { ...round, guesses: [...round.guesses, guess] };
  const events: ForcaEvent[] = [{ t: "letter", p: playerId, letter, hits, ...(auto ? { auto: true } : {}) }];
  let stats = state.stats;

  if (hits > 0) {
    let players = addScore(state.players, playerId, hits * LETTER_POINTS);
    stats = bump(stats, playerId, "hits");
    if (hiddenCount(next) === 0) {
      // Completed the word: bonus for whoever completed it and points for the chooser (10 per figure part).
      const chooserPoints = (MAX_LIVES - round.lives) * CHOOSER_POINTS_PER_ERROR;
      players = addScore(addScore(players, playerId, FINISH_BONUS), state.chooserId, chooserPoints);
      stats = bump(stats, playerId, "solved");
      events.push({ t: "won", p: playerId, points: hits * LETTER_POINTS + FINISH_BONUS, chooser: chooserPoints });
      return ok(closeRound(state, { ...next, status: "won", solvedBy: playerId }, { players, stats, events, eventSeq: state.eventSeq + 1 }));
    }
    // Hit the letter: scores and the turn passes.
    return ok({
      ...state,
      players,
      stats,
      round: next,
      turn: nextGuesser(state, state.turn),
      turnDeadline: now + TIMING.TURN_MS,
      events,
      eventSeq: state.eventSeq + 1,
    });
  }

  // Miss: the figure gets a part and the turn passes.
  stats = bump(stats, playerId, "misses");
  const lives = round.lives - 1;
  if (lives <= 0) return ok(loseRound(state, next, stats, events));
  return ok({
    ...state,
    stats,
    round: { ...next, lives },
    turn: nextGuesser(state, state.turn),
    turnDeadline: now + TIMING.TURN_MS,
    events,
    eventSeq: state.eventSeq + 1,
  });
}

/** Whole-word guess (spaces and accents do not count): a right guess takes what is left; a wrong one gives the figure 2 parts. */
export function guessWord(state: ForcaState, playerId: string, rawWord: string, now: number): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  const me = currentPlayer(state);
  if (!me || me.id !== playerId) return fail("not_your_turn");
  const word = normalize(rawWord);
  if (word.length < 2 || word.length > MAX_WORD_CHARS) return fail("bad_word");
  const round = state.round;

  if (word === round.norm.replace(/ /g, "")) {
    const points = hiddenCount(round) * LETTER_POINTS + FINISH_BONUS;
    const chooserPoints = (MAX_LIVES - round.lives) * CHOOSER_POINTS_PER_ERROR;
    const events: ForcaEvent[] = [
      { t: "word", p: playerId, ok: true },
      { t: "won", p: playerId, points, chooser: chooserPoints },
    ];
    const players = addScore(addScore(state.players, playerId, points), state.chooserId, chooserPoints);
    return ok(closeRound(state, { ...round, status: "won", solvedBy: playerId }, { players, stats: bump(state.stats, playerId, "solved"), events, eventSeq: state.eventSeq + 1 }));
  }

  const lives = Math.max(0, round.lives - WORD_PENALTY);
  const events: ForcaEvent[] = [{ t: "word", p: playerId, ok: false }];
  const stats = bump(state.stats, playerId, "wordFails");
  if (lives === 0) return ok(loseRound(state, round, stats, events));
  return ok({
    ...state,
    stats,
    round: { ...round, lives },
    turn: nextGuesser(state, state.turn),
    turnDeadline: now + TIMING.TURN_MS,
    events,
    eventSeq: state.eventSeq + 1,
  });
}

/** Turn time ran out: guesses a letter (one of the most common, with a bit of luck) on behalf of whoever did not play. */
export function timeoutTurn(state: ForcaState, rng: Rng, now: number): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  const me = currentPlayer(state);
  if (!me) return fail("not_playing");
  const tried = triedLetters(state.round);
  const free = [...LETTER_ORDER].filter((l) => !tried.has(l));
  if (free.length === 0) return fail("no_letters");
  // Among the 5 most frequent that have not come out yet.
  const pick = free[Math.floor(rng() * Math.min(5, free.length))];
  return guessLetter(state, me.id, pick, now, true);
}

/** Whoever was supposed to guess dropped from the connection: the turn passes to the next guesser, with no penalty. */
export function skipTurn(state: ForcaState, now: number): Result {
  if (state.phase !== "playing" || !state.round) return fail("not_playing");
  const me = currentPlayer(state);
  if (!me) return fail("not_playing");
  return ok({
    ...state,
    turn: nextGuesser(state, state.turn),
    turnDeadline: now + TIMING.TURN_MS,
    events: [{ t: "away", p: me.id }],
    eventSeq: state.eventSeq + 1,
  });
}

// ── Next round and end ───────────────────────────────────────────────────

function finishGame(state: ForcaState): ForcaState {
  const standings: Standing[] = state.players
    .map((p) => ({ ...emptyStats(), ...state.stats?.[p.id], playerId: p.id, name: p.name, score: p.score }))
    .sort((a, b) => b.score - a.score || b.solved - a.solved || b.hits - a.hits);
  return { ...state, phase: "game_over", chooserId: null, turnDeadline: 0, winnerId: standings[0].playerId, standings, events: [], eventSeq: state.eventSeq + 1 };
}

/** The next round (another chooser), or the end of the game if it was the last. */
function nextRound(state: ForcaState, now: number): ForcaState {
  return state.roundNo < state.rounds ? beginChoosing(state, state.roundNo + 1, now) : finishGame(state);
}

/** From the round sitting on the table to the next one, or to the end of the game. */
export function advanceRound(state: ForcaState, now: number): Result {
  if (state.phase !== "round_end" || !state.round) return fail("not_round_end");
  return ok(nextRound(state, now));
}

// ── What the clients see ─────────────────────────────────────────────

export interface ForcaPlayerView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  score: number;
}

export interface ForcaView {
  phase: ForcaPhase;
  players: ForcaPlayerView[];
  hostId: string | null;
  rounds: number;
  roundNo: number;
  chooserId: string | null;
  /** Letter (with accent) where it was already revealed, " " at spaces, null where hidden. Empty while nobody has chosen. */
  pattern: (string | null)[];
  guesses: Guess[];
  lives: number;
  maxLives: number;
  status: "playing" | "won" | "lost" | null;
  solvedBy: string | null;
  /** The whole word, only for whoever chose it and, for everyone, after the round ends. */
  word: string | null;
  turn: number;
  turnDeadline: number;
  events: ForcaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

/** The view of `viewerId` (null = someone only watching): the word is the chooser's secret until the round ends. */
export function toView(state: ForcaState, viewerId: string | null): ForcaView {
  const round = state.round;
  const finished = !!round && round.status !== "playing";
  const seesWord = finished || (viewerId !== null && viewerId === state.chooserId);
  // The `lost` event carries the word: it only goes in after the round ends (or for the chooser).
  const events = state.events.map((e) => (e.t === "lost" && !seesWord ? ({ t: "lost", word: "" } as ForcaEvent) : e));
  return {
    phase: state.phase,
    players: state.players.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl, connected: p.connected, score: p.score })),
    hostId: state.hostId,
    rounds: state.rounds,
    roundNo: state.roundNo,
    chooserId: state.chooserId,
    pattern: round ? publicPattern(round, finished) : [],
    guesses: round ? round.guesses : [],
    lives: round ? round.lives : MAX_LIVES,
    maxLives: MAX_LIVES,
    status: round ? round.status : null,
    solvedBy: round ? round.solvedBy : null,
    word: round && seesWord ? round.word : null,
    turn: state.turn,
    turnDeadline: state.turnDeadline,
    events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
