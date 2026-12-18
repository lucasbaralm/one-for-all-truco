// Controller of a Cara a Cara room: holds the CaraState, applies the players' actions (with permissions) and drives
// what happens on its own (moving from a finished round to the next one). Runs on the room server (party/cara.ts),
// with the same "game" clock as the other games (clock(), sped up only in end to end tests).

import {
  CaraState,
  Result,
  advanceRound,
  answer,
  ask,
  canStart,
  claimWalkover,
  createLobby,
  flip,
  guess,
  joinLobby,
  markReady,
  passAloud,
  refreshClocks,
  removePlayer,
  resetFlips,
  returnToLobby,
  setBestOf,
  setDeck,
  setPlayerConnected,
  startGame,
} from "./engine";
import type { CaraClientMessage } from "./protocol";

type Rng = () => number;

/** What the game does on its own next (null = waits for a person). `now` = game clock, in ms. */
export function nextAutoAction(state: CaraState, now: number): { delayMs: number; message: { type: "advance" } } | null {
  if (state.phase === "round_end") return { delayMs: Math.max(0, state.nextAt - now), message: { type: "advance" } };
  return null;
}

export interface CaraControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  onChange?: (state: CaraState) => void;
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides every wait, only for end to end tests; in production it is 1. */
  speed?: number;
}

export class CaraController {
  state: CaraState;
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly onChange?: (state: CaraState) => void;
  private readonly onKick?: (playerId: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: CaraState = createLobby(), opts: CaraControllerOptions = {}) {
    this.state = initial;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.onChange = opts.onChange;
    this.onKick = opts.onKick;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** "Game" clock: with speed > 1 time runs faster (the walkover wait included). */
  clock(): number {
    return this.nowFn() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused && (this.state.phase === "playing" || this.state.phase === "round_end")) {
      // The room was empty and the clock kept running: nobody can claim a walkover (or lose the round's pause) just
      // because the server was idle. Whoever is still away gets a fresh window from now on.
      this.commit(refreshClocks(this.state, this.clock()));
      return;
    }
    this.reschedule();
  }

  resume() {
    this.reschedule();
  }

  dispose() {
    this.cancelTimer();
  }

  setConnected(playerId: string, connected: boolean) {
    const next = setPlayerConnected(this.state, playerId, connected, this.clock());
    if (next !== this.state) this.commit(next);
  }

  /** Removes from the room (lobby) or marks as gone (running match). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId, this.clock()));
  }

  dispatch(actorId: string, message: CaraClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const notHost: Result = { ok: false, error: "not_host" };
    let result: Result;

    switch (message.type) {
      case "join": {
        // A finished room that became empty: whoever arrives later starts over in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl });
        break;
      }
      case "set_deck":
        result = isHost ? setDeck(s, message.deck) : notHost;
        break;
      case "set_best_of":
        result = isHost ? setBestOf(s, message.bestOf) : notHost;
        break;
      case "kick": {
        const target = s.players.find((p) => p.id === message.playerId);
        if (!isHost) result = notHost;
        else if (!target || target.id === actorId) result = { ok: false, error: "not_in_room" };
        else {
          result = { ok: true, state: removePlayer(s, target.id, this.clock()) };
          this.onKick?.(target.id);
        }
        break;
      }
      case "leave":
        result = { ok: true, state: removePlayer(s, actorId, this.clock()) };
        break;
      case "start":
        if (!isHost) result = notHost;
        else if (!canStart(s)) result = { ok: false, error: "not_enough_players" };
        else result = startGame(s, this.rng);
        break;
      case "ask":
        result = ask(s, actorId, message.text);
        break;
      case "answer":
        result = answer(s, actorId, message.answer);
        break;
      case "aloud":
        result = passAloud(s, actorId, message.seen);
        break;
      case "guess":
        result = guess(s, actorId, message.characterId, this.clock());
        break;
      case "flip":
        result = flip(s, actorId, message.characterId, message.down);
        break;
      case "reset_flips":
        result = resetFlips(s, actorId);
        break;
      case "ready":
        result = markReady(s, actorId, this.rng);
        break;
      case "claim_walkover":
        result = claimWalkover(s, actorId, this.clock());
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

    // A flip that changed nothing (double click) does not go out again.
    if (result.ok && result.state !== s) this.commit(result.state);
    return result;
  }

  private commit(next: CaraState) {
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

  private reschedule() {
    this.cancelTimer();
    if (this.paused) return;
    const auto = nextAutoAction(this.state, this.clock());
    if (!auto) return;
    this.timer = this.setTimer(() => {
      this.timer = null;
      const r = advanceRound(this.state, this.rng);
      if (r.ok) this.commit(r.state);
    }, auto.delayMs / this.speed);
  }
}
