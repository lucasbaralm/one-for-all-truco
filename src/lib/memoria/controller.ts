// Controller of a Memória room: holds the MemoriaState, applies the players' actions (with permissions) and drives what
// happens on its own: turning the cards back down, bots, and passing the turn of whoever ran out of time or dropped.

import {
  Ctx,
  MemoriaState,
  Result,
  addBot,
  canStart,
  chooseFlip,
  createLobby,
  currentPlayer,
  flip,
  joinLobby,
  passTurn,
  refreshClock,
  removePlayer,
  returnToLobby,
  setBotLevel,
  setDeck,
  setPairs,
  setPlayerConnected,
  settle,
  startGame,
} from "./engine";
import type { MemoriaClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

/** What the game does on its own next (null = waits for a human). `now` = game clock, in ms. */
export function nextAutoAction(state: MemoriaState, now: number, rng: Rng): { delayMs: number; do: "settle" | "bot" | "pass" } | null {
  const p = currentPlayer(state);
  if (!p) return null;
  if (state.open.length === 2) return { delayMs: state.taken[state.open[0]] !== null ? TIMING.PAIR_MS : TIMING.MISS_MS, do: "settle" };
  if (p.bot) return { delayMs: TIMING.BOT_THINK_MIN_MS + rng() * (TIMING.BOT_THINK_MAX_MS - TIMING.BOT_THINK_MIN_MS), do: "bot" };
  const left = Math.max(0, state.deadline - now);
  return { delayMs: p.connected ? left : Math.min(left, TIMING.DISCONNECTED_MS), do: "pass" };
}

export interface MemoriaControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  onChange?: (state: MemoriaState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides all waits, only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export class MemoriaController {
  state: MemoriaState;
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly opts: MemoriaControllerOptions;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: MemoriaState = createLobby(), opts: MemoriaControllerOptions = {}) {
    this.state = initial;
    this.opts = opts;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** "Game" clock: with speed > 1 time runs faster (the time to flip included). */
  clock(): number {
    return this.nowFn() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    const next = paused ? this.state : refreshClock(this.state, this.clock());
    if (next !== this.state) this.commit(next);
    else this.reschedule();
  }

  setConnected(playerId: string, connected: boolean) {
    this.commit(setPlayerConnected(this.state, playerId, connected));
  }

  /** Removes from the room (lobby) or marks as disconnected (running match). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId));
  }

  dispatch(actorId: string, message: MemoriaClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const no = (error: string): Result => ({ ok: false, error });
    const ctx: Ctx = { rng: this.rng, now: this.clock() };
    let result: Result;

    switch (message.type) {
      case "join": {
        // Room that already ended and became empty: whoever arrives later starts over in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => !p.bot && p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl });
        break;
      }
      case "add_bot":
        result = isHost ? addBot(s, message.level) : no("not_host");
        break;
      case "set_bot_level":
        result = isHost ? setBotLevel(s, message.botId, message.level) : no("not_host");
        break;
      case "set_deck":
        result = isHost ? setDeck(s, message.deck) : no("not_host");
        break;
      case "set_pairs":
        result = isHost ? setPairs(s, message.pairs) : no("not_host");
        break;
      case "remove_bot":
        if (!isHost) result = no("not_host");
        else if (s.phase !== "lobby") result = no("not_in_lobby");
        else if (!s.players.some((p) => p.id === message.botId && p.bot)) result = no("not_a_bot");
        else result = { ok: true, state: removePlayer(s, message.botId) };
        break;
      case "kick": {
        const target = s.players.find((p) => p.id === message.playerId && !p.bot);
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
        else result = startGame(s, ctx);
        break;
      case "flip":
        result = flip(s, actorId, message.at, ctx);
        break;
      case "rematch":
        if (s.phase !== "game_over" || !s.players.some((p) => p.id === actorId)) result = no("not_game_over");
        else result = { ok: true, state: returnToLobby(s) };
        break;
      case "emoji":
        // ephemeral: the server relays it, the game does not change
        return { ok: true, state: s };
      default:
        result = no("unknown_message");
    }

    if (result.ok) this.commit(result.state);
    return result;
  }

  private commit(next: MemoriaState) {
    if (next === this.state) return;
    this.state = next;
    this.opts.onChange?.(next);
    this.reschedule();
  }

  private reschedule() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    if (this.paused) return;
    // Nobody real is here to play: a table of only absent people waits (GameRoom pauses it anyway).
    const auto = nextAutoAction(this.state, this.clock(), this.rng);
    if (!auto) return;
    this.timer = this.setTimer(() => {
      this.timer = null;
      const s = this.state;
      const now = this.clock();
      const who = currentPlayer(s)!.id;
      const r = auto.do === "settle" ? settle(s, now) : auto.do === "pass" ? passTurn(s, now) : flip(s, who, chooseFlip(s, who, this.rng), { rng: this.rng, now });
      if (r.ok) this.commit(r.state);
    }, auto.delayMs / this.speed);
  }
}
