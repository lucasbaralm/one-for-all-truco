// Controller of a Monopoly / Banco Imobiliário room: holds the MonoState, applies the players'
// actions (with permissions) and drives what happens on its own: bots playing, a bot answering
// auctions and trades, and a bot playing for whoever dropped the connection. Runs on the room server (party/monopoly.ts).
//
// It is turn-based like Uno (one automatic action at a time), with two particularities: the auction and the trade
// wait for answers from people who are NOT the person whose turn it is, so the "next to act" is not always
// the current player.

import { chooseBotAction, decideTrade } from "./bot";
import { SQUARE_COUNT } from "./editions";
import {
  BotLevel,
  MonoEvent,
  MonoState,
  Result,
  acceptTrade,
  addBot,
  build,
  buyProperty,
  canStart,
  cancelTrade,
  closeIfNoHumans,
  createLobby,
  currentPlayer,
  declareBankruptcy,
  declineProperty,
  declineTrade,
  endTurn,
  forfeit,
  joinLobby,
  mortgage,
  passBid,
  payBail,
  payDebt,
  placeBid,
  proposeTrade,
  removePlayer,
  returnToLobby,
  roll,
  sellBuilding,
  setBotLevel,
  setPlayerConnected,
  setSettings,
  spendJailCard,
  startGame,
  unmortgage,
} from "./engine";
import type { MonoClientMessage } from "./protocol";
import { TIMING } from "./timing";

type Rng = () => number;

export interface AutoAction {
  delayMs: number;
  actorId: string;
  message: MonoClientMessage;
}

const between = (rng: Rng, min: number, max: number) => min + rng() * (max - min);
const think = (rng: Rng) => between(rng, TIMING.BOT_THINK_MIN_MS, TIMING.BOT_THINK_MAX_MS);
const isLevel = (x: unknown): x is BotLevel => x === "easy" || x === "medium" || x === "hard";

/** The automatic move of whoever is awaited for an answer (auction, trade) or whose turn it is (bot or disconnected human); null = waits for a human. */
export function nextAutoAction(state: MonoState, rng: Rng = Math.random): AutoAction | null {
  if (state.phase !== "playing") return null;

  // Auction: the bot whose turn it is to bid decides; whoever dropped the connection passes.
  if (state.step === "auction" && state.auction) {
    const bidder = state.players.find((p) => p.id === state.auction!.bidder);
    if (!bidder) return null;
    if (bidder.bot) return { delayMs: think(rng), actorId: bidder.id, message: chooseBotAction(state, bidder.id, bidder.bot, rng) };
    if (!bidder.connected) return { delayMs: TIMING.DISCONNECTED_MS, actorId: bidder.id, message: { type: "pass_bid" } };
    return null;
  }

  // A pending trade locks the turn: the bot recipient answers; a dropped human declines; if the proposer dropped, it cancels.
  if (state.trade) {
    const from = state.players.find((p) => p.id === state.trade!.from);
    const to = state.players.find((p) => p.id === state.trade!.to);
    if (to?.bot) {
      return { delayMs: think(rng), actorId: to.id, message: decideTrade(state, to.id, to.bot) === "accept" ? { type: "accept_trade" } : { type: "decline_trade" } };
    }
    if (to && !to.connected) return { delayMs: TIMING.DISCONNECTED_MS, actorId: to.id, message: { type: "decline_trade" } };
    if (from && !from.bot && !from.connected) return { delayMs: TIMING.DISCONNECTED_MS, actorId: from.id, message: { type: "cancel_trade" } };
    return null;
  }

  const player = currentPlayer(state);
  if (!player) return null;
  if (player.bot) {
    const message = chooseBotAction(state, player.id, player.bot, rng);
    return { delayMs: message.type === "roll" ? TIMING.BOT_ROLL_MS : think(rng), actorId: player.id, message };
  }
  if (!player.connected) {
    return { delayMs: TIMING.DISCONNECTED_MS, actorId: player.id, message: chooseBotAction(state, player.id, "medium", rng) };
  }
  return null;
}

/** How long the animation of the last action takes on screen (the game only continues after): dice, piece walking, card read. */
export function settleMs(events: MonoEvent[]): number {
  let ms = 0;
  for (const e of events) {
    if (e.t === "roll") ms += TIMING.DICE_MS;
    else if (e.t === "card") ms += TIMING.CARD_MS;
    else if (e.t === "move") {
      // Moving forward up to 12 squares the piece walks through each one; a jump (card, jail) or going back weighs only 3 steps.
      const steps = (e.to - e.from + SQUARE_COUNT) % SQUARE_COUNT;
      ms += TIMING.STEP_MS * (steps <= 12 ? steps : 3);
    }
  }
  return ms;
}

export interface MonoControllerOptions {
  rng?: Rng;
  /** Called after every state change (player or automatic action). */
  onChange?: (state: MonoState) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides every automatic wait, only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export class MonoController {
  state: MonoState;
  private readonly rng: Rng;
  private readonly onChange?: (state: MonoState) => void;
  private readonly onKick?: (playerId: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly speed: number;
  private timers: unknown[] = [];
  private paused = false;

  constructor(initial: MonoState = createLobby("monopoly"), opts: MonoControllerOptions = {}) {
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
    this.reschedule(0);
  }

  /** Resumes after loading a saved state. */
  resume() {
    this.reschedule(0);
  }

  dispose() {
    this.clearTimers();
  }

  setConnected(playerId: string, connected: boolean) {
    const next = setPlayerConnected(this.state, playerId, connected);
    if (next !== this.state) this.commit(next, 0);
  }

  /** Removes from the room (lobby) or marks as disconnected (running match). */
  leave(playerId: string) {
    this.commit(removePlayer(this.state, playerId), 0);
  }

  dispatch(actorId: string, message: MonoClientMessage): Result {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const notHost: Result = { ok: false, error: "not_host" };
    let result: Result;
    let intro = 0;

    switch (message.type) {
      case "join": {
        // A room that already ended and stayed empty: whoever arrives later restarts in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => !p.bot && p.connected);
        result = joinLobby(stale ? returnToLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl });
        break;
      }
      case "add_bot":
        if (!isHost) result = notHost;
        else if (!isLevel(message.level)) result = { ok: false, error: "bad_level" };
        else result = addBot(s, message.level);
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
        if (!isHost) result = notHost;
        else if (!isLevel(message.level)) result = { ok: false, error: "bad_level" };
        else result = setBotLevel(s, message.botId, message.level);
        break;
      case "kick": {
        const target = s.players.find((p) => p.id === message.playerId && !p.bot);
        if (!isHost) result = notHost;
        else if (!target || target.id === actorId) result = { ok: false, error: "not_in_room" };
        else {
          // In the lobby the person leaves the room; in the middle of a match they quit (lose everything to the bank).
          if (s.phase === "playing" && !target.bankrupt) result = forfeit(s, target.id);
          else result = { ok: true, state: removePlayer(s, target.id) };
          if (result.ok) this.onKick?.(target.id);
        }
        break;
      }
      case "leave":
        result = { ok: true, state: removePlayer(s, actorId) };
        break;
      case "set_limit":
        result = isHost ? setSettings(s, { limit: message.limit }) : notHost;
        break;
      case "start":
        if (!isHost) result = notHost;
        else if (!canStart(s)) result = { ok: false, error: s.phase === "lobby" ? "not_enough_players" : "not_in_lobby" };
        else {
          result = startGame(s, this.rng);
          intro = TIMING.INTRO_MS;
        }
        break;
      case "roll":
        result = roll(s, actorId, this.rng);
        break;
      case "pay_bail":
        result = payBail(s, actorId);
        break;
      case "use_card":
        result = spendJailCard(s, actorId);
        break;
      case "buy":
        result = buyProperty(s, actorId);
        break;
      case "decline":
        result = declineProperty(s, actorId);
        break;
      case "end_turn":
        result = endTurn(s, actorId);
        break;
      case "bid":
        result = placeBid(s, actorId, message.amount);
        break;
      case "pass_bid":
        result = passBid(s, actorId);
        break;
      case "build":
        result = build(s, actorId, message.sq);
        break;
      case "sell":
        result = sellBuilding(s, actorId, message.sq);
        break;
      case "mortgage":
        result = mortgage(s, actorId, message.sq);
        break;
      case "unmortgage":
        result = unmortgage(s, actorId, message.sq);
        break;
      case "propose_trade":
        result = proposeTrade(s, actorId, { to: message.to, give: message.give, take: message.take });
        break;
      case "accept_trade":
        result = acceptTrade(s, actorId);
        break;
      case "decline_trade":
        result = declineTrade(s, actorId);
        break;
      case "cancel_trade":
        result = cancelTrade(s, actorId);
        break;
      case "pay_debt":
        result = payDebt(s, actorId, this.rng);
        break;
      case "bankrupt":
        result = declareBankruptcy(s, actorId);
        break;
      case "resign":
        result = forfeit(s, actorId);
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

    if (result.ok) this.commit(result.state, intro || settleMs(result.state.events));
    return result;
  }

  private commit(next: MonoState, settle: number) {
    // only bots remain (the humans went bankrupt/quit): the match ends by net worth, without running forever
    next = closeIfNoHumans(next) ?? next;
    this.state = next;
    this.onChange?.(next);
    this.reschedule(settle);
  }

  private clearTimers() {
    for (const t of this.timers) this.clearTimer(t);
    this.timers = [];
  }

  private after(ms: number, fn: () => void) {
    this.timers.push(this.setTimer(fn, ms / this.speed));
  }

  // Every state change cancels what was scheduled and schedules again: the next automatic move.
  // `settle` gives time for the animation (dice, piece walking, card on screen) of the action that just happened.
  private reschedule(settle: number) {
    this.clearTimers();
    if (this.paused) return;
    const auto = nextAutoAction(this.state, this.rng);
    if (auto) this.after(settle + auto.delayMs, () => this.dispatch(auto.actorId, auto.message));
  }
}
