// Controller of an Adedonha room: keeps the AdedonhaState, applies the players' actions (with
// permissions) and drives what happens on its own: the end of the draw, the writing timer, the
// grace window after STOP, the end of the review (timer or everybody ready) and the next round.
// Runs in the room server (party/adedonha.ts), with the same "game clock" as Forca (clock()).

import {
  AdedonhaState,
  Result,
  addCustomCategory,
  advanceRound,
  allReady,
  beginWriting,
  callStop,
  createLobby,
  finishReview,
  joinLobby,
  lockAnswers,
  phaseWindow,
  removeCustomCategory,
  removePlayer,
  returnToLobby,
  setHardLetters,
  setPlayerConnected,
  setReady,
  setRounds,
  setSeconds,
  startGame,
  submitAnswers,
  timeUp,
  toggleCategory,
  toggleFlag,
} from "./engine";
import type { AdedonhaClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

/** What the game does by itself, without anyone clicking. */
type AutoMessage = { type: "begin" } | { type: "time_up" } | { type: "lock" } | { type: "finish_review" } | { type: "advance" };

interface AutoAction {
  delayMs: number;
  message: AutoMessage;
}

/** What the game does by itself next (null = waits for a human). `now` = game clock, in ms. */
export function nextAutoAction(state: AdedonhaState, now: number): AutoAction | null {
  const left = Math.max(0, state.deadline - now);
  switch (state.phase) {
    case "drawing":
      return { delayMs: left, message: { type: "begin" } };
    case "writing":
      return { delayMs: left, message: { type: "time_up" } };
    case "stopping":
      return { delayMs: left, message: { type: "lock" } };
    case "review":
      // Everybody connected is ready: a short pause so the last "Pronto" shows, then the results.
      return { delayMs: allReady(state) ? Math.min(left, TIMING.READY_SETTLE_MS) : left, message: { type: "finish_review" } };
    case "results":
      return { delayMs: left, message: { type: "advance" } };
    default:
      return null;
  }
}

export interface AdedonhaControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  /** Called after every state change (player action or automatic one). */
  onChange?: (state: AdedonhaState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides every wait (and every countdown): end to end tests only; it is 1 in production. */
  speed?: number;
}

const isNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

export class AdedonhaController {
  state: AdedonhaState;
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly onChange?: (state: AdedonhaState) => void;
  private readonly onKick?: (playerId: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: AdedonhaState = createLobby(), opts: AdedonhaControllerOptions = {}) {
    this.state = initial;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.onChange = opts.onChange;
    this.onKick = opts.onKick;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** Game clock: with speed > 1 time runs faster (the countdowns included). */
  clock(): number {
    return this.nowFn() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    const window = phaseWindow(this.state);
    if (!paused && window > 0) {
      // The room was empty while the clock kept running: whoever comes back can't find the phase
      // already over. The current phase restarts its whole window (and everybody gets the new deadline).
      this.commit({ ...this.state, deadline: this.clock() + window });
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

  /** Removes from the room (lobby) or marks as disconnected (match running). */
  leave(playerId: string) {
    const next = removePlayer(this.state, playerId);
    if (next !== this.state) this.commit(next);
  }

  dispatch(actorId: string, message: AdedonhaClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const notHost: Result = { ok: false, error: "not_host" };
    const m = message as AdedonhaClientMessage & Record<string, unknown>;
    let result: Result;

    switch (message.type) {
      case "join": {
        // A finished room that went empty: whoever arrives later starts over in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl });
        break;
      }
      case "toggle_category":
        result = !isHost ? notHost : typeof m.id === "string" ? toggleCategory(s, m.id) : { ok: false, error: "unknown_category" };
        break;
      case "add_category":
        result = !isHost ? notHost : typeof m.label === "string" ? addCustomCategory(s, m.label) : { ok: false, error: "bad_category" };
        break;
      case "remove_category":
        result = !isHost ? notHost : typeof m.id === "string" ? removeCustomCategory(s, m.id) : { ok: false, error: "unknown_category" };
        break;
      case "set_rounds":
        result = isHost ? setRounds(s, m.rounds as number) : notHost;
        break;
      case "set_seconds":
        result = isHost ? setSeconds(s, m.seconds as number) : notHost;
        break;
      case "set_hard_letters":
        result = isHost ? setHardLetters(s, m.on as boolean) : notHost;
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
        // startGame says why it can't start (phase, people, categories).
        result = isHost ? startGame(s, this.rng, this.clock()) : notHost;
        break;
      case "answers":
        result = isNumber(m.round) ? submitAnswers(s, actorId, m.round, m.answers as Record<string, unknown>) : { ok: false, error: "stale_round" };
        break;
      case "stop":
        result = isNumber(m.round) ? callStop(s, actorId, m.round, this.clock()) : { ok: false, error: "stale_round" };
        break;
      case "flag":
        result =
          !isNumber(m.round) ? { ok: false, error: "stale_round" }
          : typeof m.playerId !== "string" || typeof m.categoryId !== "string" ? { ok: false, error: "bad_flag" }
          : toggleFlag(s, actorId, m.round, m.playerId, m.categoryId, m.on === true);
        break;
      case "ready":
        result = isNumber(m.round) ? setReady(s, actorId, m.round, m.ready === true) : { ok: false, error: "stale_round" };
        break;
      case "end_review":
        if (!isHost) result = notHost;
        else if (s.phase !== "review") result = { ok: false, error: "not_review" };
        else if (m.round !== s.roundNo) result = { ok: false, error: "stale_round" };
        else result = finishReview(s, this.clock());
        break;
      case "rematch":
        if (s.phase !== "game_over" || !s.players.some((p) => p.id === actorId)) result = { ok: false, error: "not_game_over" };
        else result = { ok: true, state: returnToLobby(s) };
        break;
      case "emoji":
        // ephemeral: the server relays it, the game doesn't change
        return { ok: true, state: s };
      default:
        result = { ok: false, error: "unknown_message" };
    }

    // Same state back = nothing changed (an answer resent as it was): no broadcast.
    if (result.ok && result.state !== s) this.commit(result.state);
    return result;
  }

  private commit(next: AdedonhaState) {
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
    // The grace window after STOP absorbs network latency (answers already on their way), so it runs in real
    // time even when a test speeds the game up: a 1.5 s window divided by 8 would drop answers sent in time.
    const delay = auto.message.type === "lock" ? auto.delayMs : auto.delayMs / this.speed;
    this.timer = this.setTimer(() => {
      this.timer = null;
      this.run(auto.message);
    }, delay);
  }

  private run(message: AutoMessage) {
    const now = this.clock();
    let r: Result;
    if (message.type === "begin") r = beginWriting(this.state, now);
    else if (message.type === "time_up") r = timeUp(this.state, now);
    else if (message.type === "lock") r = lockAnswers(this.state, now);
    else if (message.type === "finish_review") r = finishReview(this.state, now);
    else r = advanceRound(this.state, this.rng, now);
    if (r.ok) this.commit(r.state);
  }
}
