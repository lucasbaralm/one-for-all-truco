// Rules of Futebol de Botão (2 people, or 1 against the bot) as pure functions over a BotaoState.
//
//  • On your turn, flick one of your buttons. If it touches the ball before any rival button, you go on, up to 3 touches
//    in a row; hitting a rival first is a foul and missing everything also passes the turn.
//  • First to the chosen number of goals wins. After TURN_LIMIT turns whoever is ahead wins; tied, it goes to the golden
//    goal for a few turns more, and then it is a draw.
//
// Everything is public: nothing to hide from the clients.

import type { Seat, SeatMessage, SeatResult, SeatServerMessage, Seated } from "@/lib/roomkit/seats";
import { fail, pickHost } from "@/lib/roomkit/seats";
import { Flick, SideId, Table, kickOff, playFlick, rivalOf, sideOfButton, tidyFlick } from "./physics";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 2;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const BOTAO_VERSION = 1;
export const GOAL_CHOICES = [1, 2, 3, 5] as const;
export const DEFAULT_GOALS = 3;
export const MAX_TOUCHES = 3;
/** Turns (of both sides) before the match is decided by the score, and the extra ones of the golden goal. */
export const TURN_LIMIT = 60;
export const GOLDEN_TURNS = 20;

export const TIMING = {
  /** To aim and flick; if it runs out, the turn passes. */
  AIM_MS: 30_000,
  /** After everything stops, before the next flick; a goal gets a longer party. */
  REST_MS: 450,
  GOAL_MS: 2600,
  BOT_MIN_MS: 900,
  BOT_MAX_MS: 1800,
  DISCONNECTED_MS: 6000,
} as const;

export interface BotaoPlayer extends Seat {
  side: SideId;
  goals: number;
  shots: number;
  fouls: number;
}

export type BotaoEvent =
  | { t: "start"; p: string }
  | { t: "goal"; p: string; own: boolean }
  | { t: "foul"; p: string }
  | { t: "miss"; p: string }
  | { t: "pass"; p: string }
  | { t: "golden" }
  | { t: "end"; p: string | null };

export interface Standing {
  playerId: string;
  name: string;
  goals: number;
  shots: number;
  fouls: number;
}

/** The last flick, for the screens to replay from `from`. */
export interface Replay {
  no: number;
  from: Table;
  flick: Flick;
  ms: number;
}

export interface BotaoState extends Seated<BotaoPlayer> {
  version: number;
  phase: "lobby" | "playing" | "game_over";
  target: number;
  table: Table;
  turn: SideId;
  /** Touches already made in this turn. */
  touches: number;
  turnNo: number;
  replay: Replay | null;
  /** The table is still moving (or celebrating) until here, by the server clock. */
  busyUntil: number;
  deadline: number;
  events: BotaoEvent[];
  eventSeq: number;
  /** null in a finished match = a draw. */
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export type BotaoResult = SeatResult<BotaoState>;
const ok = (state: BotaoState): BotaoResult => ({ ok: true, state });

export type BotaoClientMessage = SeatMessage | { type: "set_target"; goals: number } | { type: "flick"; button: number; vx: number; vy: number };
export type BotaoServerMessage = SeatServerMessage<BotaoView>;
/** Everything is public: the view is the state itself. */
export type BotaoView = BotaoState;

export const newPlayer = (seat: Seat): BotaoPlayer => ({ id: seat.id, name: seat.name, avatarUrl: seat.avatarUrl, bot: seat.bot, connected: seat.connected, side: "home", goals: 0, shots: 0, fouls: 0 });

export const createLobby = (): BotaoState => ({
  version: BOTAO_VERSION, phase: "lobby", players: [], hostId: null, target: DEFAULT_GOALS, table: kickOff("home"), turn: "home", touches: 0, turnNo: 0,
  replay: null, busyUntil: 0, deadline: 0, events: [], eventSeq: 0, winnerId: null, standings: null, gameNumber: 0,
});

export const setTarget = (state: BotaoState, goals: number): BotaoResult =>
  state.phase !== "lobby" ? fail("not_in_lobby") : (GOAL_CHOICES as readonly number[]).includes(goals) ? ok({ ...state, target: goals }) : fail("bad_target");

export const playerOfSide = (state: Pick<BotaoState, "players">, side: SideId) => state.players.find((p) => p.side === side);

export function startGame(state: BotaoState, rng: () => number, now: number): BotaoResult {
  const turn: SideId = rng() < 0.5 ? "home" : "away";
  const players = state.players.map((p, i) => ({ ...newPlayer(p), side: i === 0 ? ("home" as const) : ("away" as const) }));
  return ok({
    ...state, phase: "playing", players, table: kickOff(turn), turn, touches: 0, turnNo: 1, replay: null, busyUntil: now, deadline: now + TIMING.AIM_MS,
    winnerId: null, standings: null, gameNumber: state.gameNumber + 1, events: [{ t: "start", p: playerOfSide({ players }, turn)!.id }], eventSeq: state.eventSeq + 1,
  });
}

export function returnToLobby(state: BotaoState): BotaoState {
  const players = state.players.filter((p) => p.connected).map(newPlayer);
  return { ...createLobby(), target: state.target, players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, gameNumber: state.gameNumber };
}

function finish(state: BotaoState): BotaoState {
  const standings = state.players.map((p) => ({ playerId: p.id, name: p.name, goals: p.goals, shots: p.shots, fouls: p.fouls })).sort((a, b) => b.goals - a.goals);
  const winnerId = standings[0].goals > standings[1].goals ? standings[0].playerId : null;
  return { ...state, phase: "game_over", winnerId, standings, deadline: 0, events: [...state.events, { t: "end", p: winnerId }] };
}

/** Turns left before the score decides; 0 = already in the golden goal. */
export const turnsLeft = (state: Pick<BotaoState, "turnNo">) => Math.max(0, TURN_LIMIT - state.turnNo + 1);

/** Hands the turn over, and ends the match when the turns are over. */
function passTo(state: BotaoState, side: SideId): BotaoState {
  const [a, b] = state.players;
  const next = { ...state, turn: side, touches: 0, turnNo: state.turnNo + 1 };
  if (state.turnNo < TURN_LIMIT) return next;
  if (a.goals !== b.goals || state.turnNo >= TURN_LIMIT + GOLDEN_TURNS) return finish(next);
  return state.turnNo === TURN_LIMIT ? { ...next, events: [...next.events, { t: "golden" }] } : next;
}

export function flick(state: BotaoState, id: string, button: unknown, vx: unknown, vy: unknown, now: number): BotaoResult {
  if (state.phase !== "playing") return fail("not_playing");
  const me = playerOfSide(state, state.turn)!;
  if (me.id !== id) return fail("not_your_turn");
  if (now < state.busyUntil) return fail("wait");
  const shot = tidyFlick(button, vx, vy);
  if (!shot || sideOfButton(shot.button) !== me.side) return fail("bad_flick");

  const r = playFlick(state.table, shot);
  const stopped = now + r.ms + (r.goal ? TIMING.GOAL_MS : TIMING.REST_MS);
  const foul = r.first === "rival";
  const players = state.players.map((p) => ({
    ...p,
    goals: p.goals + (r.goal === p.side ? 1 : 0),
    shots: p.shots + (p.id === id ? 1 : 0),
    fouls: p.fouls + (p.id === id && foul && !r.goal ? 1 : 0),
  }));
  let next: BotaoState = {
    ...state, players, table: r.table, touches: state.touches + 1, replay: { no: (state.replay?.no ?? 0) + 1, from: state.table, flick: shot, ms: r.ms },
    busyUntil: stopped, deadline: stopped + TIMING.AIM_MS, events: [], eventSeq: state.eventSeq + 1,
  };
  if (r.goal) {
    const scorer = playerOfSide(next, r.goal)!;
    next = { ...next, events: [{ t: "goal", p: scorer.id, own: r.goal !== me.side }] };
    if (scorer.goals >= state.target || state.turnNo > TURN_LIMIT) return ok(finish(next));
    // Whoever conceded kicks off.
    const out = rivalOf(r.goal);
    return ok(passTo({ ...next, table: kickOff(out) }, out));
  }
  if (r.first === "ball" && next.touches < MAX_TOUCHES) return ok(next);
  if (r.first !== "ball") next = { ...next, events: [{ t: foul ? "foul" : "miss", p: id }] };
  return ok(passTo(next, rivalOf(state.turn)));
}

/** Time ran out, or whoever should play is gone. */
export function skipTurn(state: BotaoState, now: number): BotaoResult {
  if (state.phase !== "playing") return fail("not_playing");
  const me = playerOfSide(state, state.turn)!;
  return ok(passTo({ ...state, busyUntil: now, deadline: now + TIMING.AIM_MS, events: [{ t: "pass", p: me.id }], eventSeq: state.eventSeq + 1 }, rivalOf(state.turn)));
}
