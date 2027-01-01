// Controller of a Damas room: holds the DamasState, applies the players' actions (with permissions) and plays for the bot.
// Nobody is rushed: a move has no time limit, and only an absent rival can be beaten by waiting (see claimWin).

import { other } from "./board";
import { chooseMove } from "./bot";
import {
  DamasState,
  Result,
  addBot,
  canStart,
  claimWin,
  createLobby,
  joinLobby,
  keyOf,
  playMove,
  playerOfSide,
  removePlayer,
  resign,
  returnToLobby,
  setBotLevel,
  setPlayerConnected,
  startGame,
} from "./engine";
import type { DamasClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

export interface DamasControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  onChange?: (state: DamasState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides all waits, only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export class DamasController {
  state: DamasState;
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly opts: DamasControllerOptions;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: DamasState = createLobby(), opts: DamasControllerOptions = {}) {
    this.state = initial;
    this.opts = opts;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** "Game" clock: with speed > 1 time runs faster. */
  clock(): number {
    return this.nowFn() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    this.reschedule();
  }

  setConnected(playerId: string, connected: boolean) {
    this.commit(setPlayerConnected(this.state, playerId, connected, this.clock()));
  }

  /** Removes from the room (lobby) or marks as gone (running match). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId, this.clock()));
  }

  dispatch(actorId: string, message: DamasClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const no = (error: string): Result => ({ ok: false, error });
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
      case "remove_bot":
        if (!isHost) result = no("not_host");
        else if (s.phase !== "lobby") result = no("not_in_lobby");
        else if (!s.players.some((p) => p.id === message.botId && p.bot)) result = no("not_a_bot");
        else result = { ok: true, state: removePlayer(s, message.botId, this.clock()) };
        break;
      case "kick": {
        const target = s.players.find((p) => p.id === message.playerId && !p.bot);
        if (!isHost) result = no("not_host");
        else if (!target || target.id === actorId) result = no("not_in_room");
        else {
          result = { ok: true, state: removePlayer(s, target.id, this.clock()) };
          this.opts.onKick?.(target.id);
        }
        break;
      }
      case "leave":
        result = { ok: true, state: removePlayer(s, actorId, this.clock()) };
        break;
      case "start":
        if (!isHost) result = no("not_host");
        else if (!canStart(s)) result = no("not_enough_players");
        else result = startGame(s, this.rng);
        break;
      case "move":
        result = Array.isArray(message.path) ? playMove(s, actorId, message.from, message.path) : no("illegal_move");
        break;
      case "resign":
        result = resign(s, actorId);
        break;
      case "claim":
        result = claimWin(s, actorId, this.clock());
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

  private commit(next: DamasState) {
    if (next === this.state) return;
    this.state = next;
    this.opts.onChange?.(next);
    this.reschedule();
  }

  private reschedule() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    const s = this.state;
    const mover = s.phase === "playing" ? playerOfSide(s, s.turn) : undefined;
    if (this.paused || !mover?.bot) return;
    const { id, bot: level } = mover;
    const think = TIMING.BOT_THINK_MIN_MS + this.rng() * (TIMING.BOT_THINK_MAX_MS - TIMING.BOT_THINK_MIN_MS);
    this.timer = this.setTimer(() => {
      this.timer = null;
      const { board, turn, seen } = this.state;
      const move = chooseMove(board, turn, level, this.rng, (after) => seen[keyOf(after, other(turn))] ?? 0);
      this.dispatch(id, { type: "move", from: move.from, path: move.path });
    }, (think + (s.last?.path.length ?? 0) * TIMING.HOP_MS) / this.speed);
  }
}
