// Trivia (2 to 10 people): multiple choice questions, everybody answers at the same time and in secret, and a right answer
// is worth more the sooner it comes. Pure rules; the bank of questions is in bank.ts.
//
// The screens may only import TYPES from here (what they need at run time is in config.ts): this file brings the bank
// with it, and the answers must not travel in the site's JavaScript. What the server says to each person goes through
// toView: before the reveal, only who already answered.

import type { BotLevel, Seat, SeatMessage, SeatResult, SeatServerMessage, Seated } from "@/lib/roomkit/seats";
import { fail, pickHost } from "@/lib/roomkit/seats";
import { BANK, type BankQuestion } from "./bank";
import { COUNT_CHOICES, MAX_PLAYERS, MIN_PLAYERS, SECONDS_CHOICES, THEMES, TIMING, type ThemeId, isLastQuestion, isTheme, pointsFor } from "./config";
import type { Difficulty } from "./questions/types";

export { MAX_PLAYERS, MIN_PLAYERS };
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const TRIVIA_VERSION = 2;

export interface MatchQuestion {
  id: string;
  theme: ThemeId;
  difficulty: Difficulty;
  text: string;
  /** Already in the order shown. */
  options: string[];
  /** SECRET until the reveal. */
  right: number;
}

export interface TriviaPlayer extends Seat {
  score: number;
  /** The option chosen in this question. SECRET until the reveal (only that somebody answered is public). */
  choice: number | null;
  /** How long after the question opened. SECRET too. */
  ms: number | null;
  /** Points of the last question. */
  gain: number;
  /** Right answers in a row, now and the best of the match. */
  streak: number;
  bestStreak: number;
  hits: number;
  /** The fastest right answer. */
  fastest: number | null;
  /** Asked to go on, during the reveal or the ranking. */
  ready: boolean;
}

export type TriviaPhase = "lobby" | "ready" | "question" | "reveal" | "ranking" | "game_over";
export type TriviaEvent =
  | { t: "start" }
  | { t: "reveal"; no: number; answer: string; hits: { p: string; gain: number }[] }
  | { t: "streak"; p: string; n: number }
  | { t: "lead"; p: string };

export interface Standing {
  playerId: string;
  name: string;
  score: number;
  hits: number;
  bestStreak: number;
  fastest: number | null;
}

export interface TriviaState extends Seated<TriviaPlayer> {
  version: number;
  phase: TriviaPhase;
  themes: ThemeId[];
  count: number;
  seconds: number;
  /** Question of the moment, from 1 to `count`. */
  no: number;
  /** SECRET: the questions of the match. */
  quiz: MatchQuestion[];
  /** SECRET: what each bot will answer in this question, and when. */
  plan: { id: string; choice: number; ms: number }[];
  /** SECRET: questions already asked in this room, so that a rematch brings others. */
  used: string[];
  openedAt: number;
  deadline: number;
  events: TriviaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export type TriviaResult = SeatResult<TriviaState>;
const ok = (state: TriviaState): TriviaResult => ({ ok: true, state });

export type TriviaClientMessage =
  | SeatMessage
  | { type: "set_themes"; themes: ThemeId[] }
  | { type: "set_count"; count: number }
  | { type: "set_seconds"; seconds: number }
  /** `no` = the question it is about: a click that arrives late never counts for the next one. */
  | { type: "answer"; no: number; option: number }
  | { type: "next"; no: number };
export type TriviaServerMessage = SeatServerMessage<TriviaView>;

const CLEAN = { choice: null, ms: null, gain: 0, ready: false } as const;
export const newPlayer = (seat: Seat): TriviaPlayer => ({
  id: seat.id, name: seat.name, avatarUrl: seat.avatarUrl, bot: seat.bot, connected: seat.connected,
  ...CLEAN, score: 0, streak: 0, bestStreak: 0, hits: 0, fastest: null,
});

export const createLobby = (): TriviaState => ({
  version: TRIVIA_VERSION, phase: "lobby", players: [], hostId: null, themes: [...THEMES], count: 10, seconds: 15, no: 0, quiz: [], plan: [], used: [],
  openedAt: 0, deadline: 0, events: [], eventSeq: 0, winnerId: null, standings: null, gameNumber: 0,
});

// ── Lobby ──────────────────────────────────────────────────────────────────

export function setThemes(state: TriviaState, themes: unknown): TriviaResult {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!Array.isArray(themes) || !themes.every(isTheme)) return fail("bad_themes");
  // Always in the same order, without repeats.
  const picked = THEMES.filter((t) => themes.includes(t));
  if (picked.length === 0) return fail("no_theme");
  return ok({ ...state, themes: picked });
}
export const setCount = (state: TriviaState, count: number): TriviaResult =>
  state.phase !== "lobby" ? fail("not_in_lobby") : (COUNT_CHOICES as readonly number[]).includes(count) ? ok({ ...state, count }) : fail("bad_count");
export const setSeconds = (state: TriviaState, seconds: number): TriviaResult =>
  state.phase !== "lobby" ? fail("not_in_lobby") : (SECONDS_CHOICES as readonly number[]).includes(seconds) ? ok({ ...state, seconds }) : fail("bad_seconds");

export function shuffled<T>(list: readonly T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The difficulty wanted for question `i` (from 0) of `count`: easy to warm up, harder towards the end. */
export function wantedDifficulty(i: number, count: number): Difficulty {
  const at = (i + 1) / count;
  return at <= 0.4 ? 1 : at <= 0.8 ? 2 : 3;
}

/**
 * The questions of a match: the themes take turns, the difficulty rises, and nothing already asked in this room comes back
 * while its theme still has new questions. Returns the new list of used questions too.
 */
export function buildQuiz(themes: readonly ThemeId[], count: number, usedBefore: readonly string[], rng: () => number): { quiz: MatchQuestion[]; used: string[] } {
  let used = new Set(usedBefore);
  const quiz: MatchQuestion[] = [];
  let turn: ThemeId[] = [];
  for (let i = 0; i < count; i++) {
    if (turn.length === 0) {
      turn = shuffled(themes, rng);
      // not the same theme twice in a row when a new round of themes begins
      if (turn.length > 1 && turn[0] === quiz[i - 1]?.theme) turn.push(turn.shift()!);
    }
    const theme = turn.shift()!;
    const here = new Set(quiz.map((q) => q.id));
    let pool = BANK[theme].filter((q) => !used.has(q.id));
    if (pool.length === 0) {
      // The theme ran out: it starts over, except for what this very match already asked.
      used = new Set([...used].filter((id) => here.has(id) || !BANK[theme].some((q) => q.id === id)));
      pool = BANK[theme].filter((q) => !here.has(q.id));
    }
    const wanted = wantedDifficulty(i, count);
    const gap = Math.min(...pool.map((q) => Math.abs(q.difficulty - wanted)));
    const fits = pool.filter((q) => Math.abs(q.difficulty - wanted) === gap);
    const q = fits[Math.floor(rng() * fits.length)];
    used.add(q.id);
    quiz.push(shown(q, rng));
  }
  return { quiz, used: [...used] };
}

function shown(q: BankQuestion, rng: () => number): MatchQuestion {
  const options = shuffled([q.right, ...q.wrong], rng);
  return { id: q.id, theme: q.theme, difficulty: q.difficulty, text: q.text, options, right: options.indexOf(q.right) };
}

export function startGame(state: TriviaState, rng: () => number, now: number): TriviaResult {
  const { quiz, used } = buildQuiz(state.themes, state.count, state.used, rng);
  return ok({
    ...state, phase: "ready", players: state.players.map(newPlayer), no: 1, quiz, used, plan: [], openedAt: 0, deadline: now + TIMING.FIRST_READY_MS,
    events: [{ t: "start" }], eventSeq: state.eventSeq + 1, winnerId: null, standings: null, gameNumber: state.gameNumber + 1,
  });
}

export function returnToLobby(state: TriviaState): TriviaState {
  const players = state.players.filter((p) => p.connected).map(newPlayer);
  return {
    ...createLobby(), themes: state.themes, count: state.count, seconds: state.seconds, used: state.used,
    players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, gameNumber: state.gameNumber,
  };
}

// ── Questions ──────────────────────────────────────────────────────────────

export const currentQuestion = (state: TriviaState): MatchQuestion | null => state.quiz[state.no - 1] ?? null;

/** Whoever the question is waiting for: bots and connected people who have not answered. */
export const waitingFor = (state: TriviaState): TriviaPlayer[] => (state.phase === "question" ? state.players.filter((p) => p.connected && p.choice === null) : []);

export function openQuestion(state: TriviaState, rng: () => number, now: number): TriviaResult {
  if (state.phase !== "ready") return fail("not_now");
  const q = currentQuestion(state)!;
  const total = state.seconds * 1000;
  return ok({
    ...state, phase: "question", openedAt: now, deadline: now + total,
    plan: state.players.filter((p) => p.bot).map((p) => ({ id: p.id, ...botPlan(q, p.bot!, total, rng) })),
    events: [], eventSeq: state.eventSeq + 1,
  });
}

/** `ms` = time since the question opened, measured by the server. */
export function answer(state: TriviaState, id: string, no: number, option: number, ms: number): TriviaResult {
  const me = state.players.find((p) => p.id === id);
  if (!me) return fail("not_in_match");
  if (state.phase !== "question" || no !== state.no || ms > state.seconds * 1000) return fail("too_late");
  if (!Number.isInteger(option) || option < 0 || option > 3) return fail("bad_option");
  if (me.choice !== null) return fail("already_answered");
  return ok({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, choice: option, ms: Math.max(0, Math.round(ms)) } : p)) });
}

/** In order; the same score = the same place. */
export const ranked = <P extends { score: number }>(players: readonly P[]): P[] => [...players].sort((a, b) => b.score - a.score);
/** The one player in front, or null when the first place is shared. */
export function leaderOf(players: readonly { id: string; score: number }[]): string | null {
  const [a, b] = ranked(players);
  return a && a.score > 0 && a.score !== b?.score ? a.id : null;
}

export function closeQuestion(state: TriviaState, now: number): TriviaResult {
  if (state.phase !== "question") return fail("not_now");
  const q = currentQuestion(state)!;
  const double = isLastQuestion(state);
  const players = state.players.map((p): TriviaPlayer => {
    if (p.choice !== q.right) return { ...p, gain: 0, streak: 0 };
    const streak = p.streak + 1;
    const gain = pointsFor(p.ms!, state.seconds * 1000, streak, double);
    return { ...p, gain, streak, bestStreak: Math.max(p.bestStreak, streak), hits: p.hits + 1, score: p.score + gain, fastest: p.fastest === null ? p.ms : Math.min(p.fastest, p.ms!) };
  });
  const events: TriviaEvent[] = [{ t: "reveal", no: state.no, answer: q.options[q.right], hits: ranked(players).filter((p) => p.choice === q.right).map((p) => ({ p: p.id, gain: p.gain })) }];
  for (const p of players) if (p.streak >= 3 && p.streak % 2 === 1) events.push({ t: "streak", p: p.id, n: p.streak });
  const lead = leaderOf(players);
  if (lead && lead !== leaderOf(state.players)) events.push({ t: "lead", p: lead });
  return ok({ ...state, phase: "reveal", players, plan: [], deadline: now + TIMING.REVEAL_MS, events, eventSeq: state.eventSeq + 1 });
}

/** Everybody (every connected person) asked to go on. */
export function allReady(state: TriviaState): boolean {
  if (state.phase !== "reveal" && state.phase !== "ranking") return false;
  const people = state.players.filter((p) => !p.bot && p.connected);
  return people.length > 0 && people.every((p) => p.ready);
}

export function askNext(state: TriviaState, id: string, no: number): TriviaResult {
  const me = state.players.find((p) => p.id === id);
  if (!me) return fail("not_in_match");
  // Too late, or already asked: nothing to say about it.
  if ((state.phase !== "reveal" && state.phase !== "ranking") || no !== state.no || me.ready) return ok(state);
  return ok({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, ready: true } : p)) });
}

/** After the reveal: the ranking (skipped when everybody asked to go on), the next question, or the end. */
export function advance(state: TriviaState, now: number): TriviaResult {
  if (state.phase !== "reveal" && state.phase !== "ranking") return fail("not_now");
  if (isLastQuestion(state)) return ok(finish(state));
  if (state.phase === "reveal" && !allReady(state)) return ok({ ...state, phase: "ranking", deadline: now + TIMING.RANKING_MS, events: [], eventSeq: state.eventSeq + 1 });
  return ok({ ...state, phase: "ready", no: state.no + 1, players: state.players.map((p) => ({ ...p, ...CLEAN })), deadline: now + TIMING.READY_MS, events: [], eventSeq: state.eventSeq + 1 });
}

function finish(state: TriviaState): TriviaState {
  const standings: Standing[] = ranked(state.players).map((p) => ({ playerId: p.id, name: p.name, score: p.score, hits: p.hits, bestStreak: p.bestStreak, fastest: p.fastest }));
  return { ...state, phase: "game_over", deadline: 0, standings, winnerId: leaderOf(state.players), events: [], eventSeq: state.eventSeq + 1 };
}

// ── Bots ───────────────────────────────────────────────────────────────────

/** Chance of a right answer for questions of difficulty 1, 2 and 3. */
export const BOT_KNOWS: Record<BotLevel, readonly [number, number, number]> = { easy: [0.55, 0.38, 0.25], medium: [0.8, 0.6, 0.4], hard: [0.95, 0.83, 0.65] };
/** Part of the time left after reading that a bot takes to decide: from, to. */
const BOT_THINKS: Record<BotLevel, readonly [number, number]> = { easy: [0.25, 0.8], medium: [0.15, 0.65], hard: [0.08, 0.45] };

/** Decided when the question opens. A bot reads first (the longer the question, the longer it takes), like anybody. */
export function botPlan(q: MatchQuestion, level: BotLevel, totalMs: number, rng: () => number): { choice: number; ms: number } {
  const knows = rng() < BOT_KNOWS[level][q.difficulty - 1];
  const wrong = [0, 1, 2, 3].filter((i) => i !== q.right);
  const choice = knows ? q.right : wrong[Math.floor(rng() * 3)];
  const reading = Math.min(totalMs * 0.4, 900 + 18 * (q.text.length + q.options.join("").length));
  const [from, to] = BOT_THINKS[level];
  return { choice, ms: Math.round(reading + (totalMs - reading) * (from + rng() * (to - from))) };
}

// ── What the clients see ───────────────────────────────────────────────────

export interface TriviaPlayerView extends Seat {
  score: number;
  answered: boolean;
  /** null = did not answer, or it is still a secret. */
  choice: number | null;
  ms: number | null;
  gain: number;
  streak: number;
  hits: number;
  ready: boolean;
}

export interface TriviaView extends Seated<TriviaPlayerView> {
  phase: TriviaPhase;
  themes: ThemeId[];
  count: number;
  seconds: number;
  no: number;
  /** Theme and difficulty of the question of the moment: already known while everybody gets ready. */
  theme: ThemeId | null;
  difficulty: Difficulty | null;
  question: { text: string; options: string[] } | null;
  /** The right option, only from the reveal on. */
  right: number | null;
  deadline: number;
  events: TriviaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export function toView(state: TriviaState, viewerId: string | null): TriviaView {
  const { phase } = state;
  const q = phase === "lobby" ? null : currentQuestion(state);
  const open = phase === "reveal" || phase === "ranking" || phase === "game_over";
  return {
    phase,
    players: state.players.map((p) => ({
      id: p.id, name: p.name, avatarUrl: p.avatarUrl, bot: p.bot, connected: p.connected,
      score: p.score,
      answered: p.choice !== null,
      choice: open || p.id === viewerId ? p.choice : null,
      ms: open || p.id === viewerId ? p.ms : null,
      gain: p.gain,
      streak: p.streak,
      hits: p.hits,
      ready: p.ready,
    })),
    hostId: state.hostId,
    themes: state.themes,
    count: state.count,
    seconds: state.seconds,
    no: state.no,
    theme: q?.theme ?? null,
    difficulty: q?.difficulty ?? null,
    question: q && phase !== "ready" ? { text: q.text, options: q.options } : null,
    right: q && open ? q.right : null,
    deadline: state.deadline,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
