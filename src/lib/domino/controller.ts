// Controller of a dominoes room: holds the DominoState, applies the players' actions (with
// permissions) and drives what happens by itself: bots playing, the automatic pass of whoever
// is stuck, a bot playing for whoever dropped, and moving on from one hand to the next.
// Runs in the room server (party/domino.ts).
//
// Turn based like Uno: one automatic action at a time, and every state change cancels what
// was scheduled and schedules again from scratch. So when an empty room wakes up (unpaused)
// the current turn gets its FULL waiting window again, never an already expired one.

import { BotAction, chooseBotAction } from "./bot";
import {
  DominoEvent,
  DominoState,
  Result,
  addBot,
  canStart,
  createLobby,
  currentPlayer,
  drawTiles,
  joinLobby,
  mustPass,
  nextHand,
  passTurn,
  playTile,
  removePlayer,
  returnToLobby,
  setBotLevel,
  setPlayerConnected,
  setTarget,
  startGame,
  swapSeats,
} from "./engine";
import type { DominoClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

/** What the game does by itself: a move for someone, or the next hand. */
export type AutoMessage = DominoClientMessage | { type: "next_hand" };

export interface AutoAction {
  delayMs: number;
  actorId: string;
  message: AutoMessage;
}

const between = (rng: Rng, min: number, max: number) => min + rng() * (max - min);

const toMessage = (a: BotAction): DominoClientMessage => (a.type === "play" ? { type: "play", tile: a.tile, side: a.side } : { type: a.type });

/** The next automatic action (bot, stuck player, dropped human, next hand); null = waits for a human. */
export function nextAutoAction(state: DominoState, rng: Rng = Math.random): AutoAction | null {
  if (state.phase === "hand_over") return { delayMs: TIMING.HAND_END_MS, actorId: "", message: { type: "next_hand" } };
  if (state.phase !== "playing") return null;
  const player = currentPlayer(state);
  if (!player) return null;
  // Stuck (nothing fits, nothing to draw): everyone passes after the same visible pause.
  if (mustPass(state, player.id)) return { delayMs: TIMING.PASS_MS, actorId: player.id, message: { type: "pass" } };
  if (player.bot) {
    return { delayMs: between(rng, TIMING.BOT_THINK_MIN_MS, TIMING.BOT_THINK_MAX_MS), actorId: player.id, message: toMessage(chooseBotAction(state, player.id, player.bot, rng)) };
  }
  if (!player.connected) {
    return { delayMs: TIMING.DISCONNECTED_MS, actorId: player.id, message: toMessage(chooseBotAction(state, player.id, "medium", rng)) };
  }
  return null;
}

/** How long the animation of the last action takes on screen (the game only goes on after it). */
export function settleMs(events: DominoEvent[]): number {
  let ms = 0;
  for (const e of events) {
    if (e.t === "play") ms += TIMING.PLAY_SETTLE_MS;
    else if (e.t === "draw") ms += TIMING.DRAW_SETTLE_MS * Math.min(e.n, 6);
    else if (e.t === "deal") ms += TIMING.INTRO_MS;
  }
  return ms;
}

export interface DominoControllerOptions {
  rng?: Rng;
  /** Called after every state change (player action or automatic). */
  onChange?: (state: DominoState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides every automatic wait: only for end to end tests; 1 in production. */
  speed?: number;
}

export class DominoController {
  state: DominoState;
  private readonly rng: Rng;
  private readonly onChange?: (state: DominoState) => void;
  private readonly onKick?: (playerId: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: DominoState = createLobby(), opts: DominoControllerOptions = {}) {
    this.state = initial;
    this.rng = opts.rng ?? Math.random;
    this.onChange = opts.onChange;
    this.onKick = opts.onKick;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    // Waking up starts the current wait over (full bot think, full pass pause, full reveal).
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

  /** Removes from the room (lobby) or marks as disconnected (match running). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId), 0);
  }

  dispatch(actorId: string, message: DominoClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const notHost: Result = { ok: false, error: "not_host" };
    let result: Result;

    switch (message.type) {
      case "join": {
        // A finished room left empty: whoever arrives later starts over in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => !p.bot && p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl });
        break;
      }
      case "add_bot":
        result = isHost ? addBot(s, message.level) : notHost;
        break;
      case "remove_bot": {
        const bot = s.players.find((p) => p.id === message.botId && p.bot);
        if (!isHost) result = notHost;
        else if (s.phase !== "lobby") result = { ok: false, error: "not_in_lobby" };
        else if (!bot) result = { ok: false, error: "not_a_bot" };
        else result = { ok: true, state: removePlayer(s, bot.id) };
        break;
      }
      case "set_bot_level":
        result = isHost ? setBotLevel(s, message.botId, message.level) : notHost;
        break;
      case "set_target":
        result = isHost ? setTarget(s, Number(message.target)) : notHost;
        break;
      case "swap_seats":
        result = !isHost ? notHost : typeof message.a !== "string" || typeof message.b !== "string" ? { ok: false, error: "not_in_room" } : swapSeats(s, message.a, message.b);
        break;
      case "kick": {
        const target = s.players.find((p) => p.id === message.playerId && !p.bot);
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
        else result = startGame(s, this.rng);
        break;
      case "play":
        if (!Number.isInteger(message.tile)) result = { ok: false, error: "not_in_hand" };
        else if (message.side !== undefined && message.side !== "left" && message.side !== "right") result = { ok: false, error: "bad_side" };
        else result = playTile(s, actorId, message.tile, message.side);
        break;
      case "draw":
        result = drawTiles(s, actorId);
        break;
      case "pass":
        result = passTurn(s, actorId);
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

    if (result.ok) this.commit(result.state, settleMs(result.state.eventSeq !== s.eventSeq ? result.state.events : []));
    return result;
  }

  private commit(next: DominoState, settle: number) {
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

  // Every state change cancels the previous timer and schedules the next automatic action;
  // `settle` gives the animation of what just happened time to finish.
  private reschedule(settle: number) {
    this.cancelTimer();
    if (this.paused) return;
    const auto = nextAutoAction(this.state, this.rng);
    if (!auto) return;
    this.timer = this.setTimer(() => {
      this.timer = null;
      this.run(auto);
    }, (settle + auto.delayMs) / this.speed);
  }

  private run(auto: AutoAction) {
    if (auto.message.type === "next_hand") {
      const r = nextHand(this.state, this.rng);
      if (r.ok) this.commit(r.state, settleMs(r.state.events));
      return;
    }
    this.dispatch(auto.actorId, auto.message);
  }
}
