// Controller for a Mímica room: holds the MimicaState, applies the players' actions
// (with permissions) and drives what happens on its own: picking the song when the
// time runs out, the hint at the halfway point of the mime, the end of time, skipping the turn of whoever dropped
// the connection, and moving from one mime to the next. Runs in the room server (party/mimica.ts), with the
// same "game" clock as Forca (clock()).

import {
  MimicaState,
  Result,
  acceptGuess,
  advanceTurn,
  autoPick,
  canStart,
  createLobby,
  giveUp,
  joinLobby,
  pickSong,
  removePlayer,
  returnToLobby,
  setPlayerConnected,
  setRounds,
  showHint,
  skipTurn,
  startGame,
  submitGuess,
  timeoutMime,
} from "./engine";
import type { MimicaClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

/** What the game does by itself, with nobody clicking. */
type AutoMessage = { type: "advance" } | { type: "autopick" } | { type: "hint" } | { type: "timeout" } | { type: "skip" };

interface AutoAction {
  delayMs: number;
  message: AutoMessage;
}

/** What the game does on its own next (null = waits for a human). `now` = game clock, in ms. */
export function nextAutoAction(state: MimicaState, now: number): AutoAction | null {
  if (state.phase === "turn_end") return { delayMs: TIMING.TURN_END_MS, message: { type: "advance" } };
  if (state.phase !== "picking" && state.phase !== "miming") return null;
  const turn = state.turn;
  if (!turn) return null;

  const mimer = state.players.find((p) => p.id === turn.mimerId);
  if (!mimer || !mimer.connected) {
    // The mime performer dropped: skip the turn, but only if someone is still connected (otherwise the room just waits for someone to come back).
    const someoneThere = state.players.some((p) => p.connected && p.id !== turn.mimerId);
    return someoneThere ? { delayMs: TIMING.DISCONNECTED_MS, message: { type: "skip" } } : null;
  }
  if (state.phase === "picking") return { delayMs: Math.max(0, state.deadline - now), message: { type: "autopick" } };
  if (turn.hint === 0 && state.hintAt > 0 && state.hintAt < state.deadline) return { delayMs: Math.max(0, state.hintAt - now), message: { type: "hint" } };
  return { delayMs: Math.max(0, state.deadline - now), message: { type: "timeout" } };
}

export interface MimicaControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  /** Called after every state change (player or automatic action). */
  onChange?: (state: MimicaState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides all waits (and each phase's time), only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export class MimicaController {
  state: MimicaState;
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly onChange?: (state: MimicaState) => void;
  private readonly onKick?: (playerId: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: MimicaState = createLobby(), opts: MimicaControllerOptions = {}) {
    this.state = initial;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.onChange = opts.onChange;
    this.onKick = opts.onKick;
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
    const s = this.state;
    if (!paused && (s.phase === "picking" || s.phase === "miming")) {
      // The room was empty and the clock kept running: whoever comes back must not find the time already expired.
      // Restarts the phase countdown (and tells everyone about the new deadline).
      const now = this.clock();
      const next =
        s.phase === "picking"
          ? { ...s, deadline: now + TIMING.PICK_MS }
          : { ...s, deadline: now + TIMING.MIME_MS, hintAt: s.turn?.hint === 0 ? now + Math.round(TIMING.MIME_MS * TIMING.HINT_AT) : 0 };
      this.commit(next);
      return;
    }
    this.reschedule();
  }

  /** Resumes after loading a saved state. */
  resume() {
    this.reschedule();
  }

  dispose() {
    this.cancelTimer();
  }

  setConnected(playerId: string, connected: boolean) {
    const next = setPlayerConnected(this.state, playerId, connected);
    if (next !== this.state) this.commit(next);
  }

  /** Removes from the room (lobby) or marks as disconnected (match in progress). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId));
  }

  dispatch(actorId: string, message: MimicaClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const notHost: Result = { ok: false, error: "not_host" };
    let result: Result;

    switch (message.type) {
      case "join": {
        // Room that already finished and became empty: whoever arrives later restarts in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl });
        break;
      }
      case "set_rounds":
        result = isHost ? setRounds(s, message.rounds) : notHost;
        break;
      case "kick": {
        const target = s.players.find((p) => p.id === message.playerId);
        if (!isHost) result = notHost;
        else if (!target || target.id === actorId) result = { ok: false, error: "not_in_room" };
        else {
          result = { ok: true, state: removePlayer(s, target.id) };
          this.onKick?.(target.id);
        }
        break;
      }
      case "leave":
        result = { ok: true, state: removePlayer(s, actorId) };
        break;
      case "start":
        if (!isHost) result = notHost;
        else if (!canStart(s)) result = { ok: false, error: "not_enough_players" };
        else result = startGame(s, this.rng, this.clock());
        break;
      case "pick":
        result = Number.isInteger(message.songId) ? pickSong(s, actorId, message.songId, this.clock()) : { ok: false, error: "bad_song" };
        break;
      case "guess":
        result = typeof message.text === "string" ? submitGuess(s, actorId, message.text, this.clock()) : { ok: false, error: "bad_guess" };
        break;
      case "accept":
        result = Number.isInteger(message.guess) ? acceptGuess(s, actorId, message.guess, this.clock()) : { ok: false, error: "no_such_guess" };
        break;
      case "give_up":
        result = giveUp(s, actorId);
        break;
      case "rematch":
        if (s.phase !== "game_over" || !s.players.some((p) => p.id === actorId)) result = { ok: false, error: "not_game_over" };
        else result = { ok: true, state: returnToLobby(s) };
        break;
      case "emoji":
        // ephemeral: the server relays it, the game does not change
        return { ok: true, state: s };
      default:
        result = { ok: false, error: "unknown_message" };
    }

    if (result.ok) this.commit(result.state);
    return result;
  }

  private commit(next: MimicaState) {
    this.state = next;
    this.onChange?.(next);
    this.reschedule();
  }

  private cancelTimer() {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }

  // Every state change cancels the previous timer and schedules the next automatic action.
  private reschedule() {
    this.cancelTimer();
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
    let r: Result;
    if (message.type === "advance") r = advanceTurn(this.state, this.rng, now);
    else if (message.type === "autopick") r = autoPick(this.state, this.rng, now);
    else if (message.type === "hint") r = showHint(this.state);
    else if (message.type === "timeout") r = timeoutMime(this.state);
    else r = skipTurn(this.state);
    if (r.ok) this.commit(r.state);
  }
}
