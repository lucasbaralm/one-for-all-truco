// Controller for a Ludo match: holds the LudoState, applies the players'
// actions (checking permissions) and drives everything that happens "by itself":
// bots rolling/playing, passing the turn when there is no move, playing for whoever
// dropped the connection. It runs both on the room server (party/ludo.ts) and in the
// browser (local mode against bots), with the same timings and the same rules.

import { chooseBotMove } from "./bot";
import {
  LudoState,
  Result,
  addBot,
  canStart,
  changeColor,
  createLobby,
  currentPlayer,
  distinctMoves,
  joinLobby,
  legalMoves,
  movePiece,
  passTurn,
  removePlayer,
  returnToLobby,
  rollDice,
  setBotLevel,
  setPlayerConnected,
  startGame,
} from "./engine";
import type { LudoClientMessage } from "./protocol";
import { TIMING, moveAnimationMs } from "./timing";

type Rng = () => number;

type AutoMessage = { type: "roll" } | { type: "move"; piece: number } | { type: "pass" };

interface AutoAction {
  delayMs: number;
  actorId: string;
  message: AutoMessage;
}

const between = (rng: Rng, min: number, max: number) => min + rng() * (max - min);

/** What the game does by itself next, given the current state (null = waits for a human). */
export function nextAutoAction(state: LudoState, rng: Rng = Math.random): AutoAction | null {
  const player = currentPlayer(state);
  if (!player) return null;

  if (state.phase === "rolling") {
    if (player.bot) {
      return {
        delayMs: between(rng, TIMING.BOT_THINK_MIN_MS, TIMING.BOT_THINK_MAX_MS),
        actorId: player.id,
        message: { type: "roll" },
      };
    }
    if (!player.connected) {
      return { delayMs: TIMING.DISCONNECTED_MS, actorId: player.id, message: { type: "roll" } };
    }
    return null;
  }

  if (state.phase === "moving") {
    const moves = legalMoves(state);
    if (moves.length === 0) {
      return { delayMs: TIMING.PASS_MS, actorId: player.id, message: { type: "pass" } };
    }
    if (player.bot) {
      const piece = chooseBotMove(state, player.bot, rng);
      if (piece === null) return null;
      return {
        delayMs: between(rng, TIMING.BOT_THINK_MIN_MS, TIMING.BOT_THINK_MAX_MS),
        actorId: player.id,
        message: { type: "move", piece },
      };
    }
    if (!player.connected) {
      const piece = chooseBotMove(state, "medium", rng);
      if (piece === null) return null;
      return { delayMs: TIMING.DISCONNECTED_MS, actorId: player.id, message: { type: "move", piece } };
    }
    // Only a move that makes a difference: there is nothing to decide, plays straight away.
    const distinct = distinctMoves(moves);
    if (distinct.length === 1) {
      return { delayMs: TIMING.AUTO_SINGLE_MS, actorId: player.id, message: { type: "move", piece: distinct[0].piece } };
    }
  }
  return null;
}

export interface LudoControllerOptions {
  rng?: Rng;
  /** Called after every state change (player or automatic action). */
  onChange?: (state: LudoState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /**\n   * Divides all automatic waits (bots, passing the turn, animations). Only\n   * for end-to-end tests: a whole match drops from ~15 min to a few minutes.\n   * In production it stays at 1.\n   */
  speed?: number;
}

export class LudoController {
  state: LudoState;
  private readonly rng: Rng;
  private readonly onChange?: (state: LudoState) => void;
  private readonly onKick?: (playerId: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timer: unknown = null;
  private paused = false;

  constructor(initial: LudoState = createLobby(), opts: LudoControllerOptions = {}) {
    this.state = initial;
    this.rng = opts.rng ?? Math.random;
    this.onChange = opts.onChange;
    this.onKick = opts.onKick;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** Pauses/resumes the automatic moves (the server pauses with nobody connected). */
  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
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

  /** Removes from the room (lobby) or marks as disconnected (running match). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId), 0);
  }

  /** Applies a message from an already authenticated player. */
  dispatch(actorId: string, message: LudoClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const notHost: Result = { ok: false, error: "not_host" };

    let result: Result;
    let settleMs = 0;

    switch (message.type) {
      case "join": {
        // A room that already ended and was left empty (no human connected): whoever
        // arrives later restarts in the lobby instead of just watching an old game over.
        const stale =
          s.phase === "game_over" &&
          !s.players.some((p) => p.id === actorId) &&
          !s.players.some((p) => !p.bot && p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, {
          id: actorId,
          name: message.name,
          avatarUrl: message.avatarUrl,
        });
        break;
      }
      case "set_color":
        result = changeColor(s, actorId, message.color);
        break;
      case "add_bot":
        result = isHost ? addBot(s, message.level, message.color) : notHost;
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
        else {
          result = startGame(s, this.rng);
          settleMs = TIMING.INTRO_MS;
        }
        break;
      case "roll": {
        const value = 1 + Math.floor(this.rng() * 6);
        result = rollDice(s, actorId, value);
        settleMs = TIMING.DICE_MS;
        break;
      }
      case "move":
        result = movePiece(s, actorId, message.piece);
        if (result.ok) settleMs = moveAnimationMs(result.state.lastMove);
        break;
      case "rematch":
        if (s.phase !== "game_over" || !s.players.some((p) => p.id === actorId)) {
          result = { ok: false, error: "not_game_over" };
        } else {
          result = { ok: true, state: returnToLobby(s) };
        }
        break;
      case "emoji":
        // ephemeral: the server relays it, the game does not change
        return { ok: true, state: s };
      default:
        result = { ok: false, error: "unknown_message" };
    }

    if (result.ok) this.commit(result.state, settleMs);
    return result;
  }

  private commit(next: LudoState, settleMs: number) {
    this.state = next;
    this.onChange?.(next);
    this.reschedule(settleMs);
  }

  private cancelTimer() {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }

  // Every state change cancels the previous timer and schedules the next automatic
  // action (if any), so a stale pending move never lingers.
  // `settleMs` gives the client time to finish the animation of the action that
  // just happened before the game carries on by itself.
  private reschedule(settleMs: number) {
    this.cancelTimer();
    if (this.paused) return;
    const auto = nextAutoAction(this.state, this.rng);
    if (!auto) return;

    this.timer = this.setTimer(() => {
      this.timer = null;
      this.runAuto(auto);
    }, (settleMs + auto.delayMs) / this.speed);
  }

  private runAuto(auto: AutoAction) {
    const { actorId, message } = auto;
    if (message.type === "pass") {
      const result = passTurn(this.state);
      if (result.ok) this.commit(result.state, 0);
      return;
    }
    this.dispatch(actorId, message);
  }
}
