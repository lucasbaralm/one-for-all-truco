// Rules of Mímica Love Songs (multiplayer, 2 to 8 people) as pure functions over a MimicaState,
// same mold as the other games: the room server (party/mimica.ts) is the authority and runs this code.
//
// How to play:
//  • Each turn ONE person does the mime. They get a card with 4 songs (3 from Brazil and 1 from the
//    world, drawn from 300 on each side, covering the last ~40 years with lots of MPB and Brazilian rock) and pick one. The others see only the length of the
//    title (one box per letter) and whether the song is from Brazil or the world, and try to guess by typing.
//  • The mime performer does not speak, make sounds or spell: the call camera is the stage (the game does not
//    stream video, the group opens a call, as in Forca).
//  • Guess the title: the first to guess earns the song's value (10 for Brazil, 15 for world) plus 1 to 5
//    points for speed; the mime performer earns the song's value. Nobody guesses in 90 s: nobody scores.
//  • At the halfway point the first letter of each word appears.
//  • A guess the server rejected over a detail (nickname, spelling): the mime performer can accept it by hand.
//  • Each person does the mime `rounds` times (in room order). At the end, whoever has the most points wins.
//
// The chosen song and the card NEVER leave the server while the turn is open (toView only sends
// the card to the mime performer, the chosen song only to them and, to everyone, after the turn ends).
// The board game's "extra track" does not exist here.

import { IDS_BY_KIND, SONGS, Song, SongKind, isCorrectGuess, songOf } from "./catalog";
import { TIMING } from "./timing";
import { titleKey, titlePattern, titleShape } from "./titles";

export type MimicaPhase = "lobby" | "picking" | "miming" | "turn_end" | "game_over";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
/** How many times each person does the mime. */
export const ROUND_CHOICES = [1, 2, 3, 4, 5] as const;
export const DEFAULT_ROUNDS = 2;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const MIMICA_VERSION = 1;

/** The card: 3 songs from Brazil and 1 from the world. */
export const CARD_BR = 3;
export const CARD_WORLD = 1;
export const SONG_POINTS: Record<SongKind, number> = { br: 10, world: 15 };
/** Speed bonus for whoever guesses (1 to 5, proportional to the time left). */
export const MAX_SPEED_BONUS = 5;
export const MAX_GUESS_CHARS = 60;
/** How many guesses of the turn the room keeps (the oldest drop out). */
export const MAX_GUESSES_KEPT = 30;

type Rng = () => number;

export interface MimicaStats {
  /** Songs that I guessed as a guesser. */
  guessed: number;
  /** My guesses that were wrong. */
  wrong: number;
  /** Mimes that I performed. */
  mimed: number;
  /** Of my mimes, the ones the table guessed. */
  solvedMimes: number;
  /** Of my mimes, the ones nobody guessed. */
  failedMimes: number;
}
export const emptyStats = (): MimicaStats => ({ guessed: 0, wrong: 0, mimed: 0, solvedMimes: 0, failedMimes: 0 });

export interface MimicaPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  score: number;
}

export interface Guess {
  /** Guess number within the turn (what "accept" points to). */
  n: number;
  by: string;
  text: string;
  ok: boolean;
}

export type TurnStatus = "picking" | "miming" | "solved" | "timeout" | "skipped";

export interface Turn {
  n: number;
  mimerId: string;
  /** The 4 songs on the card (ids), SECRET of the mime performer. */
  card: number[];
  /** The chosen one, SECRET of the mime performer until the turn ends. */
  songId: number | null;
  guesses: Guess[];
  nextGuess: number;
  /** 1 = the first letter of each word has already appeared. */
  hint: 0 | 1;
  status: TurnStatus;
  solvedBy: string | null;
  /** When each person last guessed (server clock). */
  lastGuessAt: Record<string, number>;
}

export type MimicaEvent =
  | { t: "turn"; n: number; mimer: string }
  | { t: "picked"; p: string; kind: SongKind; words: number; letters: number; auto?: boolean }
  | { t: "hint" }
  | { t: "wrong"; p: string; text: string }
  | { t: "solved"; p: string; mimer: string; points: number; bonus: number; mimerPoints: number; title: string; artist: string; accepted?: boolean }
  | { t: "timeout"; title: string; artist: string; gaveUp?: boolean }
  | { t: "skipped"; p: string; title: string | null; artist: string | null };

export interface Standing extends MimicaStats {
  playerId: string;
  name: string;
  score: number;
}

export interface MimicaState {
  version: number;
  phase: MimicaPhase;
  players: MimicaPlayer[];
  hostId: string | null;
  /** How many times each person does the mime. */
  rounds: number;
  /** Current turn (1…totalTurns); 0 in the lobby. */
  turnNo: number;
  totalTurns: number;
  turn: Turn | null;
  /** Until when (server clock, ms) the pick / the mime is valid; 0 = no countdown. */
  deadline: number;
  /** When the hint appears (server clock); 0 = no hint pending. */
  hintAt: number;
  /** Songs that have already appeared on a card: they do not repeat while others on the same side remain. */
  used: number[];
  events: MimicaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
  stats?: Record<string, MimicaStats>;
}

export type Result = { ok: true; state: MimicaState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: MimicaState): Result => ({ ok: true, state });

export function createLobby(): MimicaState {
  return {
    version: MIMICA_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    rounds: DEFAULT_ROUNDS,
    turnNo: 0,
    totalTurns: 0,
    turn: null,
    deadline: 0,
    hintAt: 0,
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

function pickHost(players: MimicaPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current)) return current;
  return players[0]?.id ?? null;
}

const newPlayer = (id: string, name: string, avatarUrl: string | null | undefined): MimicaPlayer => ({
  id,
  name,
  avatarUrl: avatarUrl ?? null,
  connected: true,
  score: 0,
});

export function joinLobby(state: MimicaState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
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

export function setPlayerConnected(state: MimicaState, id: string, connected: boolean): MimicaState {
  if (!state.players.some((p) => p.id === id)) return state;
  return { ...state, players: state.players.map((p) => (p.id === id ? { ...p, connected } : p)) };
}

/** Removes from the lobby; in a match in progress it only marks as disconnected (their turn is skipped). */
export function removePlayer(state: MimicaState, id: string): MimicaState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

export function setRounds(state: MimicaState, rounds: number): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(ROUND_CHOICES as readonly number[]).includes(rounds)) return fail("bad_rounds");
  return ok({ ...state, rounds });
}

export function canStart(state: MimicaState): boolean {
  return state.phase === "lobby" && state.players.length >= MIN_PLAYERS;
}

// ── Game pieces ─────────────────────────────────────────────────────────────

const shuffled = <T>(items: T[], rng: Rng): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Draws `count` songs from one side that have not appeared yet (if there are not enough, the whole side goes back into the deck). */
function takeFrom(kind: SongKind, count: number, used: Set<number>, rng: Rng): number[] {
  const pool = IDS_BY_KIND[kind];
  let free = pool.filter((id) => !used.has(id));
  if (free.length < count) {
    for (const id of pool) used.delete(id);
    free = [...pool];
  }
  const picked: number[] = [];
  for (let i = 0; i < count; i++) {
    const j = Math.floor(rng() * free.length);
    picked.push(free.splice(j, 1)[0]);
  }
  for (const id of picked) used.add(id);
  return picked;
}

/** Builds the card: 3 songs from Brazil and 1 from the world, in shuffled order. */
export function drawCard(usedIds: number[], rng: Rng): { card: number[]; used: number[] } {
  const used = new Set(usedIds);
  const card = shuffled([...takeFrom("br", CARD_BR, used, rng), ...takeFrom("world", CARD_WORLD, used, rng)], rng);
  return { card, used: [...used] };
}

export const mimerOf = (state: MimicaState): MimicaPlayer | undefined => state.players.find((p) => p.id === state.turn?.mimerId);

/** The turn's chosen song (undefined while nobody has chosen). */
export const chosenSong = (state: MimicaState): Song | undefined => songOf(state.turn?.songId);

const bump = (stats: Record<string, MimicaStats> | undefined, id: string, field: keyof MimicaStats, by = 1) => ({
  ...stats,
  [id]: { ...(stats?.[id] ?? emptyStats()), [field]: (stats?.[id]?.[field] ?? 0) + by },
});

const addScore = (players: MimicaPlayer[], id: string | null, points: number) => players.map((p) => (p.id === id ? { ...p, score: p.score + points } : p));

/** Opens turn `n`: the mime performer (rotating in room order) has PICK_MS to pick from the card. */
function beginTurn(state: MimicaState, n: number, rng: Rng, now: number): MimicaState {
  const mimer = state.players[(n - 1) % state.players.length];
  const { card, used } = drawCard(state.used, rng);
  return {
    ...state,
    phase: "picking",
    turnNo: n,
    turn: { n, mimerId: mimer.id, card, songId: null, guesses: [], nextGuess: 1, hint: 0, status: "picking", solvedBy: null, lastGuessAt: {} },
    deadline: now + TIMING.PICK_MS,
    hintAt: 0,
    used,
    events: [{ t: "turn", n, mimer: mimer.id }],
    eventSeq: state.eventSeq + 1,
  };
}

export function startGame(state: MimicaState, rng: Rng = Math.random, now = 0): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  return ok(
    beginTurn(
      {
        ...state,
        players: state.players.map((p) => ({ ...p, score: 0 })),
        totalTurns: state.rounds * state.players.length,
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

/** Goes back to the lobby after the match (rematch), keeping whoever is still connected. */
export function returnToLobby(state: MimicaState): MimicaState {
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
    hintAt: 0,
    events: [],
    winnerId: null,
    standings: null,
  };
}

// ── Picking the song ───────────────────────────────────────────────────────

/** The mime performer picks one of the card's songs: the mime starts and the clock runs. `auto` = the server picked because time ran out. */
export function pickSong(state: MimicaState, playerId: string, songId: number, now: number, auto = false): Result {
  const turn = state.turn;
  if (state.phase !== "picking" || !turn) return fail("not_picking");
  if (playerId !== turn.mimerId) return fail("not_mimer");
  const song = turn.card.includes(songId) ? songOf(songId) : undefined;
  if (!song) return fail("bad_song");
  const { words, letters } = titleShape(song.title);
  return ok({
    ...state,
    phase: "miming",
    turn: { ...turn, songId, status: "miming" },
    deadline: now + TIMING.MIME_MS,
    hintAt: now + Math.round(TIMING.MIME_MS * TIMING.HINT_AT),
    stats: bump(state.stats, playerId, "mimed"),
    events: [{ t: "picked", p: playerId, kind: song.kind, words, letters, ...(auto ? { auto: true } : {}) }],
    eventSeq: state.eventSeq + 1,
  });
}

/** The pick time ran out: the server picks one from the card on behalf of whoever did not. */
export function autoPick(state: MimicaState, rng: Rng, now: number): Result {
  const turn = state.turn;
  if (state.phase !== "picking" || !turn) return fail("not_picking");
  return pickSong(state, turn.mimerId, turn.card[Math.floor(rng() * turn.card.length)], now, true);
}

// ── Guessing ───────────────────────────────────────────────────────────────

function closeTurn(state: MimicaState, turn: Turn, patch: Partial<MimicaState>): MimicaState {
  return { ...state, ...patch, turn, phase: "turn_end", deadline: 0, hintAt: 0 };
}

/** Someone guessed (a guess that matched, or one the mime performer accepted): the turn ends and the points go out. */
function solve(state: MimicaState, turn: Turn, guess: Guess, now: number, accepted: boolean): MimicaState {
  const song = songOf(turn.songId)!;
  const base = SONG_POINTS[song.kind];
  const left = Math.max(0, state.deadline - now);
  const bonus = Math.min(MAX_SPEED_BONUS, Math.max(1, Math.ceil((MAX_SPEED_BONUS * left) / TIMING.MIME_MS)));
  const done: Guess = { ...guess, ok: true };
  const guesses = turn.guesses.some((g) => g.n === guess.n) ? turn.guesses.map((g) => (g.n === guess.n ? done : g)) : [...turn.guesses, done];
  const players = addScore(addScore(state.players, guess.by, base + bonus), turn.mimerId, base);
  const stats = bump(bump(state.stats, guess.by, "guessed"), turn.mimerId, "solvedMimes");
  const event: MimicaEvent = {
    t: "solved",
    p: guess.by,
    mimer: turn.mimerId,
    points: base + bonus,
    bonus,
    mimerPoints: base,
    title: song.title,
    artist: song.artist,
    ...(accepted ? { accepted: true } : {}),
  };
  return closeTurn(state, { ...turn, guesses: guesses.slice(-MAX_GUESSES_KEPT), status: "solved", solvedBy: guess.by }, { players, stats, events: [event], eventSeq: state.eventSeq + 1 });
}

/** Title guess from someone at the table (except the mime performer). If right, the turn ends; if wrong, the guess is shown. */
export function submitGuess(state: MimicaState, playerId: string, rawText: string, now: number): Result {
  const turn = state.turn;
  if (state.phase !== "miming" || !turn || turn.songId === null) return fail("not_miming");
  if (!state.players.some((p) => p.id === playerId)) return fail("not_in_room");
  if (playerId === turn.mimerId) return fail("mimer_cannot_guess");
  const text = typeof rawText === "string" ? rawText.trim().replace(/\s+/g, " ") : "";
  const key = titleKey(text);
  if (!key || text.length > MAX_GUESS_CHARS) return fail("bad_guess");
  const last = turn.lastGuessAt[playerId];
  if (last !== undefined && now - last < TIMING.GUESS_COOLDOWN_MS) return fail("too_fast");
  if (turn.guesses.some((g) => g.by === playerId && titleKey(g.text) === key)) return fail("already_guessed");

  const song = songOf(turn.songId)!;
  const guess: Guess = { n: turn.nextGuess, by: playerId, text, ok: false };
  if (isCorrectGuess(text, song)) return ok(solve(state, { ...turn, nextGuess: turn.nextGuess + 1 }, { ...guess, text: song.title }, now, false));

  const next: Turn = {
    ...turn,
    guesses: [...turn.guesses, guess].slice(-MAX_GUESSES_KEPT),
    nextGuess: turn.nextGuess + 1,
    lastGuessAt: { ...turn.lastGuessAt, [playerId]: now },
  };
  return ok({
    ...state,
    turn: next,
    stats: bump(state.stats, playerId, "wrong"),
    events: [{ t: "wrong", p: playerId, text }],
    eventSeq: state.eventSeq + 1,
  });
}

/** The mime performer accepts a guess the server rejected (different spelling, nickname): it counts as a hit. */
export function acceptGuess(state: MimicaState, playerId: string, n: number, now: number): Result {
  const turn = state.turn;
  if (state.phase !== "miming" || !turn || turn.songId === null) return fail("not_miming");
  if (playerId !== turn.mimerId) return fail("not_mimer");
  const guess = turn.guesses.find((g) => g.n === n && !g.ok);
  if (!guess) return fail("no_such_guess");
  return ok(solve(state, turn, guess, now, true));
}

// ── Hint, time up, give up, skip ────────────────────────────────────────

/** Halfway through the time: the first letter of each word appears in the boxes. */
export function showHint(state: MimicaState): Result {
  const turn = state.turn;
  if (state.phase !== "miming" || !turn || turn.hint === 1) return fail("no_hint");
  return ok({ ...state, turn: { ...turn, hint: 1 }, hintAt: 0, events: [{ t: "hint" }], eventSeq: state.eventSeq + 1 });
}

function failTurn(state: MimicaState, gaveUp: boolean): MimicaState {
  const turn = state.turn!;
  const song = songOf(turn.songId)!;
  return closeTurn(
    state,
    { ...turn, status: "timeout" },
    {
      stats: bump(state.stats, turn.mimerId, "failedMimes"),
      events: [{ t: "timeout", title: song.title, artist: song.artist, ...(gaveUp ? { gaveUp: true } : {}) }],
      eventSeq: state.eventSeq + 1,
    }
  );
}

/** The mime time ran out and nobody guessed. */
export function timeoutMime(state: MimicaState): Result {
  if (state.phase !== "miming" || !state.turn || state.turn.songId === null) return fail("not_miming");
  return ok(failTurn(state, false));
}

/** The mime performer gives up: the turn ends with no points, and the song is revealed. */
export function giveUp(state: MimicaState, playerId: string): Result {
  if (state.phase !== "miming" || !state.turn || state.turn.songId === null) return fail("not_miming");
  if (playerId !== state.turn.mimerId) return fail("not_mimer");
  return ok(failTurn(state, true));
}

/** Whoever should do the mime dropped the connection: the turn is skipped, with no penalty. */
export function skipTurn(state: MimicaState): Result {
  const turn = state.turn;
  if ((state.phase !== "picking" && state.phase !== "miming") || !turn) return fail("not_playing");
  const song = songOf(turn.songId);
  return ok(
    closeTurn(
      state,
      { ...turn, status: "skipped" },
      { events: [{ t: "skipped", p: turn.mimerId, title: song?.title ?? null, artist: song?.artist ?? null }], eventSeq: state.eventSeq + 1 }
    )
  );
}

// ── Next turn and end ──────────────────────────────────────────────────────

function finishGame(state: MimicaState): MimicaState {
  const standings: Standing[] = state.players
    .map((p) => ({ ...emptyStats(), ...state.stats?.[p.id], playerId: p.id, name: p.name, score: p.score }))
    .sort((a, b) => b.score - a.score || b.guessed - a.guessed || b.solvedMimes - a.solvedMimes);
  return { ...state, phase: "game_over", deadline: 0, hintAt: 0, winnerId: standings[0].playerId, standings, events: [], eventSeq: state.eventSeq + 1 };
}

/** From the mime standing at the table to the next turn, or to the end of the game. */
export function advanceTurn(state: MimicaState, rng: Rng, now: number): Result {
  if (state.phase !== "turn_end" || !state.turn) return fail("not_turn_end");
  return ok(state.turnNo < state.totalTurns ? beginTurn(state, state.turnNo + 1, rng, now) : finishGame(state));
}

// ── What the clients see ───────────────────────────────────────────────────

export interface MimicaPlayerView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  connected: boolean;
  score: number;
}

export interface SongView {
  id: number;
  title: string;
  artist: string;
  kind: SongKind;
  points: number;
}

export interface GuessView {
  n: number;
  by: string;
  text: string;
  ok: boolean;
}

export interface MimicaView {
  phase: MimicaPhase;
  players: MimicaPlayerView[];
  hostId: string | null;
  rounds: number;
  turnNo: number;
  totalTurns: number;
  mimerId: string | null;
  status: TurnStatus | null;
  /** The card (4 songs), only for the mime performer, while they pick. */
  card: SongView[] | null;
  /** The song, only for the mime performer during the mime and, for everyone, when the turn ends. */
  song: SongView | null;
  /** Brazil or world: everyone knows after the pick. */
  kind: SongKind | null;
  /** How much the chosen song is worth. */
  worth: number | null;
  /** Letter where already revealed, " "/punctuation as they are, null where hidden. Empty while nobody has picked. */
  pattern: (string | null)[];
  hint: 0 | 1;
  guesses: GuessView[];
  solvedBy: string | null;
  deadline: number;
  hintAt: number;
  events: MimicaEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

const songView = (s: Song): SongView => ({ id: s.id, title: s.title, artist: s.artist, kind: s.kind, points: SONG_POINTS[s.kind] });

/** The view of `viewerId` (null = someone just watching): the card and the song are the mime performer's secret until the turn ends. */
export function toView(state: MimicaState, viewerId: string | null): MimicaView {
  const turn = state.turn;
  const song = songOf(turn?.songId);
  const finished = !!turn && (turn.status === "solved" || turn.status === "timeout" || turn.status === "skipped");
  const isMimer = !!turn && viewerId !== null && viewerId === turn.mimerId;
  const seesSong = !!song && (finished || (isMimer && turn.status === "miming"));
  // The events that carry the title only exist once the turn is over: whoever cannot see the song (an old event, a restored room) receives the event without it.
  const events = state.events.map((e): MimicaEvent => {
    if (finished) return e;
    if (e.t === "solved" || e.t === "timeout") return { ...e, title: "", artist: "" };
    if (e.t === "skipped") return { ...e, title: null, artist: null };
    return e;
  });
  return {
    phase: state.phase,
    players: state.players.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl, connected: p.connected, score: p.score })),
    hostId: state.hostId,
    rounds: state.rounds,
    turnNo: state.turnNo,
    totalTurns: state.totalTurns,
    mimerId: turn?.mimerId ?? null,
    status: turn?.status ?? null,
    card: isMimer && turn.status === "picking" ? turn.card.map((id) => songView(SONGS[id])) : null,
    song: seesSong ? songView(song) : null,
    kind: song ? song.kind : null,
    worth: song ? SONG_POINTS[song.kind] : null,
    pattern: song ? titlePattern(song.title, turn!.hint, finished) : [],
    hint: turn?.hint ?? 0,
    guesses: turn ? turn.guesses.map((g) => ({ n: g.n, by: g.by, text: g.text, ok: g.ok })) : [],
    solvedBy: turn?.solvedBy ?? null,
    deadline: state.deadline,
    hintAt: state.hintAt,
    events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
