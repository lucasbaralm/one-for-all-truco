// Controller of a Forca room: holds the ForcaState, applies the players'
// actions (with permissions) and drives what happens on its own: the automatic guess when
// the turn time runs out, skipping the turn (or the word choice) of whoever dropped from the
// connection, and moving from one word to the next. Runs on the room server (party/forca.ts), with the
// same "game" clock as Dobble (clock()).

import {
  ForcaState,
  Result,
  advanceRound,
  canStart,
  chooseWord,
  createLobby,
  currentPlayer,
  guessLetter,
  guessWord,
  joinLobby,
  removePlayer,
  returnToLobby,
  setPlayerConnected,
  setRounds,
  skipChooser,
  skipTurn,
  startGame,
  timeoutTurn,
} from "./engine";
import type { ForcaClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

/** What the game itself does, with nobody clicking. */
type AutoMessage = { type: "timeout" } | { type: "advance" } | { type: "skip_chooser" } | { type: "skip_turn" };

interface AutoAction {
  delayMs: number;
  message: AutoMessage;
}

/** What the game does on its own next (null = waits for a human). `now` = game clock, in ms. */
export function nextAutoAction(state: ForcaState, now: number): AutoAction | null {
  if (state.phase === "round_end") return { delayMs: TIMING.ROUND_END_MS, message: { type: "advance" } };

  if (state.phase === "choosing") {
    const chooser = state.players.find((p) => p.id === state.chooserId);
    // Chooser offline: cannot wait, skips the round after a grace period.
    if (!chooser || !chooser.connected) return { delayMs: TIMING.DISCONNECTED_MS, message: { type: "skip_chooser" } };
    return { delayMs: Math.max(0, state.turnDeadline - now), message: { type: "skip_chooser" } };
  }

  if (state.phase !== "playing") return null;
  const player = currentPlayer(state);
  if (!player) return null;
  if (player.connected) return { delayMs: Math.max(0, state.turnDeadline - now), message: { type: "timeout" } };
  // Guesser offline: skips their turn, but only if someone connected is left to play
  // (otherwise it would keep passing the turn in circles; the room waits for someone to come back).
  const someoneToPlay = state.players.some((p) => p.connected && p.id !== state.chooserId && p.id !== player.id);
  return someoneToPlay ? { delayMs: TIMING.DISCONNECTED_MS, message: { type: "skip_turn" } } : null;
}

export interface ForcaControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  /** Called after every state change (player or automatic action). */
  onChange?: (state: ForcaState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides all waits (and the turn time), only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export class ForcaController {
  state: ForcaState;
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly onChange?: (state: ForcaState) => void;
  private readonly onKick?: (playerId: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: ForcaState = createLobby(), opts: ForcaControllerOptions = {}) {
    this.state = initial;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.onChange = opts.onChange;
    this.onKick = opts.onKick;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** "Game" clock: with speed > 1 time runs faster (turn time included). */
  clock(): number {
    return this.nowFn() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused && (this.state.phase === "choosing" || this.state.phase === "playing")) {
      // The room became empty and the clock kept running: whoever comes back must not find the turn already expired.
      // Restarts the countdown of whoever was on turn (and tells everyone about the new deadline).
      const window = this.state.phase === "choosing" ? TIMING.CHOOSE_MS : TIMING.TURN_MS;
      this.commit({ ...this.state, turnDeadline: this.clock() + window }, 0);
      return;
    }
    this.reschedule(0);
  }

  /** Resumes after loading a saved state. */
  resume() {
    this.reschedule(0);
  }

  dispose() {
    this.cancelTimer();
  }

  setConnected(playerId: string, connected: boolean) {
    const next = setPlayerConnected(this.state, playerId, connected);
    if (next !== this.state) this.commit(next, 0);
  }

  /** Removes from the room (lobby) or marks as disconnected (running game). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId), 0);
  }

  dispatch(actorId: string, message: ForcaClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const notHost: Result = { ok: false, error: "not_host" };
    let result: Result;
    let settle = 0;

    switch (message.type) {
      case "join": {
        // Room that already ended and became empty: whoever arrives later starts over in the lobby.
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
        else result = startGame(s, this.clock());
        break;
      case "choose_word":
        result = typeof message.word === "string" ? chooseWord(s, actorId, message.word, this.clock()) : { ok: false, error: "bad_word" };
        break;
      case "guess":
        result = typeof message.letter === "string" ? guessLetter(s, actorId, message.letter, this.clock()) : { ok: false, error: "bad_letter" };
        settle = TIMING.LETTER_SETTLE_MS;
        break;
      case "guess_word":
        result = typeof message.word === "string" ? guessWord(s, actorId, message.word, this.clock()) : { ok: false, error: "bad_word" };
        settle = TIMING.LETTER_SETTLE_MS;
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

    if (result.ok) this.commit(result.state, settle);
    return result;
  }

  private commit(next: ForcaState, settle: number) {
    this.state = next;
    this.onChange?.(next);
    this.reschedule(settle);
  }

  private cancelTimer() {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }

  // Every state change cancels the previous timer and schedules the next automatic
  // action; `settle` leaves time for the animation of the letter that just came in.
  private reschedule(settle: number) {
    this.cancelTimer();
    if (this.paused) return;
    const auto = nextAutoAction(this.state, this.clock());
    if (!auto) return;
    // The end of the turn deadline is measured on the game clock (it does not add the animation).
    const waitsDeadline = auto.message.type === "timeout" || (auto.message.type === "skip_chooser" && this.state.players.find((p) => p.id === this.state.chooserId)?.connected);
    const wait = waitsDeadline ? auto.delayMs : settle + auto.delayMs;
    this.timer = this.setTimer(() => {
      this.timer = null;
      this.run(auto.message);
    }, wait / this.speed);
  }

  private run(message: AutoMessage) {
    const now = this.clock();
    let r: Result;
    if (message.type === "advance") r = advanceRound(this.state, now);
    else if (message.type === "timeout") r = timeoutTurn(this.state, this.rng, now);
    else if (message.type === "skip_chooser") r = skipChooser(this.state, now);
    else r = skipTurn(this.state, now);
    if (r.ok) this.commit(r.state, message.type === "advance" || message.type === "skip_chooser" ? 0 : TIMING.LETTER_SETTLE_MS);
  }
}
