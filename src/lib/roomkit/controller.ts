// Base of the controllers of the newer games (Campo Minado, 21, Futebol de Botão): seats, host permissions, the pause of
// an empty room, the "game" clock and the timers. A game brings its rules and says what to schedule after each change.

import { Seat, SeatMessage, SeatResult, Seated, addBotSeat, fail, joinSeat, leaveSeat, setBotSeatLevel, setConnected } from "./seats";

export interface SeatControllerOptions<S> {
  rng?: () => number;
  /** Clock in ms (default: Date.now). Tests inject a manual clock. */
  now?: () => number;
  /** Called after every state change (player or automatic action). */
  onChange?: (state: S) => void;
  /** Called when the host kicks someone (the server closes their connection). */
  onKick?: (playerId: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Divides all waits, only for end-to-end tests; in production it is 1. */
  speed?: number;
}

export abstract class SeatController<P extends Seat, S extends Seated<P>, M extends { type: string }> {
  state: S;
  protected readonly rng: () => number;
  private readonly opts: SeatControllerOptions<S>;
  private readonly speed: number;
  private timers: unknown[] = [];
  private paused = false;

  constructor(initial: S, opts: SeatControllerOptions<S> = {}) {
    this.state = initial;
    this.opts = opts;
    this.rng = opts.rng ?? Math.random;
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  }

  // ── what each game defines ───────────────────────────────────────────────
  protected abstract readonly seats: { min: number; max: number; botNames: readonly string[] };
  protected abstract newPlayer(seat: Seat): P;
  protected abstract start(state: S): SeatResult<S>;
  protected abstract toLobby(state: S): S;
  /** The game's own messages. */
  protected abstract play(actorId: string, message: M): SeatResult<S>;
  /** Everything that must happen on its own from here (called with the timers already clear). */
  protected abstract schedule(before: S): void;
  /** Whoever comes back to an empty room gets the current phase's time again. */
  protected refreshed(state: S): S {
    return state;
  }

  /** "Game" clock: with speed > 1 time runs faster. */
  clock(): number {
    return (this.opts.now ?? Date.now)() * this.speed;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    const next = paused ? this.state : this.refreshed(this.state);
    if (next !== this.state) this.commit(next);
    else this.reschedule(this.state);
  }

  setConnected(playerId: string, connected: boolean) {
    this.commit(setConnected<P, S>(this.state, playerId, connected));
  }

  leave(playerId: string) {
    this.commit(leaveSeat<P, S>(this.state, playerId));
  }

  dispatch(actorId: string, message: M | SeatMessage): SeatResult<S> {
    const result = this.seatMessage(actorId, message as SeatMessage) ?? this.play(actorId, message as M);
    if (result.ok) this.commit(result.state);
    return result;
  }

  /** null = not a message about seats. */
  private seatMessage(actorId: string, message: SeatMessage): SeatResult<S> | null {
    const s = this.state;
    const isHost = s.hostId === actorId;
    const { min, max, botNames } = this.seats;
    switch (message.type) {
      case "join": {
        // Room that already ended and became empty: whoever arrives later starts over in the lobby.
        const stale = s.phase === "game_over" && !s.players.some((p) => p.id === actorId) && !s.players.some((p) => !p.bot && p.connected);
        return joinSeat<P, S>(stale ? this.toLobby(s) : s, { id: actorId, name: message.name, avatarUrl: message.avatarUrl }, max, (seat) => this.newPlayer(seat));
      }
      case "add_bot":
        return isHost ? addBotSeat<P, S>(s, message.level, max, botNames, (seat) => this.newPlayer(seat)) : fail("not_host");
      case "set_bot_level":
        return isHost ? setBotSeatLevel<P, S>(s, message.botId, message.level) : fail("not_host");
      case "remove_bot":
        if (!isHost) return fail("not_host");
        if (s.phase !== "lobby") return fail("not_in_lobby");
        return s.players.some((p) => p.id === message.botId && p.bot) ? { ok: true, state: leaveSeat<P, S>(s, message.botId) } : fail("not_a_bot");
      case "kick": {
        if (!isHost) return fail("not_host");
        const target = s.players.find((p) => p.id === message.playerId && !p.bot);
        if (!target || target.id === actorId) return fail("not_in_room");
        const state = leaveSeat<P, S>(s, target.id);
        this.opts.onKick?.(target.id);
        return { ok: true, state };
      }
      case "leave":
        return { ok: true, state: leaveSeat<P, S>(s, actorId) };
      case "start":
        if (!isHost) return fail("not_host");
        if (s.phase !== "lobby") return fail("not_in_lobby");
        return s.players.length >= min ? this.start(s) : fail("not_enough_players");
      case "rematch":
        return s.phase === "game_over" && s.players.some((p) => p.id === actorId) ? { ok: true, state: this.toLobby(s) } : fail("not_game_over");
      case "emoji":
        // ephemeral: the server relays it, the game does not change
        return { ok: true, state: s };
      default:
        return null;
    }
  }

  protected commit(next: S) {
    const before = this.state;
    if (next === before) return;
    this.state = next;
    this.opts.onChange?.(next);
    this.reschedule(before);
  }

  /** Runs `fn` later, unless something changes before. A result that is ok becomes the new state. */
  protected after(ms: number, fn: () => SeatResult<S>) {
    const set = this.opts.setTimer ?? ((f: () => void, t: number) => setTimeout(f, t));
    this.timers.push(
      set(() => {
        const r = fn();
        if (r.ok) this.commit(r.state);
      }, Math.max(0, ms) / this.speed)
    );
  }

  private reschedule(before: S) {
    const clear = this.opts.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
    for (const t of this.timers) clear(t);
    this.timers = [];
    if (!this.paused && this.state.phase !== "lobby" && this.state.phase !== "game_over") this.schedule(before);
  }
}
