// Rules of Sinuca (bola 8) as pure functions over a SinucaState. One against one, or two pairs (seats 1 and 3 against 2
// and 4), 15 balls and no called pockets.
//
//  • The break is played from behind the line and is fine if a ball falls or enough of them reach a rail. The 8 falling
//    there just goes back to its spot.
//  • The table is open until somebody pockets a ball without a foul after the break: the first one decides who plays the
//    solids and who plays the stripes.
//  • Pocketing one of yours keeps the turn. A foul gives the other side the cue ball in hand, anywhere on the table.
//  • The 8 is the last: whoever pockets it earlier, or with a foul, loses; whoever pockets it with their group gone, wins.
//
// Everything is public: nothing to hide from the clients.

import type { Seat, SeatMessage, SeatResult, SeatServerMessage, Seated } from "@/lib/roomkit/seats";
import { fail, pickHost } from "@/lib/roomkit/seats";
import { FOOT_SPOT, HEAD_SPOT, HEAD_X, Point, Shot, ShotResult, Table, freeSpot, isFree, playShot, rack, tidyPoint, tidyShot } from "./physics";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const SINUCA_VERSION = 2;
/** Balls that must reach a rail for a break without a pocketed ball to be good. */
export const BREAK_RAILS = 3;
/** Turns in a row without a single ball falling before the match is decided by the balls left. */
export const DRY_LIMIT = 40;

export const TIMING = {
  /** To aim and shoot; if it runs out it is a foul. */
  AIM_MS: 45_000,
  /** The cue swings before it hits the ball (the screens show it). */
  STROKE_MS: 420,
  /** After everything stops, before the next shot. */
  REST_MS: 600,
  BOT_MIN_MS: 900,
  BOT_MAX_MS: 1900,
  /** Whoever dropped loses the turn after this long. */
  DISCONNECTED_MS: 8000,
} as const;

export type Side = 0 | 1;
export type Group = "solids" | "stripes";
export const groupOf = (ball: number): Group | null => (ball >= 1 && ball <= 7 ? "solids" : ball >= 9 && ball <= 15 ? "stripes" : null);
export const otherGroup = (g: Group): Group => (g === "solids" ? "stripes" : "solids");
export const otherSide = (s: Side): Side => (s === 0 ? 1 : 0);
/** The balls of a group still on the table. */
export const ballsOf = (table: Table, group: Group) => table.flatMap((p, i) => (p && groupOf(i) === group ? [i] : []));

export interface SinucaPlayer extends Seat {
  side: Side;
  /** Balls pocketed that were not the rival's. */
  balls: number;
  shots: number;
  fouls: number;
  /** Most balls in one turn. */
  best: number;
}

export type Foul = "scratch" | "nothing" | "wrong" | "rail" | "break" | "time" | "away";
export type OverWhy = "eight" | "eight_early" | "eight_foul" | "dry";
export type SinucaEvent =
  | { t: "start"; p: string }
  | { t: "pocket"; p: string; balls: number[] }
  | { t: "spot"; p: string }
  | { t: "groups"; p: string; group: Group }
  | { t: "foul"; p: string; why: Foul }
  /** A fair shot that pocketed nothing of theirs. */
  | { t: "pass"; p: string }
  | { t: "end"; side: Side | null; why: OverWhy };

export interface Standing {
  playerId: string;
  name: string;
  side: Side;
  balls: number;
  shots: number;
  fouls: number;
  best: number;
}

/** The last shot, for the screens to play it again from `from` (with the cue ball where it was placed). */
export interface Replay {
  no: number;
  p: string;
  from: Table;
  shot: Shot;
  ms: number;
}

/** Cue ball in hand: behind the line (the break) or anywhere. */
export type Hand = "line" | "anywhere" | null;

export interface SinucaState extends Seated<SinucaPlayer> {
  version: number;
  phase: "lobby" | "playing" | "game_over";
  table: Table;
  /** Seat of whoever plays: the sides take turns because the seats do. */
  turn: number;
  /** Goes up with every shot and every lost turn: a late or repeated shot carries an old one. */
  shotNo: number;
  /** Balls pocketed in this turn. */
  run: number;
  broken: boolean;
  /** Group of side 0; null = the table is open. */
  group: Group | null;
  hand: Hand;
  replay: Replay | null;
  /** The balls are still rolling until here, by the server clock. */
  busyUntil: number;
  deadline: number;
  /** Turns in a row without a pocketed ball. */
  dry: number;
  events: SinucaEvent[];
  eventSeq: number;
  winnerSide: Side | null;
  /** The first player of the side that won; null in a finished match = a draw. */
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export type SinucaResult = SeatResult<SinucaState>;
const ok = (state: SinucaState): SinucaResult => ({ ok: true, state });

export type SinucaClientMessage = SeatMessage | { type: "swap_pairs" } | { type: "shot"; no: number; vx: number; vy: number; cue?: Point };
export type SinucaServerMessage = SeatServerMessage<SinucaView>;
/** Everything is public: the view is the state itself. */
export type SinucaView = SinucaState;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const toView = (state: SinucaState, viewerId: string | null): SinucaView => state;

export const newPlayer = (seat: Seat): SinucaPlayer => ({ id: seat.id, name: seat.name, avatarUrl: seat.avatarUrl, bot: seat.bot, connected: seat.connected, side: 0, balls: 0, shots: 0, fouls: 0, best: 0 });

const EMPTY: Table = Array.from({ length: 16 }, () => null);
export const createLobby = (): SinucaState => ({
  version: SINUCA_VERSION, phase: "lobby", players: [], hostId: null, table: EMPTY, turn: 0, shotNo: 0, run: 0, broken: false, group: null, hand: null, replay: null,
  busyUntil: 0, deadline: 0, dry: 0, events: [], eventSeq: 0, winnerSide: null, winnerId: null, standings: null, gameNumber: 0,
});

export const sideOfSeat = (seat: number): Side => (seat % 2 === 0 ? 0 : 1);
export const groupOfSide = (state: Pick<SinucaState, "group">, side: Side): Group | null => (state.group === null ? null : side === 0 ? state.group : otherGroup(state.group));
/** Balls a side still has to pocket before the 8; null while the table is open. */
export function leftOf(state: Pick<SinucaState, "group" | "table">, side: Side): number | null {
  const g = groupOfSide(state, side);
  return g && ballsOf(state.table, g).length;
}
/** The balls whoever plays may touch first. */
export function targetsOf(state: Pick<SinucaState, "group" | "table" | "broken">, side: Side): number[] {
  const all = state.table.flatMap((p, i) => (p && i > 0 ? [i] : []));
  if (!state.broken) return all;
  const g = groupOfSide(state, side);
  if (!g) return all.filter((b) => b !== 8);
  const mine = ballsOf(state.table, g);
  return mine.length > 0 ? mine : [8];
}
export const nameOfSide = (players: readonly SinucaPlayer[], side: Side) => players.filter((p) => p.side === side).map((p) => p.name).join(" e ");

/** Another way of pairing the same four people: three taps go through all of them. */
export function swapPairs(state: SinucaState): SinucaResult {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length !== 4) return fail("need_four");
  const [a, b, c, d] = state.players;
  return ok({ ...state, players: [a, c, d, b] });
}

export function startGame(state: SinucaState, rng: () => number, now: number): SinucaResult {
  if (state.players.length === 3) return fail("odd_players");
  const players = state.players.map((p, i) => ({ ...newPlayer(p), side: sideOfSeat(i) }));
  const turn = Math.floor(rng() * players.length) % players.length;
  return ok({
    ...state, phase: "playing", players, table: rack(rng), turn, shotNo: 1, run: 0, broken: false, group: null, hand: "line", replay: null, busyUntil: now, deadline: now + TIMING.AIM_MS,
    dry: 0, winnerSide: null, winnerId: null, standings: null, gameNumber: state.gameNumber + 1, events: [{ t: "start", p: players[turn].id }], eventSeq: state.eventSeq + 1,
  });
}

export function returnToLobby(state: SinucaState): SinucaState {
  const players = state.players.filter((p) => p.connected).map(newPlayer);
  return { ...createLobby(), players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, gameNumber: state.gameNumber };
}

export interface Verdict {
  foul: Foul | null;
  /** The same player goes on. */
  keep: boolean;
  /** The group the shooter's side gets with this shot. */
  group: Group | null;
  /** The 8 fell on the break and goes back to its spot. */
  spotEight: boolean;
  over: { won: boolean; why: OverWhy } | null;
}

/** What a shot is worth. `mine` = the shooter's group (null = open table), `left` = their balls BEFORE the shot. */
export function judge(r: Pick<ShotResult, "first" | "pocketed" | "rail" | "railed">, { broken, mine, left }: { broken: boolean; mine: Group | null; left: number }): Verdict {
  const balls = r.pocketed.filter((b) => b !== 0);
  const colored = balls.filter((b) => b !== 8);
  const wrong = (first: number) => broken && (mine === null ? first === 8 : left > 0 ? groupOf(first) !== mine : first !== 8);
  const foul: Foul | null = r.pocketed.includes(0)
    ? "scratch"
    : r.first === null
      ? "nothing"
      : wrong(r.first)
        ? "wrong"
        : !broken
          ? balls.length === 0 && r.railed < BREAK_RAILS ? "break" : null
          : balls.length === 0 && !r.rail ? "rail" : null;
  const eight = balls.includes(8);
  if (!broken) return { foul, keep: !foul && balls.length > 0, group: null, spotEight: eight, over: null };
  if (eight) {
    const over = foul ? { won: false, why: "eight_foul" as const } : mine === null || left > 0 ? { won: false, why: "eight_early" as const } : { won: true, why: "eight" as const };
    return { foul, keep: false, group: null, spotEight: false, over };
  }
  const group = !foul && mine === null && colored.length > 0 ? groupOf(colored[0]) : null;
  return { foul, keep: !foul && colored.some((b) => mine === null || groupOf(b) === mine), group, spotEight: false, over: null };
}

function finish(state: SinucaState, winner: Side | null, why: OverWhy): SinucaState {
  const standings = state.players
    .map((p): Standing => ({ playerId: p.id, name: p.name, side: p.side, balls: p.balls, shots: p.shots, fouls: p.fouls, best: p.best }))
    .sort((a, b) => Number(b.side === winner) - Number(a.side === winner) || b.balls - a.balls);
  return {
    ...state, phase: "game_over", winnerSide: winner, winnerId: winner === null ? null : (state.players.find((p) => p.side === winner)?.id ?? null), standings, deadline: 0, hand: null,
    events: [...state.events, { t: "end", side: winner, why }],
  };
}

/** The next seat plays. Too many turns without a ball falling: the balls left decide. */
function passTurn(state: SinucaState, foul: boolean, fell: boolean): SinucaState {
  const dry = fell || state.run > 0 ? 0 : state.dry + 1;
  const next: SinucaState = { ...state, turn: (state.turn + 1) % state.players.length, run: 0, dry, hand: foul ? "anywhere" : null };
  if (dry < DRY_LIMIT) return next;
  const [a, b] = [leftOf(next, 0) ?? 7, leftOf(next, 1) ?? 7];
  return finish(next, a === b ? null : a < b ? 0 : 1, "dry");
}

/** Is this a good place for the cue ball in hand? */
export const canPlace = (state: Pick<SinucaState, "table" | "hand">, p: Point) => state.hand !== null && (state.hand === "anywhere" || p.x <= HEAD_X) && isFree(state.table, p);

export function shoot(state: SinucaState, id: string, message: { no?: unknown; vx?: unknown; vy?: unknown; cue?: unknown }, now: number): SinucaResult {
  if (state.phase !== "playing") return fail("not_playing");
  const me = state.players[state.turn];
  if (me.id !== id) return fail("not_your_turn");
  if (now < state.busyUntil || message.no !== state.shotNo) return fail("wait");
  const shot = tidyShot(message.vx, message.vy);
  if (!shot) return fail("bad_shot");
  let from = state.table;
  if (message.cue !== undefined) {
    const cue = tidyPoint(message.cue);
    if (!cue || !canPlace(state, cue)) return fail("bad_place");
    from = from.map((p, i) => (i === 0 ? cue : p));
  }

  const r = playShot(from, shot);
  const mine = groupOfSide(state, me.side);
  const v = judge(r, { broken: state.broken, mine, left: mine ? ballsOf(state.table, mine).length : 7 });
  const down = r.pocketed.filter((b) => b !== 0 && !(b === 8 && v.spotEight));
  // The rival's balls stay down, but they are nobody's merit.
  const credit = v.over && !v.over.won ? 0 : down.filter((b) => mine === null || groupOf(b) !== otherGroup(mine)).length;
  const run = state.run + credit;
  let table = r.table;
  if (v.spotEight) table = table.map((p, i) => (i === 8 ? freeSpot(table, FOOT_SPOT, 8) : p));
  if (!table[0]) table = table.map((p, i) => (i === 0 ? freeSpot(table, HEAD_SPOT, 0) : p));

  const players = state.players.map((p) => (p.id === id ? { ...p, shots: p.shots + 1, balls: p.balls + credit, fouls: p.fouls + (v.foul ? 1 : 0), best: Math.max(p.best, run) } : p));
  const stopped = now + TIMING.STROKE_MS + r.ms + TIMING.REST_MS;
  const events: SinucaEvent[] = [
    ...(down.length > 0 ? [{ t: "pocket", p: id, balls: down } as const] : []),
    ...(v.spotEight ? [{ t: "spot", p: id } as const] : []),
    ...(v.group ? [{ t: "groups", p: id, group: v.group } as const] : []),
    ...(v.foul ? [{ t: "foul", p: id, why: v.foul } as const] : !v.keep && !v.over ? [{ t: "pass", p: id } as const] : []),
  ];
  const next: SinucaState = {
    ...state, players, table, run, broken: true, group: v.group ? (me.side === 0 ? v.group : otherGroup(v.group)) : state.group, hand: null, shotNo: state.shotNo + 1,
    replay: { no: state.shotNo, p: id, from, shot, ms: r.ms }, busyUntil: stopped, deadline: stopped + TIMING.AIM_MS, events, eventSeq: state.eventSeq + 1,
  };
  if (v.over) return ok(finish(next, v.over.won ? me.side : otherSide(me.side), v.over.why));
  return ok(v.keep ? next : passTurn(next, v.foul !== null, down.length > 0));
}

/** Time ran out, or whoever should play is gone: a foul. */
export function loseTurn(state: SinucaState, now: number): SinucaResult {
  if (state.phase !== "playing") return fail("not_playing");
  const me = state.players[state.turn];
  const players = state.players.map((p) => (p.id === me.id ? { ...p, fouls: p.fouls + 1 } : p));
  const next: SinucaState = { ...state, players, shotNo: state.shotNo + 1, busyUntil: now, deadline: now + TIMING.AIM_MS, events: [{ t: "foul", p: me.id, why: me.connected || me.bot ? "time" : "away" }], eventSeq: state.eventSeq + 1 };
  const after = passTurn(next, true, false);
  // Nobody broke yet: the next one breaks, from behind the line.
  return ok(after.phase === "playing" && !state.broken ? { ...after, hand: "line" } : after);
}
