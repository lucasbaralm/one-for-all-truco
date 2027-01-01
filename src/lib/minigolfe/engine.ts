// Rules of Minigolfe (2 to 8 people, bots count) as pure functions over a MinigolfeState.
//
//  • Everybody putts at the same time on the same hole; the balls do not touch each other. Fewer strokes wins.
//  • Water: the ball goes back to where it was and it costs one stroke more.
//  • A hole ends when everybody finished it, ran out of strokes (LIMIT) or out of time; not finishing counts LIMIT + 1.
//  • The whole course decides; tied, whoever won more holes alone; still tied, it is a draw.
//
// A putt is decided the moment it arrives (physics.ts) but only counts when the ball stops (`land`): until then everybody,
// the server included, has just a ball rolling. Everything is public: nothing to hide from the clients.

import type { Seat, SeatMessage, SeatResult, SeatServerMessage, Seated } from "@/lib/roomkit/seats";
import { fail, pickHost } from "@/lib/roomkit/seats";
import { drawCourse, holeOf } from "./holes";
import { Point, PuttEnd, playPutt, tidyPutt } from "./physics";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const MINIGOLFE_VERSION = 2;
export const HOLE_CHOICES = [3, 6, 9] as const;
export const DEFAULT_HOLES = 6;
/** Strokes in one hole; whoever does not finish gets one more. */
export const LIMIT = 7;
export const UNFINISHED = LIMIT + 1;

export const TIMING = {
  /** For each hole, everybody at the same time. */
  HOLE_MS: 90_000,
  /** After the ball stops, before its player may putt again; a dive takes longer. */
  REST_MS: 150,
  WATER_MS: 1100,
  CUP_MS: 700,
  /** A putt counts from the moment the player saw, at most this long before it reached the server. */
  LAG_MS: 600,
  /** The scorecard between holes, and the last one. */
  CARD_MS: 9000,
  LAST_CARD_MS: 5000,
  BOT_MIN_MS: 1600,
  BOT_MAX_MS: 4200,
  /** When only robots are left on the hole. */
  BOT_HURRY_MS: 700,
  /** Only people who dropped are left: the hole does not wait for the clock. */
  AWAY_MS: 6000,
} as const;

/** A putt on its way (or the last one), for the screens to replay from `from`. */
export interface Roll {
  /** Counts up during the whole match. */
  no: number;
  from: Point;
  vx: number;
  vy: number;
  /** The hole's clock (ms since the hole started) when it was made. */
  at: number;
  ms: number;
  end: Point;
  how: PuttEnd;
}

export interface MinigolfePlayer extends Seat {
  /** Where the ball rests (while it rolls, where it left from). */
  ball: Point;
  strokes: number;
  roll: Roll | null;
  rolling: boolean;
  /** Finished this hole, one way or the other. */
  done: boolean;
  holed: boolean;
  /** Strokes of each finished hole. */
  card: number[];
  won: number;
  aces: number;
  dives: number;
  /** Has seen the scorecard. */
  ready: boolean;
}

export type MinigolfeEvent =
  | { t: "start" }
  | { t: "hole"; no: number }
  | { t: "holed"; p: string; strokes: number }
  | { t: "ace"; p: string }
  | { t: "dive"; p: string }
  | { t: "limit"; p: string }
  | { t: "time"; p: string }
  | { t: "won"; p: string | null; strokes: number }
  | { t: "end"; p: string | null };

export interface Standing {
  playerId: string;
  name: string;
  strokes: number;
  won: number;
  aces: number;
  dives: number;
}

export interface MinigolfeState extends Seated<MinigolfePlayer> {
  version: number;
  phase: "lobby" | "playing" | "card" | "game_over";
  /** How many holes the host chose. */
  holes: number;
  course: string[];
  /** Position in the course. */
  hole: number;
  /** When the hole's clock started. */
  startedAt: number;
  /** End of the hole's time, or of the scorecard. */
  deadline: number;
  events: MinigolfeEvent[];
  eventSeq: number;
  /** null in a finished match = a draw. */
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export type MinigolfeResult = SeatResult<MinigolfeState>;
const ok = (state: MinigolfeState): MinigolfeResult => ({ ok: true, state });

export type MinigolfeClientMessage = SeatMessage | { type: "set_holes"; holes: number } | { type: "putt"; vx: number; vy: number; at: number } | { type: "ready" };
/** Everything is public. `now` and `rate` = the server clock when it was sent and how fast it runs (1, except in the tests). */
export type MinigolfeView = MinigolfeState & { now: number; rate: number };
export type MinigolfeServerMessage = SeatServerMessage<MinigolfeView>;
export const toView = (state: MinigolfeState, viewerId: string | null, now = 0, rate = 1): MinigolfeView => ({ ...state, now, rate });

const fresh = { ball: { x: 0, y: 0 }, strokes: 0, roll: null, rolling: false, done: false, holed: false, ready: false } as const;
export const newPlayer = (seat: Seat): MinigolfePlayer => ({
  id: seat.id, name: seat.name, avatarUrl: seat.avatarUrl, bot: seat.bot, connected: seat.connected, ...fresh, card: [], won: 0, aces: 0, dives: 0,
});

export const createLobby = (): MinigolfeState => ({
  version: MINIGOLFE_VERSION, phase: "lobby", players: [], hostId: null, holes: DEFAULT_HOLES, course: [], hole: 0, startedAt: 0, deadline: 0,
  events: [], eventSeq: 0, winnerId: null, standings: null, gameNumber: 0,
});

export const setHoles = (state: MinigolfeState, holes: number): MinigolfeResult =>
  state.phase !== "lobby" ? fail("not_in_lobby") : (HOLE_CHOICES as readonly number[]).includes(holes) ? ok({ ...state, holes }) : fail("bad_holes");

export const currentHole = (state: Pick<MinigolfeState, "course" | "hole">) => holeOf(state.course[state.hole]);
/** Strokes of the holes already closed. */
export const totalOf = (p: Pick<MinigolfePlayer, "card">) => p.card.reduce((a, b) => a + b, 0);
export const parOf = (course: readonly string[], holes = course.length) => course.slice(0, holes).reduce((sum, id) => sum + holeOf(id).par, 0);

const withEvents = (state: MinigolfeState, events: MinigolfeEvent[]): MinigolfeState => (events.length > 0 ? { ...state, events, eventSeq: state.eventSeq + 1 } : state);

function openHole(state: MinigolfeState, hole: number, now: number): MinigolfeState {
  const { tee } = holeOf(state.course[hole]);
  const players = state.players.map((p) => ({ ...p, ...fresh, roll: p.roll, ball: { ...tee } }));
  return { ...state, phase: "playing", hole, players, startedAt: now, deadline: now + TIMING.HOLE_MS };
}

export function startGame(state: MinigolfeState, rng: () => number, now: number): MinigolfeResult {
  const course = drawCourse(state.holes, rng);
  const next = openHole({ ...state, course, players: state.players.map(newPlayer), winnerId: null, standings: null, gameNumber: state.gameNumber + 1 }, 0, now);
  return ok(withEvents(next, [{ t: "start" }, { t: "hole", no: 0 }]));
}

export function returnToLobby(state: MinigolfeState): MinigolfeState {
  const players = state.players.filter((p) => p.connected).map(newPlayer);
  return { ...createLobby(), holes: state.holes, players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, gameNumber: state.gameNumber };
}

/** The hole's clock when the ball of this roll is out of the way and its player may go on. */
export function restAt(roll: Roll): number {
  return roll.at + roll.ms + (roll.how === "water" ? TIMING.WATER_MS : roll.how === "cup" ? TIMING.CUP_MS : TIMING.REST_MS);
}

export function putt(state: MinigolfeState, id: string, vx: unknown, vy: unknown, at: unknown, now: number): MinigolfeResult {
  if (state.phase !== "playing") return fail("not_playing");
  const me = state.players.find((p) => p.id === id);
  if (!me) return fail("not_in_room");
  if (me.done) return fail("already_done");
  if (me.rolling) return fail("wait");
  if (now >= state.deadline) return fail("time_over");
  const v = tidyPutt(vx, vy);
  if (!v) return fail("bad_putt");
  // The pinwheel the player saw is the one that counts: their clock is accepted while it is only a little late.
  const clock = Math.floor(now - state.startedAt);
  const seen = typeof at === "number" && Number.isFinite(at) ? Math.floor(at) : clock;
  const earliest = Math.max(0, clock - TIMING.LAG_MS, me.strokes > 0 && me.roll ? me.roll.at + me.roll.ms : 0);
  const when = Math.min(clock, Math.max(earliest, seen));
  const r = playPutt(currentHole(state), me.ball, v.x, v.y, when);
  const roll: Roll = { no: (me.roll?.no ?? 0) + 1, from: me.ball, vx: v.x, vy: v.y, at: when, ms: r.ms, end: r.end, how: r.how };
  return ok({ ...state, players: state.players.map((p) => (p.id === id ? { ...p, strokes: p.strokes + 1, roll, rolling: true } : p)) });
}

/** When the next ball that is rolling stops (server clock); null = none is. */
export function nextLanding(state: MinigolfeState): number | null {
  const times = state.players.filter((p) => p.rolling).map((p) => state.startedAt + restAt(p.roll!));
  return times.length > 0 ? Math.min(...times) : null;
}

/** Counts every ball that has stopped by `now`. */
export function land(state: MinigolfeState, now: number): MinigolfeState {
  if (state.phase !== "playing") return state;
  const events: MinigolfeEvent[] = [];
  const players = state.players.map((p): MinigolfePlayer => {
    if (!p.rolling || state.startedAt + restAt(p.roll!) > now) return p;
    const { how, end } = p.roll!;
    if (how === "cup") {
      const ace = p.strokes === 1;
      events.push(ace ? { t: "ace", p: p.id } : { t: "holed", p: p.id, strokes: p.strokes });
      return { ...p, ball: end, rolling: false, done: true, holed: true, aces: p.aces + (ace ? 1 : 0) };
    }
    const wet = how === "water";
    if (wet) events.push({ t: "dive", p: p.id });
    const next = { ...p, rolling: false, ball: wet ? p.ball : end, strokes: p.strokes + (wet ? 1 : 0), dives: p.dives + (wet ? 1 : 0) };
    if (next.strokes < LIMIT && now < state.deadline) return next;
    events.push({ t: next.strokes >= LIMIT ? "limit" : "time", p: p.id });
    return { ...next, strokes: UNFINISHED, done: true };
  });
  if (players.every((p, i) => p === state.players[i])) return state;
  return closeIfDone(withEvents({ ...state, players }, events), now);
}

/** The time is over (or whoever is missing went away): the balls still rolling are waited for, the others are out. */
export function callTime(state: MinigolfeState, now: number, who: (p: MinigolfePlayer) => boolean = () => true): MinigolfeState {
  if (state.phase !== "playing") return state;
  const out = state.players.filter((p) => !p.done && !p.rolling && who(p));
  if (out.length === 0) return state;
  const players = state.players.map((p) => (out.includes(p) ? { ...p, strokes: UNFINISHED, done: true } : p));
  return closeIfDone(withEvents({ ...state, players }, out.map((p) => ({ t: "time", p: p.id }))), now);
}

/** Everybody finished: the hole goes to the scorecard. */
function closeIfDone(state: MinigolfeState, now: number): MinigolfeState {
  if (!state.players.every((p) => p.done)) return state;
  const best = Math.min(...state.players.map((p) => p.strokes));
  const first = state.players.filter((p) => p.strokes === best);
  const winner = first.length === 1 && best < UNFINISHED ? first[0].id : null;
  const last = state.hole === state.course.length - 1;
  return {
    ...state,
    phase: "card",
    players: state.players.map((p) => ({ ...p, card: [...p.card, p.strokes], won: p.won + (p.id === winner ? 1 : 0), ready: false })),
    deadline: now + (last ? TIMING.LAST_CARD_MS : TIMING.CARD_MS),
    events: [...state.events, { t: "won", p: winner, strokes: best }],
  };
}

/** Fewer strokes first; tied, more holes won alone. */
export const byResult = (a: Pick<Standing, "strokes" | "won">, b: Pick<Standing, "strokes" | "won">) => a.strokes - b.strokes || b.won - a.won;

/** From the scorecard to the next hole, or to the end of the match. */
export function goOn(state: MinigolfeState, now: number): MinigolfeState {
  if (state.phase !== "card") return state;
  if (state.hole < state.course.length - 1) return withEvents(openHole(state, state.hole + 1, now), [{ t: "hole", no: state.hole + 1 }]);
  const standings = state.players.map((p) => ({ playerId: p.id, name: p.name, strokes: totalOf(p), won: p.won, aces: p.aces, dives: p.dives })).sort(byResult);
  const winnerId = byResult(standings[0], standings[1]) < 0 ? standings[0].playerId : null;
  return withEvents({ ...state, phase: "game_over", winnerId, standings, deadline: 0 }, [{ t: "end", p: winnerId }]);
}

/** "I have seen the scorecard": when everybody who is here has, the next hole starts. */
export function ready(state: MinigolfeState, id: string, now: number): MinigolfeResult {
  const me = state.players.find((p) => p.id === id);
  if (state.phase !== "card" || !me) return fail("not_playing");
  if (me.ready) return ok(state);
  const next = { ...state, players: state.players.map((p) => (p.id === id ? { ...p, ready: true } : p)) };
  return ok(next.players.every((p) => p.bot || !p.connected || p.ready) ? goOn(next, now) : next);
}
