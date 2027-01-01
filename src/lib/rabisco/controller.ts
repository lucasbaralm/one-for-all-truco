// Controller for a Rabisco room: holds the RabiscoState, applies the players' actions (with permissions) and drives what
// happens on its own: picking the word when the time runs out, opening letters, the end of the time, skipping whoever
// dropped, and moving on to the next drawing. Runs in the room server (party/rabisco.ts), with the same "game" clock as
// Mímica (clock()).
//
// It also holds the DRAWING (`shapes`), outside the state: a pen movement goes to the others through `onInk`, without
// sending (or saving) the whole state again.

import {
  RabiscoState,
  Result,
  advanceTurn,
  autoPick,
  canStart,
  closeTurn,
  createLobby,
  everybodyGotIt,
  giveUp,
  joinLobby,
  openLetter,
  pickWord,
  refreshClock,
  removePlayer,
  returnToLobby,
  setPlayerConnected,
  setRounds,
  setSeconds,
  skipTurn,
  startGame,
  submitGuess,
  timeUp,
} from "./engine";
import { InkOp, Shape, applyInk, parseInkOp } from "./ink";
import type { RabiscoClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

/** What the game does by itself, with nobody clicking. */
type AutoMessage = "advance" | "autopick" | "hint" | "timeout" | "skip" | "close";

/** What the game does on its own next (null = waits for a human). `now` = game clock, in ms. */
export function nextAutoAction(state: RabiscoState, now: number): { delayMs: number; message: AutoMessage } | null {
  const turn = state.turn;
  if (!turn) return null;
  if (state.phase === "turn_end") return { delayMs: TIMING.TURN_END_MS, message: "advance" };
  if (state.phase !== "picking" && state.phase !== "drawing") return null;

  if (!state.players.some((p) => p.id === turn.drawerId && p.connected)) {
    // Only skip if someone is still there; otherwise the room just waits for somebody to come back.
    return state.players.some((p) => p.connected) ? { delayMs: TIMING.DISCONNECTED_MS, message: "skip" } : null;
  }
  const at = (when: number, message: AutoMessage) => ({ delayMs: Math.max(0, when - now), message });
  if (state.phase === "picking") return at(state.deadline, "autopick");
  if (everybodyGotIt(state)) return { delayMs: 0, message: "close" };
  const hint = turn.hintsAt[0];
  return hint !== undefined && hint < state.deadline ? at(hint, "hint") : at(state.deadline, "timeout");
}

export interface RabiscoControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  /** Called after every state change (player or automatic action). */
  onChange?: (state: RabiscoState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  /** The pen moved (accepted): goes to everybody else. */
  onInk?: (turn: number, op: InkOp) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides all waits (and each phase's time), only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export class RabiscoController {
  state: RabiscoState;
  /** The drawing of the current turn. */
  shapes: Shape[] = [];
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly opts: RabiscoControllerOptions;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: RabiscoState = createLobby(), opts: RabiscoControllerOptions = {}) {
    this.state = initial;
    this.opts = opts;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** "Game" clock: with speed > 1 time runs faster (each phase's time included). */
  clock(): number {
    return this.nowFn() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) {
      const next = refreshClock(this.state, this.clock());
      if (next !== this.state) {
        this.commit(next);
        return;
      }
    }
    this.reschedule();
  }

  setConnected(playerId: string, connected: boolean) {
    const next = setPlayerConnected(this.state, playerId, connected);
    if (next !== this.state) this.commit(next);
  }

  /** Removes from the room (lobby) or marks as disconnected (match in progress). */
  leave(playerId: string) {
    const next = removePlayer(this.state, playerId);
    if (next !== this.state) this.commit(next);
  }

  dispatch(actorId: string, message: RabiscoClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const no = (error: string): Result => ({ ok: false, error });
    let result: Result;

    switch (message.type) {
      case "join": {
        // Room that already finished and became empty: whoever arrives later restarts in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl });
        break;
      }
      case "set_rounds":
        result = isHost ? setRounds(s, message.rounds) : no("not_host");
        break;
      case "set_seconds":
        result = isHost ? setSeconds(s, message.seconds) : no("not_host");
        break;
      case "kick": {
        const target = s.players.find((p) => p.id === message.playerId);
        if (!isHost) result = no("not_host");
        else if (!target || target.id === actorId) result = no("not_in_room");
        else {
          result = { ok: true, state: removePlayer(s, target.id) };
          this.opts.onKick?.(target.id);
        }
        break;
      }
      case "leave":
        result = { ok: true, state: removePlayer(s, actorId) };
        break;
      case "start":
        if (!isHost) result = no("not_host");
        else if (!canStart(s)) result = no("not_enough_players");
        else result = startGame(s, this.rng, this.clock());
        break;
      case "pick":
        result = Number.isInteger(message.wordId) ? pickWord(s, actorId, message.wordId, this.clock()) : no("bad_word");
        break;
      case "guess":
        result = typeof message.text === "string" ? submitGuess(s, actorId, message.text, this.clock()) : no("bad_guess");
        break;
      case "give_up":
        result = giveUp(s, actorId);
        break;
      case "rematch":
        if (s.phase !== "game_over" || !s.players.some((p) => p.id === actorId)) result = no("not_game_over");
        else result = { ok: true, state: returnToLobby(s) };
        break;
      case "ink":
        return this.ink(actorId, message.turn, message.op);
      case "emoji":
        // ephemeral: the server relays it, the game does not change
        return { ok: true, state: s };
      default:
        result = no("unknown_message");
    }

    if (result.ok && result.state !== s) this.commit(result.state);
    return result;
  }

  /** The pen: never touches the state. A movement that arrives after the turn closed is not an error, it is just late. */
  private ink(actorId: string, turnNo: unknown, raw: unknown): Result {
    const { turn, phase } = this.state;
    if (phase !== "drawing" || !turn || turnNo !== turn.n) return { ok: true, state: this.state };
    if (actorId !== turn.drawerId) return { ok: false, error: "not_drawer" };
    const op = parseInkOp(raw);
    const next = op && applyInk(this.shapes, op);
    if (!op || !next) return { ok: false, error: "ink_refused" };
    this.shapes = next;
    this.opts.onInk?.(turn.n, op);
    return { ok: true, state: this.state };
  }

  private commit(next: RabiscoState) {
    // Another drawing (or the lobby): a clean paper.
    if (next.turnNo !== this.state.turnNo || next.gameNumber !== this.state.gameNumber) this.shapes = [];
    this.state = next;
    this.opts.onChange?.(next);
    this.reschedule();
  }

  // Every state change cancels the previous timer and schedules the next automatic action.
  private reschedule() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    if (this.paused) return;
    const auto = nextAutoAction(this.state, this.clock());
    if (!auto) return;
    this.timer = this.setTimer(() => {
      this.timer = null;
      this.run(auto.message);
    }, auto.delayMs / this.speed);
  }

  private run(message: AutoMessage) {
    const now = this.clock();
    const s = this.state;
    const r =
      message === "advance" ? advanceTurn(s, this.rng, now)
      : message === "autopick" ? autoPick(s, now)
      : message === "hint" ? openLetter(s, this.rng)
      : message === "timeout" ? timeUp(s)
      : message === "close" ? closeTurn(s)
      : skipTurn(s);
    if (r.ok) this.commit(r.state);
  }
}
