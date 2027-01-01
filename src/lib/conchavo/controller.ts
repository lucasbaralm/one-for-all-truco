// Controller of a Conchavo room: holds the ConchavoState, applies the players' actions (with permissions) and drives what
// happens on its own: bots acting and answering, the end of each decision's time and whoever dropped. Runs on the room
// server (party/conchavo.ts), with the same "game" clock as Mímica (clock()).
//
// Each decision (stepNo) schedules its timers ONCE: the bots that have to answer think at the same time, and somebody
// letting it go doesn't make the others start thinking again.

import { MUST_SCANDAL } from "./cards";
import { chooseAction, chooseReply, choosesToPay, worstCard } from "./bot";
import {
  BotLevel,
  ConchavoEvent,
  ConchavoState,
  Ctx,
  Result,
  actionsFor,
  addBot,
  answerRansom,
  canStart,
  chooseLoss,
  createLobby,
  declare,
  joinLobby,
  playerOf,
  refreshClock,
  removePlayer,
  reply,
  returnCard,
  returnToLobby,
  setBotLevel,
  setPlayerConnected,
  startGame,
  waitingFor,
} from "./engine";
import type { ConchavoClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

const between = (rng: Rng, min: number, max: number) => min + rng() * (max - min);

/** What the server does for `id` in the current decision. `level` = a bot thinking; null = the plain way out (time is up, or gone). */
export function autoMove(state: ConchavoState, id: string, level: BotLevel | null, rng: Rng): ConchavoClientMessage | null {
  if (!waitingFor(state).includes(id)) return null;
  const { step } = state;
  const hand = playerOf(state, id)!.hand;
  switch (step.k) {
    case "action": {
      if (level) return { type: "act", ...chooseAction(state, id, level, rng) };
      if (playerOf(state, id)!.coins < MUST_SCANDAL) return { type: "act", action: "bico" };
      const { targets } = actionsFor(state, id).find((o) => o.action === "escandalo")!;
      return { type: "act", action: "escandalo", target: targets[Math.floor(rng() * targets.length)] };
    }
    case "react":
    case "block":
      return { type: "reply", step: state.stepNo, reply: level ? chooseReply(state, id, level, rng) : { answer: "pass" } };
    case "lose":
      return { type: "lose", card: level ? worstCard(hand, level, rng) : hand[Math.floor(rng() * hand.length)] };
    case "ransom":
      return { type: "ransom", pay: level ? choosesToPay(level, rng) : true };
    case "swap":
      return { type: "give_back", card: level ? worstCard([...hand, step.drawn], level, rng) : step.drawn };
  }
}

/** How long the table needs to read what just happened before the next bot moves. */
export function settleMs(events: ConchavoEvent[]): number {
  return events.reduce((ms, e) => ms + (e.t === "start" ? TIMING.INTRO_MS : e.t === "doubt" ? TIMING.DOUBT_SETTLE_MS : e.t === "lost" ? TIMING.LOST_SETTLE_MS : 0), 0);
}

export interface ConchavoControllerOptions {
  rng?: Rng;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  /** Called after every state change (player or automatic action). */
  onChange?: (state: ConchavoState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides all waits, only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export class ConchavoController {
  state: ConchavoState;
  private readonly rng: Rng;
  private readonly nowFn: () => number;
  private readonly opts: ConchavoControllerOptions;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timers: unknown[] = [];
  private paused = false;

  constructor(initial: ConchavoState = createLobby(), opts: ConchavoControllerOptions = {}) {
    this.state = initial;
    this.opts = opts;
    this.rng = opts.rng ?? Math.random;
    this.nowFn = opts.now ?? Date.now;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  /** "Game" clock: with speed > 1 time runs faster (each decision's time included). */
  clock(): number {
    return this.nowFn() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) return this.clearTimers();
    const next = refreshClock(this.state, this.clock());
    if (next === this.state) return this.schedule(0);
    this.state = next;
    this.opts.onChange?.(next);
    this.schedule(0);
  }

  setConnected(playerId: string, connected: boolean) {
    this.commit(setPlayerConnected(this.state, playerId, connected));
  }

  /** Removes from the room (lobby) or marks as disconnected (running match). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId));
  }

  dispatch(actorId: string, message: ConchavoClientMessage): Result {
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
      case "act":
        result = declare(s, actorId, message.action, message.target ?? null, ctx);
        break;
      case "reply": {
        const r = message.reply;
        const known = !!r && typeof r === "object" && (r.answer === "pass" || r.answer === "doubt" || r.answer === "block");
        result = known ? reply(s, actorId, message.step, r, ctx) : no("bad_reply");
        break;
      }
      case "lose":
        result = chooseLoss(s, actorId, message.card, ctx);
        break;
      case "ransom":
        result = answerRansom(s, actorId, message.pay === true, ctx);
        break;
      case "give_back":
        result = returnCard(s, actorId, message.card, ctx);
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

  private commit(next: ConchavoState) {
    const before = this.state;
    if (next === before) return;
    this.state = next;
    this.opts.onChange?.(next);
    const samePeople = next.players.every((p, i) => before.players[i]?.id === p.id && before.players[i].connected === p.connected);
    if (next.stepNo !== before.stepNo || next.phase !== before.phase) this.schedule(settleMs(next.events));
    else if (!samePeople) this.schedule(0);
  }

  private clearTimers() {
    for (const t of this.timers) this.clearTimer(t);
    this.timers = [];
  }

  private after(ms: number, fn: () => void) {
    this.timers.push(this.setTimer(fn, Math.max(0, ms) / this.speed));
  }

  private schedule(settle: number) {
    this.clearTimers();
    const s = this.state;
    if (this.paused || s.phase !== "playing") return;
    const mine = s.stepNo;
    const act = (id: string, level: BotLevel | null) => {
      if (this.state.stepNo !== mine) return;
      const move = autoMove(this.state, id, level, this.rng);
      if (move) this.dispatch(id, move);
    };
    // Every person already fell (or left): the bots finish it quickly.
    const hurry = s.players.some((p) => !p.bot && p.connected && p.hand.length > 0) ? 1 : TIMING.HURRY;
    const answering = s.step.k === "react" || s.step.k === "block";
    for (const id of waitingFor(s)) {
      const p = playerOf(s, id)!;
      if (p.bot) {
        const think = answering ? between(this.rng, TIMING.BOT_REPLY_MIN_MS, TIMING.BOT_REPLY_MAX_MS) : between(this.rng, TIMING.BOT_THINK_MIN_MS, TIMING.BOT_THINK_MAX_MS);
        this.after((settle + think) * hurry, () => act(id, p.bot!));
      } else if (!p.connected) this.after(settle + TIMING.DISCONNECTED_MS, () => act(id, null));
    }
    this.after(s.deadline - this.clock(), () => {
      // Time is up: silence means "let it go" (or the plain way out of the decision).
      for (const id of waitingFor(this.state)) act(id, null);
    });
  }
}
