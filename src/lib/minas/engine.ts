// Campo Minado, the versus kind (2 to 6 people): everybody clears the SAME field, each on their own copy, at the same
// time. The first to open every safe square wins. Stepping on a mine doesn't end it: you are stuck for a few seconds.
//
// The mines and other people's copies never leave the server: toView sends my squares and how far everybody is.

import type { Seat, SeatMessage, SeatResult, SeatServerMessage, Seated } from "@/lib/roomkit/seats";
import { fail, pickHost } from "@/lib/roomkit/seats";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const MINAS_VERSION = 1;

export const FIELD_IDS = ["small", "medium", "large"] as const;
export type FieldId = (typeof FIELD_IDS)[number];
export const FIELDS: Record<FieldId, { label: string; cols: number; rows: number; mines: number }> = {
  small: { label: "Quintal", cols: 9, rows: 9, mines: 12 },
  medium: { label: "Sítio", cols: 12, rows: 12, mines: 26 },
  large: { label: "Fazenda", cols: 16, rows: 14, mines: 44 },
};

export const TIMING = {
  /** 3, 2, 1... before the squares can be touched. */
  COUNTDOWN_MS: 3500,
  /** Stuck after stepping on a mine. */
  STUCK_MS: 5000,
  /** A bot opens a square every so often (min to max), and how often it steps on a mine. */
  BOT: { easy: [2600, 4600, 0.07], medium: [1500, 2900, 0.04], hard: [800, 1700, 0.02] } as Record<string, [number, number, number]>,
  /** Safety net: nobody plays the same field forever. */
  LIMIT_MS: 15 * 60_000,
} as const;

export interface MinasPlayer extends Seat {
  /** Squares open (safe ones and mines already stepped on). SECRET to the others. */
  open: boolean[];
  flags: number[];
  booms: number;
  /** Until when (server clock) they can't touch anything. */
  stuckUntil: number;
}

export type MinasEvent = { t: "start" } | { t: "boom"; p: string } | { t: "half"; p: string } | { t: "end"; p: string };

export interface Standing {
  playerId: string;
  name: string;
  /** Share of the safe squares opened, 0 to 100. */
  percent: number;
  booms: number;
  flags: number;
}

export interface MinasState extends Seated<MinasPlayer> {
  version: number;
  phase: "lobby" | "playing" | "game_over";
  field: FieldId;
  /** SECRET. */
  mines: boolean[];
  /** When the squares unlock (server clock). */
  startAt: number;
  events: MinasEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  tookMs: number;
  gameNumber: number;
}

export type MinasResult = SeatResult<MinasState>;
const ok = (state: MinasState): MinasResult => ({ ok: true, state });

export type MinasClientMessage =
  | SeatMessage
  | { type: "set_field"; field: FieldId }
  | { type: "open"; at: number }
  /** Puts or takes a flag. */
  | { type: "flag"; at: number }
  /** On an open number with all its flags in place: opens the squares around it. */
  | { type: "around"; at: number };
export type MinasServerMessage = SeatServerMessage<MinasView>;

export const newPlayer = (seat: Seat): MinasPlayer => ({ ...seat, open: [], flags: [], booms: 0, stuckUntil: 0 });

export const createLobby = (): MinasState => ({
  version: MINAS_VERSION,
  phase: "lobby",
  players: [],
  hostId: null,
  field: "medium",
  mines: [],
  startAt: 0,
  events: [],
  eventSeq: 0,
  winnerId: null,
  standings: null,
  tookMs: 0,
  gameNumber: 0,
});

export const setField = (state: MinasState, field: unknown): MinasResult =>
  state.phase !== "lobby" ? fail("not_in_lobby") : FIELD_IDS.includes(field as FieldId) ? ok({ ...state, field: field as FieldId }) : fail("bad_field");

export function around(field: FieldId, at: number): number[] {
  const { cols, rows } = FIELDS[field];
  const [r, c] = [Math.floor(at / cols), at % cols];
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && r + dr >= 0 && r + dr < rows && c + dc >= 0 && c + dc < cols) out.push((r + dr) * cols + c + dc);
  return out;
}

const countAround = (field: FieldId, mines: readonly boolean[], at: number) => around(field, at).filter((i) => mines[i]).length;

/** Opens `at` and, from an empty square, everything connected to it. Changes `open` in place. */
function spread(field: FieldId, mines: readonly boolean[], open: boolean[], at: number) {
  const stack = [at];
  while (stack.length > 0) {
    const i = stack.pop()!;
    if (open[i]) continue;
    open[i] = true;
    if (!mines[i] && countAround(field, mines, i) === 0) stack.push(...around(field, i).filter((n) => !open[n]));
  }
}

/** The field and the clearing everybody starts from: the middle is always free, so nobody begins by guessing. */
export function layField(field: FieldId, rng: () => number): { mines: boolean[]; open: boolean[] } {
  const { cols, rows, mines: count } = FIELDS[field];
  const start = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  const safe = new Set([start, ...around(field, start)]);
  const free = Array.from({ length: cols * rows }, (_, i) => i).filter((i) => !safe.has(i));
  const mines = Array.from({ length: cols * rows }, () => false);
  for (let n = 0; n < count; n++) mines[free.splice(Math.floor(rng() * free.length), 1)[0]] = true;
  const open = mines.map(() => false);
  spread(field, mines, open, start);
  return { mines, open };
}

export function startGame(state: MinasState, rng: () => number, now: number): MinasResult {
  const { mines, open } = layField(state.field, rng);
  return ok({
    ...state,
    phase: "playing",
    players: state.players.map((p) => ({ ...newPlayer(p), open: [...open] })),
    mines,
    startAt: now + TIMING.COUNTDOWN_MS,
    winnerId: null,
    standings: null,
    gameNumber: state.gameNumber + 1,
    events: [{ t: "start" }],
    eventSeq: state.eventSeq + 1,
  });
}

export function returnToLobby(state: MinasState): MinasState {
  const players = state.players.filter((p) => p.connected).map(newPlayer);
  return { ...createLobby(), field: state.field, players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, gameNumber: state.gameNumber };
}

const safeTotal = (state: MinasState) => state.mines.filter((m) => !m).length;
const safeOpen = (state: MinasState, p: MinasPlayer) => p.open.filter((o, i) => o && !state.mines[i]).length;
export const percentOf = (state: MinasState, p: MinasPlayer) => (state.mines.length === 0 ? 0 : Math.floor((safeOpen(state, p) / safeTotal(state)) * 100));

function finish(state: MinasState, winnerId: string | null, now: number): MinasState {
  const standings = state.players
    .map((p) => ({ playerId: p.id, name: p.name, percent: percentOf(state, p), booms: p.booms, flags: p.flags.filter((f) => state.mines[f]).length }))
    .sort((a, b) => Number(b.playerId === winnerId) - Number(a.playerId === winnerId) || b.percent - a.percent || a.booms - b.booms);
  const winner = winnerId ?? standings[0].playerId;
  return { ...state, phase: "game_over", winnerId: winner, standings, tookMs: Math.max(0, now - state.startAt), events: [...state.events, { t: "end", p: winner }] };
}

export const timeUp = (state: MinasState, now: number): MinasResult => (state.phase === "playing" ? ok(finish({ ...state, events: [], eventSeq: state.eventSeq + 1 }, null, now)) : fail("not_playing"));

/** Everything a touch has to pass before it counts. */
function toucher(state: MinasState, id: string, at: number, now: number): MinasPlayer | string {
  const me = state.players.find((p) => p.id === id);
  if (state.phase !== "playing") return "not_playing";
  if (!me) return "not_in_room";
  if (now < state.startAt) return "not_yet";
  if (now < me.stuckUntil) return "stuck";
  return Number.isInteger(at) && at >= 0 && at < state.mines.length ? me : "bad_square";
}

function openMany(state: MinasState, me: MinasPlayer, squares: number[], now: number): MinasResult {
  const targets = squares.filter((i) => !me.open[i] && !me.flags.includes(i));
  if (targets.length === 0) return ok(state);
  const before = percentOf(state, me);
  const open = [...me.open];
  let booms = me.booms;
  for (const i of targets) {
    if (state.mines[i]) booms++;
    spread(state.field, state.mines, open, i);
  }
  const hit = booms > me.booms;
  const next: MinasPlayer = { ...me, open, booms, flags: me.flags.filter((f) => !open[f]), stuckUntil: hit ? now + TIMING.STUCK_MS : me.stuckUntil };
  const percent = percentOf(state, next);
  const events: MinasEvent[] = [...(hit ? [{ t: "boom" as const, p: me.id }] : []), ...(before < 50 && percent >= 50 ? [{ t: "half" as const, p: me.id }] : [])];
  const after: MinasState = { ...state, players: state.players.map((p) => (p.id === me.id ? next : p)), events, eventSeq: state.eventSeq + 1 };
  return ok(safeOpen(after, next) === safeTotal(after) ? finish(after, me.id, now) : after);
}

export function openSquare(state: MinasState, id: string, at: number, now: number): MinasResult {
  const me = toucher(state, id, at, now);
  return typeof me === "string" ? fail(me) : openMany(state, me, [at], now);
}

export function openAround(state: MinasState, id: string, at: number, now: number): MinasResult {
  const me = toucher(state, id, at, now);
  if (typeof me === "string") return fail(me);
  const near = around(state.field, at);
  // A mine already stepped on counts as marked.
  const marked = near.filter((i) => me.flags.includes(i) || (me.open[i] && state.mines[i])).length;
  if (!me.open[at] || state.mines[at] || marked !== countAround(state.field, state.mines, at)) return ok(state);
  return openMany(state, me, near, now);
}

export function toggleFlag(state: MinasState, id: string, at: number, now: number): MinasResult {
  const me = toucher(state, id, at, now);
  if (typeof me === "string") return fail(me);
  if (me.open[at]) return ok(state);
  const flags = me.flags.includes(at) ? me.flags.filter((f) => f !== at) : [...me.flags, at];
  return ok({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, flags } : p)) });
}

/** The bot opens a square next to what it already opened; `slip` = steps on a mine there instead. */
export function botSquare(state: MinasState, id: string, slip: boolean, rng: () => number): number | null {
  const me = state.players.find((p) => p.id === id)!;
  const closed = me.open.flatMap((o, i) => (o ? [] : [i]));
  const edge = closed.filter((i) => around(state.field, i).some((n) => me.open[n]));
  for (const wanted of slip ? [true, false] : [false]) {
    for (const from of [edge, closed]) {
      const options = from.filter((i) => state.mines[i] === wanted);
      if (options.length > 0) return options[Math.floor(rng() * options.length)];
    }
  }
  return null;
}

// ── What the clients see ───────────────────────────────────────────────────

/**
 * My copy of the field, one letter per square (this travels on every click of everybody, so it stays small): "0" to "8" =
 * open, "?" = closed, "f" = flag, "x" = a mine I stepped on. Only at the end: "m" = a mine, "w" = a flag with no mine.
 */
export type Squares = string;

export interface MinasView extends Seated {
  phase: MinasState["phase"];
  players: (Seat & { percent: number; booms: number; stuckUntil: number })[];
  field: FieldId;
  /** Empty for whoever is only watching, until the end. */
  squares: Squares;
  /** Mines minus my flags and the ones I stepped on. */
  minesLeft: number;
  startAt: number;
  events: MinasEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  tookMs: number;
  gameNumber: number;
}

export function toView(state: MinasState, viewerId: string | null): MinasView {
  const over = state.phase === "game_over";
  const me = state.players.find((p) => p.id === viewerId) ?? (over ? state.players.find((p) => p.id === state.winnerId) : undefined);
  const flags = new Set(me?.flags);
  const square = (i: number): string => {
    if (me!.open[i]) return state.mines[i] ? "x" : String(countAround(state.field, state.mines, i));
    if (flags.has(i)) return over && !state.mines[i] ? "w" : "f";
    return over && state.mines[i] ? "m" : "?";
  };
  return {
    phase: state.phase,
    players: state.players.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl, bot: p.bot, connected: p.connected, percent: percentOf(state, p), booms: p.booms, stuckUntil: p.stuckUntil })),
    hostId: state.hostId,
    field: state.field,
    squares: me && state.phase !== "lobby" ? state.mines.map((_, i) => square(i)).join("") : "",
    minesLeft: me ? FIELDS[state.field].mines - me.flags.length - me.booms : FIELDS[state.field].mines,
    startAt: state.startAt,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    tookMs: state.tookMs,
    gameNumber: state.gameNumber,
  };
}
