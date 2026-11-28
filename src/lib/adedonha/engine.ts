// Adedonha (Stop) rules as pure functions over an AdedonhaState, same mold as the other games: the
// room server (party/adedonha.ts) is the authority and runs this code.
//
// How it's played (2 to 10 people, no bots):
//  • In the lobby the host picks the categories (3 to 12, up to 4 custom ones), how many rounds,
//    the time per round and whether the hard letters (K, W, X, Y) are in the draw.
//  • Each round the server draws a letter not used yet in the match. Everyone fills one answer per
//    category at the same time. The answers are SECRET while writing: each person only receives
//    their own (and, for the others, how many fields they filled).
//  • A player may shout STOP only with every field filled (checked here). STOP or the timer opens a
//    short grace window where answers already on their way still count; then the answers lock.
//  • Review: everyone sees every answer. Empty or wrong first letter is invalid on its own. Each
//    player can flag the others' answers as "não vale": an answer is annulled when MORE than half
//    of the other players (everyone but its author) flag it; a tie stays valid.
//  • Scoring per category: valid and unique = 10, valid but repeated by someone = 5, anything else = 0.
//    Nothing extra for whoever shouted STOP. After the last round, the highest total wins (ties share a position).

import {
  CATALOG,
  Category,
  DEFAULT_CATEGORIES,
  MAX_CATEGORIES,
  MAX_CUSTOM,
  MIN_CATEGORIES,
  AnswerCheck,
  answerKey,
  checkAnswer,
  cleanAnswer,
  cleanCategoryLabel,
  isFilled,
  letterPool,
} from "./categories";
import { TIMING, writingMs } from "./timing";

export type AdedonhaPhase = "lobby" | "drawing" | "writing" | "stopping" | "review" | "results" | "game_over";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const ROUND_CHOICES = [3, 5, 8, 10] as const;
export const DEFAULT_ROUNDS = 5;
export const SECONDS_CHOICES = [60, 90, 120, 180] as const;
export const DEFAULT_SECONDS = 120;
export const UNIQUE_POINTS = 10;
export const SHARED_POINTS = 5;
/** Bumped when the saved state shape changes (an old room falls back to the lobby instead of crashing). */
export const ADEDONHA_VERSION = 1;

type Rng = () => number;

export interface AdedonhaStats {
  /** Answers worth 10 (valid and unique). */
  tens: number;
  /** Answers worth 5 (valid but repeated). */
  fives: number;
  /** MY answers annulled by the table. */
  annulled: number;
  /** STOPs I shouted. */
  stops: number;
}
export const emptyStats = (): AdedonhaStats => ({ tens: 0, fives: 0, annulled: 0, stops: 0 });

export interface AdedonhaPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  score: number;
}

export interface AdedonhaSettings {
  /** Ids of the selected categories (built-in or custom). */
  selected: string[];
  /** Custom categories the host added (up to 4). */
  custom: Category[];
  /** Counter for custom category ids ("custom1", "custom2"...): an id is never reused. */
  customSeq: number;
  rounds: number;
  /** Writing time per round. */
  seconds: number;
  /** K, W, X and Y are in the draw. */
  hardLetters: boolean;
}

export interface RoundState {
  n: number;
  /** The round's letter. Hidden from the clients while it is being drawn. */
  letter: string;
  /** player → category → answer. SECRET until the review (each one only sees their own). */
  answers: Record<string, Record<string, string>>;
  /** Who shouted STOP (null = the timer ran out, or nobody yet). */
  stoppedBy: string | null;
  stopReason: "stop" | "time" | null;
  /** author → category → who flagged it as "não vale". */
  flags: Record<string, Record<string, string[]>>;
  /** Who pressed "Pronto" in the review. */
  ready: string[];
  /** Points of each player in this round (only after the review). */
  points: Record<string, number> | null;
}

export interface RoundResult {
  n: number;
  letter: string;
  points: Record<string, number>;
  stoppedBy: string | null;
}

export type AdedonhaEvent =
  | { t: "draw"; n: number }
  | { t: "round"; n: number; letter: string }
  | { t: "stop"; p: string }
  | { t: "time" }
  | { t: "review" }
  | { t: "annulled"; p: string; c: string }
  | { t: "scored"; p: string; points: number };

export interface Standing extends AdedonhaStats {
  playerId: string;
  name: string;
  score: number;
  /** Position (1 = first). Ties share it. */
  rank: number;
}

export interface AdedonhaState {
  version: number;
  phase: AdedonhaPhase;
  players: AdedonhaPlayer[];
  hostId: string | null;
  settings: AdedonhaSettings;
  /** The match's categories (taken from the settings when it starts; empty in the lobby). */
  categories: Category[];
  roundNo: number;
  /** Letters already drawn in this match (the current one included). */
  usedLetters: string[];
  round: RoundState | null;
  /** When the current phase ends (game clock, ms); 0 = no countdown. */
  deadline: number;
  /** Points of each finished round. */
  results: RoundResult[];
  events: AdedonhaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
  stats: Record<string, AdedonhaStats>;
}

export type Result = { ok: true; state: AdedonhaState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: AdedonhaState): Result => ({ ok: true, state });

export const defaultSettings = (): AdedonhaSettings => ({
  selected: [...DEFAULT_CATEGORIES],
  custom: [],
  customSeq: 0,
  rounds: DEFAULT_ROUNDS,
  seconds: DEFAULT_SECONDS,
  hardLetters: false,
});

export function createLobby(): AdedonhaState {
  return {
    version: ADEDONHA_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    settings: defaultSettings(),
    categories: [],
    roundNo: 0,
    usedLetters: [],
    round: null,
    deadline: 0,
    results: [],
    events: [],
    eventSeq: 0,
    winnerId: null,
    standings: null,
    gameNumber: 0,
    stats: {},
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: AdedonhaPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current)) return current;
  return players[0]?.id ?? null;
}

export function joinLobby(state: AdedonhaState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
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
  const players = [...state.players, { id: who.id, name: who.name, avatarUrl: who.avatarUrl ?? null, connected: true, score: 0 }];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: AdedonhaState, id: string, connected: boolean): AdedonhaState {
  if (!state.players.some((p) => p.id === id && p.connected !== connected)) return state;
  return { ...state, players: state.players.map((p) => (p.id === id ? { ...p, connected } : p)) };
}

/** Leaves the lobby; during a match it only marks the player as disconnected (their answers still count). */
export function removePlayer(state: AdedonhaState, id: string): AdedonhaState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

/** Every category the lobby offers: the built-in list plus the custom ones. */
export const allCategories = (settings: AdedonhaSettings): Category[] => [...CATALOG, ...settings.custom];

/** The selected categories, in display order (built-in first, custom after). */
export const activeCategories = (settings: AdedonhaSettings): Category[] => allCategories(settings).filter((c) => settings.selected.includes(c.id));

const withSettings = (state: AdedonhaState, patch: Partial<AdedonhaSettings>) => ({ ...state, settings: { ...state.settings, ...patch } });

export function toggleCategory(state: AdedonhaState, id: string): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  const s = state.settings;
  if (!allCategories(s).some((c) => c.id === id)) return fail("unknown_category");
  if (s.selected.includes(id)) {
    if (s.selected.length <= MIN_CATEGORIES) return fail("min_categories");
    return ok(withSettings(state, { selected: s.selected.filter((c) => c !== id) }));
  }
  if (s.selected.length >= MAX_CATEGORIES) return fail("max_categories");
  return ok(withSettings(state, { selected: [...s.selected, id] }));
}

/** Adds a custom category (selected right away when there is room for it). */
export function addCustomCategory(state: AdedonhaState, raw: string): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  const s = state.settings;
  const label = cleanCategoryLabel(raw);
  if (!label) return fail("bad_category");
  if (s.custom.length >= MAX_CUSTOM) return fail("max_custom");
  const key = answerKey(label);
  if (allCategories(s).some((c) => answerKey(c.label) === key || answerKey(c.short) === key)) return fail("duplicate_category");
  const id = `custom${s.customSeq + 1}`;
  const category: Category = { id, label, short: label };
  const selected = s.selected.length < MAX_CATEGORIES ? [...s.selected, id] : s.selected;
  return ok(withSettings(state, { custom: [...s.custom, category], customSeq: s.customSeq + 1, selected }));
}

export function removeCustomCategory(state: AdedonhaState, id: string): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  const s = state.settings;
  if (!s.custom.some((c) => c.id === id)) return fail("unknown_category");
  if (s.selected.includes(id) && s.selected.length <= MIN_CATEGORIES) return fail("min_categories");
  return ok(withSettings(state, { custom: s.custom.filter((c) => c.id !== id), selected: s.selected.filter((c) => c !== id) }));
}

export function setRounds(state: AdedonhaState, rounds: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(ROUND_CHOICES as readonly number[]).includes(rounds)) return fail("bad_rounds");
  return ok(withSettings(state, { rounds }));
}

export function setSeconds(state: AdedonhaState, seconds: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(SECONDS_CHOICES as readonly number[]).includes(seconds)) return fail("bad_seconds");
  return ok(withSettings(state, { seconds }));
}

export function setHardLetters(state: AdedonhaState, on: boolean): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (typeof on !== "boolean") return fail("bad_setting");
  return ok(withSettings(state, { hardLetters: on }));
}

export function canStart(state: AdedonhaState): boolean {
  const n = activeCategories(state.settings).length;
  return state.phase === "lobby" && state.players.length >= MIN_PLAYERS && n >= MIN_CATEGORIES && n <= MAX_CATEGORIES;
}

// ── Pieces of the match ────────────────────────────────────────────────────

const isSeated = (state: AdedonhaState, id: string) => state.players.some((p) => p.id === id);

/** How many of the match's categories this player has filled. */
export const filledCount = (answers: Record<string, string> | undefined, categories: Category[]): number =>
  categories.filter((c) => isFilled(answers?.[c.id])).length;

/** A letter not drawn yet in this match (hard letters only when they are on). */
export function drawLetter(used: string[], hard: boolean, rng: Rng): string {
  const pool = letterPool(hard);
  const free = pool.filter((l) => !used.includes(l));
  // With at most 10 rounds there is always a free letter; the fallback only keeps the function total.
  const from = free.length > 0 ? free : pool;
  return from[Math.floor(rng() * from.length) % from.length];
}

/** Opens round `n`: the letter is drawn (secret until the animation ends). */
function beginDrawing(state: AdedonhaState, n: number, rng: Rng, now: number): AdedonhaState {
  const letter = drawLetter(state.usedLetters, state.settings.hardLetters, rng);
  const round: RoundState = { n, letter, answers: {}, stoppedBy: null, stopReason: null, flags: {}, ready: [], points: null };
  return {
    ...state,
    phase: "drawing",
    roundNo: n,
    round,
    usedLetters: [...state.usedLetters, letter],
    deadline: now + TIMING.DRAW_MS,
    events: [{ t: "draw", n }],
    eventSeq: state.eventSeq + 1,
  };
}

export function startGame(state: AdedonhaState, rng: Rng, now = 0): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  const categories = activeCategories(state.settings);
  if (categories.length < MIN_CATEGORIES) return fail("min_categories");
  if (categories.length > MAX_CATEGORIES) return fail("max_categories");
  return ok(
    beginDrawing(
      {
        ...state,
        players: state.players.map((p) => ({ ...p, score: 0 })),
        categories,
        usedLetters: [],
        results: [],
        winnerId: null,
        standings: null,
        gameNumber: state.gameNumber + 1,
        stats: {},
      },
      1,
      rng,
      now
    )
  );
}

/** The draw animation ended: the letter shows up and the clock starts. */
export function beginWriting(state: AdedonhaState, now: number): Result {
  if (state.phase !== "drawing" || !state.round) return fail("not_drawing");
  return ok({
    ...state,
    phase: "writing",
    deadline: now + writingMs(state.settings.seconds),
    events: [{ t: "round", n: state.round.n, letter: state.round.letter }],
    eventSeq: state.eventSeq + 1,
  });
}

/** Back to the lobby after the match (rematch), keeping whoever is still connected and the settings. */
export function returnToLobby(state: AdedonhaState): AdedonhaState {
  const players = state.players.filter((p) => p.connected).map((p) => ({ ...p, score: 0 }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    categories: [],
    roundNo: 0,
    usedLetters: [],
    round: null,
    deadline: 0,
    results: [],
    events: [],
    winnerId: null,
    standings: null,
  };
}

// ── Writing ────────────────────────────────────────────────────────────────

const roundError = (state: AdedonhaState, round: unknown): string | null =>
  typeof round !== "number" || round !== state.roundNo ? "stale_round" : null;

/**
 * Keeps the latest answers of a player (only the keys sent are touched). Accepted while writing and
 * during the grace window after STOP; locked after it. Returns the same state when nothing changed.
 */
export function submitAnswers(state: AdedonhaState, playerId: string, round: number, answers: Record<string, unknown>): Result {
  if (state.phase === "review" || state.phase === "results" || state.phase === "game_over") return fail("answers_locked");
  if ((state.phase !== "writing" && state.phase !== "stopping") || !state.round) return fail("not_writing");
  const stale = roundError(state, round);
  if (stale) return fail(stale);
  if (!isSeated(state, playerId)) return fail("not_in_game");
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return fail("bad_answers");

  const current = state.round.answers[playerId] ?? {};
  const next: Record<string, string> = { ...current };
  let changed = false;
  for (const c of state.categories) {
    if (!Object.prototype.hasOwnProperty.call(answers, c.id)) continue;
    const raw = answers[c.id];
    if (typeof raw !== "string") return fail("bad_answers");
    const clean = cleanAnswer(raw);
    if ((current[c.id] ?? "") !== clean) changed = true;
    if (clean) next[c.id] = clean;
    else delete next[c.id];
  }
  if (!changed) return ok(state);
  return ok({ ...state, round: { ...state.round, answers: { ...state.round.answers, [playerId]: next } } });
}

/** STOP: only while writing and only with every field filled (the server checks its own copy). */
export function callStop(state: AdedonhaState, playerId: string, round: number, now: number): Result {
  if (state.phase === "stopping") return fail("already_stopped");
  if (state.phase !== "writing" || !state.round) return fail("not_writing");
  const stale = roundError(state, round);
  if (stale) return fail(stale);
  if (!isSeated(state, playerId)) return fail("not_in_game");
  if (filledCount(state.round.answers[playerId], state.categories) < state.categories.length) return fail("not_all_filled");
  return ok({
    ...state,
    phase: "stopping",
    round: { ...state.round, stoppedBy: playerId, stopReason: "stop" },
    deadline: now + TIMING.GRACE_MS,
    stats: bump(state.stats, playerId, "stops"),
    events: [{ t: "stop", p: playerId }],
    eventSeq: state.eventSeq + 1,
  });
}

/** The writing time ran out: same grace window as a STOP. */
export function timeUp(state: AdedonhaState, now: number): Result {
  if (state.phase !== "writing" || !state.round) return fail("not_writing");
  return ok({
    ...state,
    phase: "stopping",
    round: { ...state.round, stoppedBy: null, stopReason: "time" },
    deadline: now + TIMING.GRACE_MS,
    events: [{ t: "time" }],
    eventSeq: state.eventSeq + 1,
  });
}

/** End of the grace window: the answers lock and the review opens. */
export function lockAnswers(state: AdedonhaState, now: number): Result {
  if (state.phase !== "stopping" || !state.round) return fail("not_stopping");
  return ok({ ...state, phase: "review", deadline: now + TIMING.REVIEW_MS, events: [{ t: "review" }], eventSeq: state.eventSeq + 1 });
}

// ── Review ─────────────────────────────────────────────────────────────────

export type CellPoints = 0 | 5 | 10;

export interface CellScore {
  answer: string;
  check: AnswerCheck;
  /** Who flagged it as "não vale" (only players other than the author). */
  flaggedBy: string[];
  annulled: boolean;
  /** Another valid answer in the same category has the same key. */
  repeated: boolean;
  points: CellPoints;
}

/** More than half of the OTHER players (everyone but the author) flagged it; a tie stays valid. */
export const isAnnulled = (flags: number, tableSize: number) => flags * 2 > tableSize - 1;

/**
 * The whole table of a round: for each player and category, whether the answer counts and how much.
 * `playerIds` = everyone seated (connected or not), which is what the annul majority counts.
 */
export function scoreRound(round: RoundState, playerIds: string[], categories: Category[]): Record<string, Record<string, CellScore>> {
  const table: Record<string, Record<string, CellScore>> = {};
  for (const id of playerIds) table[id] = {};
  for (const c of categories) {
    const counts = new Map<string, number>();
    for (const id of playerIds) {
      const answer = round.answers[id]?.[c.id] ?? "";
      const check = checkAnswer(answer, round.letter);
      const flaggedBy = (round.flags[id]?.[c.id] ?? []).filter((f) => f !== id && playerIds.includes(f));
      const annulled = check === "ok" && isAnnulled(flaggedBy.length, playerIds.length);
      table[id][c.id] = { answer, check, flaggedBy, annulled, repeated: false, points: 0 };
      if (check === "ok" && !annulled) {
        const key = answerKey(answer);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    for (const id of playerIds) {
      const cell = table[id][c.id];
      if (cell.check !== "ok" || cell.annulled) continue;
      const repeated = (counts.get(answerKey(cell.answer)) ?? 0) > 1;
      cell.repeated = repeated;
      cell.points = repeated ? SHARED_POINTS : UNIQUE_POINTS;
    }
  }
  return table;
}

/** Points of each player in a scored table. */
export function roundTotals(table: Record<string, Record<string, CellScore>>): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const [id, cells] of Object.entries(table)) totals[id] = Object.values(cells).reduce((n, c) => n + c.points, 0);
  return totals;
}

/** Flags (or unflags) someone else's answer as "não vale". Only answers that are valid on their own can be flagged. */
export function toggleFlag(state: AdedonhaState, flagger: string, round: number, author: string, categoryId: string, on: boolean): Result {
  if (state.phase !== "review" || !state.round) return fail("not_review");
  const stale = roundError(state, round);
  if (stale) return fail(stale);
  if (!isSeated(state, flagger)) return fail("not_in_game");
  if (!isSeated(state, author) || !state.categories.some((c) => c.id === categoryId)) return fail("bad_flag");
  if (author === flagger) return fail("own_answer");
  if (checkAnswer(state.round.answers[author]?.[categoryId], state.round.letter) !== "ok") return fail("not_flaggable");
  const current = state.round.flags[author]?.[categoryId] ?? [];
  const has = current.includes(flagger);
  if (has === !!on) return ok(state);
  const nextList = on ? [...current, flagger] : current.filter((f) => f !== flagger);
  const flags = { ...state.round.flags, [author]: { ...state.round.flags[author], [categoryId]: nextList } };
  return ok({ ...state, round: { ...state.round, flags } });
}

export function setReady(state: AdedonhaState, playerId: string, round: number, ready: boolean): Result {
  if (state.phase !== "review" || !state.round) return fail("not_review");
  const stale = roundError(state, round);
  if (stale) return fail(stale);
  if (!isSeated(state, playerId)) return fail("not_in_game");
  const has = state.round.ready.includes(playerId);
  if (has === !!ready) return ok(state);
  const list = ready ? [...state.round.ready, playerId] : state.round.ready.filter((p) => p !== playerId);
  return ok({ ...state, round: { ...state.round, ready: list } });
}

/** Every CONNECTED player pressed "Pronto" (disconnected ones never hold the review). */
export function allReady(state: AdedonhaState): boolean {
  if (state.phase !== "review" || !state.round) return false;
  const connected = state.players.filter((p) => p.connected);
  const ready = state.round.ready;
  return connected.length > 0 && connected.every((p) => ready.includes(p.id));
}

const bump = (stats: Record<string, AdedonhaStats>, id: string, field: keyof AdedonhaStats, by = 1): Record<string, AdedonhaStats> => ({
  ...stats,
  [id]: { ...(stats[id] ?? emptyStats()), [field]: (stats[id]?.[field] ?? 0) + by },
});

/** Closes the review: the round's points are added up and the results show. */
export function finishReview(state: AdedonhaState, now: number): Result {
  if (state.phase !== "review" || !state.round) return fail("not_review");
  const round = state.round;
  const ids = state.players.map((p) => p.id);
  const table = scoreRound(round, ids, state.categories);
  const points = roundTotals(table);
  let stats = state.stats;
  const annulled: AdedonhaEvent[] = [];
  for (const id of ids) {
    for (const c of state.categories) {
      const cell = table[id][c.id];
      if (cell.points === UNIQUE_POINTS) stats = bump(stats, id, "tens");
      else if (cell.points === SHARED_POINTS) stats = bump(stats, id, "fives");
      if (cell.annulled) {
        stats = bump(stats, id, "annulled");
        annulled.push({ t: "annulled", p: id, c: c.id });
      }
    }
  }
  const scored: AdedonhaEvent[] = [...ids]
    .sort((a, b) => points[b] - points[a] || ids.indexOf(a) - ids.indexOf(b))
    .map((p) => ({ t: "scored", p, points: points[p] }));
  return ok({
    ...state,
    phase: "results",
    players: state.players.map((p) => ({ ...p, score: p.score + points[p.id] })),
    round: { ...round, points },
    results: [...state.results, { n: round.n, letter: round.letter, points, stoppedBy: round.stoppedBy }],
    stats,
    deadline: now + TIMING.RESULTS_MS,
    events: [...annulled, ...scored],
    eventSeq: state.eventSeq + 1,
  });
}

// ── Next round and the end ─────────────────────────────────────────────────

/** Final standings: highest total first; equal totals share the position (10s, then 5s, only order the list). */
export function computeStandings(state: AdedonhaState): Standing[] {
  const seat = (id: string) => state.players.findIndex((p) => p.id === id);
  const rows = state.players.map((p) => ({ ...emptyStats(), ...state.stats[p.id], playerId: p.id, name: p.name, score: p.score, rank: 0 }));
  rows.sort((a, b) => b.score - a.score || b.tens - a.tens || b.fives - a.fives || seat(a.playerId) - seat(b.playerId));
  return rows.map((r) => ({ ...r, rank: 1 + rows.filter((o) => o.score > r.score).length }));
}

function finishGame(state: AdedonhaState): AdedonhaState {
  const standings = computeStandings(state);
  return { ...state, phase: "game_over", deadline: 0, winnerId: standings[0]?.playerId ?? null, standings, events: [], eventSeq: state.eventSeq + 1 };
}

/** From the results to the next draw, or to the end of the match after the last round. */
export function advanceRound(state: AdedonhaState, rng: Rng, now: number): Result {
  if (state.phase !== "results" || !state.round) return fail("not_results");
  return ok(state.roundNo < state.settings.rounds ? beginDrawing(state, state.roundNo + 1, rng, now) : finishGame(state));
}

/** Full length of the current phase (a paused room that wakes up gets it again). 0 = the phase has no clock. */
export function phaseWindow(state: AdedonhaState): number {
  switch (state.phase) {
    case "drawing":
      return TIMING.DRAW_MS;
    case "writing":
      return writingMs(state.settings.seconds);
    case "stopping":
      return TIMING.GRACE_MS;
    case "review":
      return TIMING.REVIEW_MS;
    case "results":
      return TIMING.RESULTS_MS;
    default:
      return 0;
  }
}

// ── What the clients see ───────────────────────────────────────────────────

export interface AdedonhaPlayerView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  score: number;
  /** While writing: how many fields this player filled (never WHAT). */
  filled: number;
  /** In the review: pressed "Pronto". */
  ready: boolean;
}

export interface CellView {
  answer: string;
  check: AnswerCheck;
  /** How many players flagged it. */
  flags: number;
  /** The viewer flagged it. */
  flaggedByMe: boolean;
  annulled: boolean;
  repeated: boolean;
  /** Live while reviewing (it changes with the flags); final in the results. */
  points: CellPoints;
}

export interface AdedonhaView {
  phase: AdedonhaPhase;
  players: AdedonhaPlayerView[];
  hostId: string | null;
  settings: AdedonhaSettings;
  /** The match's categories (in the lobby: the ones selected right now). */
  categories: Category[];
  rounds: number;
  roundNo: number;
  /** The round's letter; null while it is being drawn. */
  letter: string | null;
  usedLetters: string[];
  deadline: number;
  stoppedBy: string | null;
  stopReason: "stop" | "time" | null;
  /** While writing: the viewer's OWN answers (to restore them after a reload). Null for spectators. */
  myAnswers: Record<string, string> | null;
  /** From the review on: player → category → the answer and what it is worth. Null while answers are secret. */
  board: Record<string, Record<string, CellView>> | null;
  /** Points of the round (results and game over). */
  roundPoints: Record<string, number> | null;
  results: RoundResult[];
  events: AdedonhaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

const ANSWERS_SECRET: readonly AdedonhaPhase[] = ["drawing", "writing", "stopping"];

/** The view of `viewerId` (null = someone just watching): nobody receives another player's answers before the review. */
export function toView(state: AdedonhaState, viewerId: string | null): AdedonhaView {
  const round = state.round;
  const secret = ANSWERS_SECRET.includes(state.phase);
  const seated = viewerId !== null && isSeated(state, viewerId);
  const writing = !!round && (state.phase === "writing" || state.phase === "stopping");
  const ids = state.players.map((p) => p.id);
  const categories = state.phase === "lobby" ? activeCategories(state.settings) : state.categories;

  let board: AdedonhaView["board"] = null;
  if (round && !secret && state.phase !== "lobby") {
    const table = scoreRound(round, ids, state.categories);
    board = {};
    for (const id of ids) {
      board[id] = {};
      for (const c of state.categories) {
        const cell = table[id][c.id];
        board[id][c.id] = {
          answer: cell.answer,
          check: cell.check,
          flags: cell.flaggedBy.length,
          flaggedByMe: viewerId !== null && cell.flaggedBy.includes(viewerId),
          annulled: cell.annulled,
          repeated: cell.repeated,
          points: cell.points,
        };
      }
    }
  }

  return {
    phase: state.phase,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      connected: p.connected,
      score: p.score,
      filled: writing ? filledCount(round!.answers[p.id], state.categories) : 0,
      ready: state.phase === "review" && !!round && round.ready.includes(p.id),
    })),
    hostId: state.hostId,
    settings: state.settings,
    categories,
    rounds: state.settings.rounds,
    roundNo: state.roundNo,
    letter: round && state.phase !== "drawing" ? round.letter : null,
    // The letter being drawn is the last one in the list: it stays out until it shows up.
    usedLetters: state.phase === "drawing" ? state.usedLetters.slice(0, -1) : state.usedLetters,
    deadline: state.deadline,
    stoppedBy: round?.stoppedBy ?? null,
    stopReason: round?.stopReason ?? null,
    myAnswers: writing && seated ? { ...(round!.answers[viewerId!] ?? {}) } : null,
    board,
    roundPoints: round?.points ?? null,
    results: state.results,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
