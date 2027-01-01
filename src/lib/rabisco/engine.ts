// Rules of Rabisco (draw and guess, 2 to 10 people) as pure functions over a RabiscoState, same mold as the other
// games: the room server (party/rabisco.ts) is the authority and runs this code.
//
// How to play:
//  • Each turn ONE person draws. They get three words (easy, medium, hard) and pick one; the others see one box per letter.
//  • Everybody guesses by typing, and the turn goes on until all of them get it (or the time runs out). The faster you are
//    compared to the others, the more it is worth (ORDER_POINTS), and a harder word is worth more to everybody (LEVEL_BONUS).
//  • Whoever draws earns by how many people got it: DRAWER_POINTS when the whole table does, a proportional part otherwise.
//  • Letters open along the way (HINTS_AT). After the first right guess the clock drops to RUSH_MS.
//  • Each person draws `rounds` times (in room order). At the end, whoever has the most points wins.
//
// The word and the card never leave the server while the turn is open, except to whoever draws and whoever already got it.
// The DRAWING is not in this state: it moves too fast for a full state per pen movement (see ink.ts and the controller).

import { IDS_BY_LEVEL, WORDS, Word, WordLevel, judgeGuess, letterSlots, wordOf, wordPattern, wordShape } from "./catalog";
import { titleKey } from "@/lib/mimica/titles";
import { TIMING } from "./timing";
import { WORD_LEVELS } from "./words";

export type RabiscoPhase = "lobby" | "picking" | "drawing" | "turn_end" | "game_over";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
/** How many times each person draws. */
export const ROUND_CHOICES = [1, 2, 3, 4] as const;
export const DEFAULT_ROUNDS = 2;
/** Drawing time, in seconds. */
export const SECONDS_CHOICES = [60, 80, 100, 120] as const;
export const DEFAULT_SECONDS = 80;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const RABISCO_VERSION = 1;

/** Points of the 1st, 2nd, 3rd... to get the word (from the last one on, the same). */
export const ORDER_POINTS = [10, 8, 7, 6, 5] as const;
export const LEVEL_BONUS: Record<WordLevel, number> = { easy: 0, medium: 2, hard: 5 };
/** Points of whoever draws when everybody gets it (plus the level bonus). */
export const DRAWER_POINTS = 10;
export const MAX_GUESS_CHARS = 50;
/** How many guesses of the turn the room keeps (the oldest drop out). */
export const MAX_GUESSES_KEPT = 40;

type Rng = () => number;

export interface RabiscoStats {
  /** Words I got. */
  guessed: number;
  /** Times I was the first to get it. */
  first: number;
  wrong: number;
  /** Words I drew. */
  drawn: number;
  /** People who got my drawings. */
  understood: number;
}
export const emptyStats = (): RabiscoStats => ({ guessed: 0, first: 0, wrong: 0, drawn: 0, understood: 0 });

export interface RabiscoPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  score: number;
}

export interface Guess {
  n: number;
  by: string;
  text: string;
  /** "right" hides the text from whoever is still guessing; "close" is told only to the guesser. */
  result: "right" | "close" | "wrong";
}

/** One line of the turn's scoreboard, in the order people got it. */
export interface Solve {
  p: string;
  points: number;
}

export type TurnStatus = "picking" | "drawing" | "done" | "skipped";
/** Why the turn ended. */
export type EndReason = "all" | "time" | "gave_up" | "away";

export interface Turn {
  n: number;
  drawerId: string;
  /** The 3 words on the card (ids), SECRET of the drawer. */
  card: number[];
  /** The chosen one, SECRET until the turn ends. */
  wordId: number | null;
  /** Letter positions already open. */
  open: number[];
  /** Server clock of the next letters to open. */
  hintsAt: number[];
  guesses: Guess[];
  nextGuess: number;
  solves: Solve[];
  drawerPoints: number;
  status: TurnStatus;
  reason: EndReason | null;
  lastGuessAt: Record<string, number>;
}

export type RabiscoEvent =
  | { t: "turn"; n: number; drawer: string }
  | { t: "picked"; p: string; level: WordLevel; words: number; letters: number; auto?: boolean }
  | { t: "hint" }
  /** `close` only reaches the guesser. */
  | { t: "wrong"; p: string; text: string; close?: boolean }
  | { t: "solved"; p: string; points: number; place: number }
  | { t: "end"; reason: EndReason; drawer: string; word: string | null; solved: number; drawerPoints: number };

export interface Standing extends RabiscoStats {
  playerId: string;
  name: string;
  score: number;
}

export interface RabiscoState {
  version: number;
  phase: RabiscoPhase;
  players: RabiscoPlayer[];
  hostId: string | null;
  rounds: number;
  seconds: number;
  /** Current turn (1…totalTurns); 0 in the lobby. */
  turnNo: number;
  totalTurns: number;
  turn: Turn | null;
  /** Until when (server clock, ms) the pick / the drawing is valid; 0 = no countdown. */
  deadline: number;
  /** Words that already came out on a card: they don't repeat while others of the same level remain. */
  used: number[];
  events: RabiscoEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
  stats: Record<string, RabiscoStats>;
}

export type Result = { ok: true; state: RabiscoState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: RabiscoState): Result => ({ ok: true, state });

export function createLobby(): RabiscoState {
  return {
    version: RABISCO_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    rounds: DEFAULT_ROUNDS,
    seconds: DEFAULT_SECONDS,
    turnNo: 0,
    totalTurns: 0,
    turn: null,
    deadline: 0,
    used: [],
    events: [],
    eventSeq: 0,
    winnerId: null,
    standings: null,
    gameNumber: 0,
    stats: {},
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: RabiscoPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current)) return current;
  return players[0]?.id ?? null;
}

export function joinLobby(state: RabiscoState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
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
  const players = [...state.players, { id: who.id, name: who.name, avatarUrl, connected: true, score: 0 }];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: RabiscoState, id: string, connected: boolean): RabiscoState {
  const p = state.players.find((x) => x.id === id);
  if (!p || p.connected === connected) return state;
  return { ...state, players: state.players.map((x) => (x.id === id ? { ...x, connected } : x)) };
}

/** Removes from the lobby; in a match in progress it only marks as disconnected (their turn is skipped). */
export function removePlayer(state: RabiscoState, id: string): RabiscoState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

export function setRounds(state: RabiscoState, rounds: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(ROUND_CHOICES as readonly number[]).includes(rounds)) return fail("bad_rounds");
  return ok({ ...state, rounds });
}

export function setSeconds(state: RabiscoState, seconds: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(SECONDS_CHOICES as readonly number[]).includes(seconds)) return fail("bad_seconds");
  return ok({ ...state, seconds });
}

export const canStart = (state: RabiscoState) => state.phase === "lobby" && state.players.length >= MIN_PLAYERS;

// ── Game pieces ─────────────────────────────────────────────────────────────

/** One word of each level, avoiding the ones already used (when a level runs out, all of it comes back). */
export function drawCard(usedIds: number[], rng: Rng): { card: number[]; used: number[] } {
  const used = new Set(usedIds);
  const card = WORD_LEVELS.map((level) => {
    let free = IDS_BY_LEVEL[level].filter((id) => !used.has(id));
    if (free.length === 0) {
      for (const id of IDS_BY_LEVEL[level]) used.delete(id);
      free = [...IDS_BY_LEVEL[level]];
    }
    const id = free[Math.floor(rng() * free.length)];
    used.add(id);
    return id;
  });
  return { card, used: [...used] };
}

/** How many letters a word gives away: never more than a third of it (and none for words of up to 3 letters). */
export const hintsFor = (letters: number): number => Math.min(TIMING.HINTS_AT.length, Math.max(0, Math.floor((letters - 1) / 3)));

const bump = (stats: Record<string, RabiscoStats>, id: string, field: keyof RabiscoStats, by = 1) => ({
  ...stats,
  [id]: { ...(stats[id] ?? emptyStats()), [field]: (stats[id]?.[field] ?? 0) + by },
});

function beginTurn(state: RabiscoState, n: number, rng: Rng, now: number): RabiscoState {
  const drawer = state.players[(n - 1) % state.players.length];
  const { card, used } = drawCard(state.used, rng);
  return {
    ...state,
    phase: "picking",
    turnNo: n,
    turn: {
      n,
      drawerId: drawer.id,
      card,
      wordId: null,
      open: [],
      hintsAt: [],
      guesses: [],
      nextGuess: 1,
      solves: [],
      drawerPoints: 0,
      status: "picking",
      reason: null,
      lastGuessAt: {},
    },
    deadline: now + TIMING.PICK_MS,
    used,
    events: [{ t: "turn", n, drawer: drawer.id }],
    eventSeq: state.eventSeq + 1,
  };
}

export function startGame(state: RabiscoState, rng: Rng, now: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  const fresh: RabiscoState = {
    ...state,
    players: state.players.map((p) => ({ ...p, score: 0 })),
    totalTurns: state.rounds * state.players.length,
    winnerId: null,
    standings: null,
    gameNumber: state.gameNumber + 1,
    stats: {},
  };
  return ok(beginTurn(fresh, 1, rng, now));
}

/** Goes back to the lobby after the match (rematch), keeping whoever is still connected. */
export function returnToLobby(state: RabiscoState): RabiscoState {
  const players = state.players.filter((p) => p.connected).map((p) => ({ ...p, score: 0 }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    turnNo: 0,
    totalTurns: 0,
    turn: null,
    deadline: 0,
    events: [],
    winnerId: null,
    standings: null,
  };
}

// ── The word ───────────────────────────────────────────────────────────────

/** When each letter opens, for a drawing that ends at `deadline`. */
const hintTimes = (word: Word, seconds: number, now: number): number[] =>
  TIMING.HINTS_AT.slice(0, hintsFor(wordShape(word.text).letters)).map((f) => now + Math.round(seconds * 1000 * f));

/** The drawer picks one of the card's words and the clock starts. `auto` = the server picked because time ran out. */
export function pickWord(state: RabiscoState, playerId: string, wordId: number, now: number, auto = false): Result {
  const turn = state.turn;
  if (state.phase !== "picking" || !turn) return fail("not_picking");
  if (playerId !== turn.drawerId) return fail("not_drawer");
  const word = turn.card.includes(wordId) ? wordOf(wordId) : undefined;
  if (!word) return fail("bad_word");
  return ok({
    ...state,
    phase: "drawing",
    turn: { ...turn, wordId, status: "drawing", hintsAt: hintTimes(word, state.seconds, now) },
    deadline: now + state.seconds * 1000,
    stats: bump(state.stats, playerId, "drawn"),
    events: [{ t: "picked", p: playerId, level: word.level, ...wordShape(word.text), ...(auto ? { auto: true } : {}) }],
    eventSeq: state.eventSeq + 1,
  });
}

/** The pick time ran out: the server takes the easy one. */
export function autoPick(state: RabiscoState, now: number): Result {
  if (state.phase !== "picking" || !state.turn) return fail("not_picking");
  return pickWord(state, state.turn.drawerId, state.turn.card[0], now, true);
}

/** Opens one more letter for the guessers. */
export function openLetter(state: RabiscoState, rng: Rng): Result {
  const turn = state.turn;
  const word = wordOf(turn?.wordId);
  if (state.phase !== "drawing" || !turn || !word || turn.hintsAt.length === 0) return fail("no_hint");
  const closed = letterSlots(word.text).filter((i) => !turn.open.includes(i));
  const pick = closed[Math.floor(rng() * closed.length)];
  return ok({ ...state, turn: { ...turn, open: [...turn.open, pick], hintsAt: turn.hintsAt.slice(1) }, events: [{ t: "hint" }], eventSeq: state.eventSeq + 1 });
}

// ── Guessing ───────────────────────────────────────────────────────────────

const solvedIds = (turn: Turn) => new Set(turn.solves.map((s) => s.p));

/** People connected who still have to get it. */
export function stillGuessing(state: RabiscoState): RabiscoPlayer[] {
  const turn = state.turn;
  if (!turn) return [];
  const solved = solvedIds(turn);
  return state.players.filter((p) => p.connected && p.id !== turn.drawerId && !solved.has(p.id));
}

function endTurn(state: RabiscoState, turn: Turn, reason: EndReason): RabiscoState {
  const word = wordOf(turn.wordId);
  const got = turn.solves.length;
  // Who counts as "the table": whoever got it, plus whoever is here and did not.
  const table = got + stillGuessing({ ...state, turn }).length;
  const drawerPoints = word && got > 0 ? Math.max(1, Math.round((DRAWER_POINTS * got) / table)) + LEVEL_BONUS[word.level] : 0;
  return {
    ...state,
    phase: "turn_end",
    deadline: 0,
    players: state.players.map((p) => (p.id === turn.drawerId ? { ...p, score: p.score + drawerPoints } : p)),
    turn: { ...turn, status: reason === "away" ? "skipped" : "done", reason, drawerPoints, hintsAt: [] },
    stats: got > 0 ? bump(state.stats, turn.drawerId, "understood", got) : state.stats,
    events: [...state.events, { t: "end", reason, drawer: turn.drawerId, word: word?.text ?? null, solved: got, drawerPoints }],
    eventSeq: state.eventSeq + 1,
  };
}

export function submitGuess(state: RabiscoState, playerId: string, rawText: string, now: number): Result {
  const turn = state.turn;
  const word = wordOf(turn?.wordId);
  if (state.phase !== "drawing" || !turn || !word) return fail("not_drawing");
  if (!state.players.some((p) => p.id === playerId)) return fail("not_in_room");
  if (playerId === turn.drawerId) return fail("drawer_cannot_guess");
  if (solvedIds(turn).has(playerId)) return fail("already_solved");
  const text = rawText.trim().replace(/\s+/g, " ");
  const key = titleKey(text);
  if (!key || text.length > MAX_GUESS_CHARS) return fail("bad_guess");
  const last = turn.lastGuessAt[playerId];
  if (last !== undefined && now - last < TIMING.GUESS_COOLDOWN_MS) return fail("too_fast");
  if (turn.guesses.some((g) => g.by === playerId && titleKey(g.text) === key)) return fail("already_guessed");

  const result = judgeGuess(text, word);
  const place = turn.solves.length + 1;
  const points = result === "right" ? ORDER_POINTS[Math.min(place, ORDER_POINTS.length) - 1] + LEVEL_BONUS[word.level] : 0;
  const nextTurn: Turn = {
    ...turn,
    guesses: [...turn.guesses, { n: turn.nextGuess, by: playerId, text, result }].slice(-MAX_GUESSES_KEPT),
    nextGuess: turn.nextGuess + 1,
    solves: result === "right" ? [...turn.solves, { p: playerId, points }] : turn.solves,
    lastGuessAt: { ...turn.lastGuessAt, [playerId]: now },
  };
  if (result !== "right") {
    return ok({
      ...state,
      turn: nextTurn,
      stats: bump(state.stats, playerId, "wrong"),
      events: [{ t: "wrong", p: playerId, text, ...(result === "close" ? { close: true } : {}) }],
      eventSeq: state.eventSeq + 1,
    });
  }

  let stats = bump(state.stats, playerId, "guessed");
  if (place === 1) stats = bump(stats, playerId, "first");
  const next: RabiscoState = {
    ...state,
    turn: nextTurn,
    players: state.players.map((p) => (p.id === playerId ? { ...p, score: p.score + points } : p)),
    stats,
    // The first one to get it puts the others in a hurry.
    deadline: place === 1 ? Math.min(state.deadline, now + TIMING.RUSH_MS) : state.deadline,
    events: [{ t: "solved", p: playerId, points, place }],
    eventSeq: state.eventSeq + 1,
  };
  if (stillGuessing(next).length > 0) return ok(next);
  return ok({ ...endTurn(next, nextTurn, "all"), eventSeq: state.eventSeq + 1 });
}

// ── The end of a turn ──────────────────────────────────────────────────────

export function timeUp(state: RabiscoState): Result {
  if (state.phase !== "drawing" || !state.turn) return fail("not_drawing");
  return ok(endTurn({ ...state, events: [] }, state.turn, "time"));
}

/** The drawer gives up on the word: it is revealed, and whoever already got it keeps the points. */
export function giveUp(state: RabiscoState, playerId: string): Result {
  if (state.phase !== "drawing" || !state.turn) return fail("not_drawing");
  if (playerId !== state.turn.drawerId) return fail("not_drawer");
  return ok(endTurn({ ...state, events: [] }, state.turn, "gave_up"));
}

/** Whoever should draw is gone: the turn ends (whoever already got it keeps the points). */
export function skipTurn(state: RabiscoState): Result {
  if ((state.phase !== "picking" && state.phase !== "drawing") || !state.turn) return fail("not_playing");
  return ok(endTurn({ ...state, events: [] }, state.turn, "away"));
}

/** Everybody who was still guessing left the room: nothing to wait for. */
export function everybodyGotIt(state: RabiscoState): boolean {
  return state.phase === "drawing" && !!state.turn && state.turn.solves.length > 0 && stillGuessing(state).length === 0;
}
export function closeTurn(state: RabiscoState): Result {
  if (!everybodyGotIt(state)) return fail("not_drawing");
  return ok(endTurn({ ...state, events: [] }, state.turn!, "all"));
}

function finishGame(state: RabiscoState): RabiscoState {
  const standings: Standing[] = state.players
    .map((p) => ({ ...emptyStats(), ...state.stats[p.id], playerId: p.id, name: p.name, score: p.score }))
    .sort((a, b) => b.score - a.score || b.guessed - a.guessed || b.understood - a.understood);
  return { ...state, phase: "game_over", deadline: 0, winnerId: standings[0].playerId, standings, events: [], eventSeq: state.eventSeq + 1 };
}

export function advanceTurn(state: RabiscoState, rng: Rng, now: number): Result {
  if (state.phase !== "turn_end") return fail("not_turn_end");
  return ok(state.turnNo < state.totalTurns ? beginTurn(state, state.turnNo + 1, rng, now) : finishGame(state));
}

/** The room was empty and the clock kept running: whoever comes back gets the phase's time again. */
export function refreshClock(state: RabiscoState, now: number): RabiscoState {
  if (state.phase === "picking") return { ...state, deadline: now + TIMING.PICK_MS };
  const word = wordOf(state.turn?.wordId);
  if (state.phase !== "drawing" || !state.turn || !word) return state;
  const missing = hintTimes(word, state.seconds, now).slice(state.turn.open.length);
  return { ...state, deadline: now + state.seconds * 1000, turn: { ...state.turn, hintsAt: missing } };
}

// ── What the clients see ───────────────────────────────────────────────────

export interface WordView {
  id: number;
  text: string;
  level: WordLevel;
  /** What the first person to get it earns. */
  worth: number;
}

export interface GuessView {
  n: number;
  by: string;
  /** null = a right guess, hidden from whoever is still guessing. */
  text: string | null;
  result: Guess["result"];
}

export interface RabiscoView {
  phase: RabiscoPhase;
  players: { id: string; name: string; avatarUrl?: string | null; connected: boolean; score: number }[];
  hostId: string | null;
  rounds: number;
  seconds: number;
  turnNo: number;
  totalTurns: number;
  drawerId: string | null;
  status: TurnStatus | null;
  reason: EndReason | null;
  /** The three words, only for the drawer and only while they choose. */
  card: WordView[] | null;
  /** The word: for the drawer, for whoever got it and, once the turn ends, for everybody. */
  word: WordView | null;
  level: WordLevel | null;
  /** One entry per character: the letter where it is open, null where hidden. */
  pattern: (string | null)[];
  guesses: GuessView[];
  solves: Solve[];
  drawerPoints: number;
  deadline: number;
  events: RabiscoEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

const wordView = (w: Word): WordView => ({ id: w.id, text: w.text, level: w.level, worth: ORDER_POINTS[0] + LEVEL_BONUS[w.level] });

/** The view of `viewerId` (null = someone just watching). */
export function toView(state: RabiscoState, viewerId: string | null): RabiscoView {
  const turn = state.turn;
  const word = wordOf(turn?.wordId);
  const finished = turn?.status === "done" || turn?.status === "skipped";
  const isDrawer = !!turn && viewerId !== null && viewerId === turn.drawerId;
  const got = !!turn && viewerId !== null && solvedIds(turn).has(viewerId);
  const knows = !!word && (finished || isDrawer || got);
  return {
    phase: state.phase,
    players: state.players.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl, connected: p.connected, score: p.score })),
    hostId: state.hostId,
    rounds: state.rounds,
    seconds: state.seconds,
    turnNo: state.turnNo,
    totalTurns: state.totalTurns,
    drawerId: turn?.drawerId ?? null,
    status: turn?.status ?? null,
    reason: turn?.reason ?? null,
    card: isDrawer && turn.status === "picking" ? turn.card.map((id) => wordView(WORDS[id])) : null,
    word: knows ? wordView(word) : null,
    level: word?.level ?? null,
    pattern: word ? wordPattern(word.text, turn!.open, knows) : [],
    guesses: (turn?.guesses ?? []).map((g) => ({
      n: g.n,
      by: g.by,
      text: g.result === "right" && !knows ? null : g.text,
      result: g.result === "close" && !finished && viewerId !== g.by ? "wrong" : g.result,
    })),
    solves: turn?.solves ?? [],
    drawerPoints: turn?.drawerPoints ?? 0,
    deadline: state.deadline,
    events: state.events.map((e) => (e.t === "wrong" && e.close && viewerId !== e.p ? { t: "wrong", p: e.p, text: e.text } : e)),
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
