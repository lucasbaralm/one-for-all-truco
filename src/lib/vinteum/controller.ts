// Controller of a 21 room: bets and hands happen at the same time for everybody; when the time ends, whoever is missing
// makes the smallest bet or stops with what they have.

import { SeatController } from "@/lib/roomkit/controller";
import { Seat, fail } from "@/lib/roomkit/seats";
import {
  MAX_PLAYERS,
  MIN_BET,
  MIN_PLAYERS,
  TIMING,
  VinteumClientMessage,
  VinteumPlayer,
  VinteumResult,
  VinteumState,
  botBet,
  botMove,
  double,
  hit,
  newPlayer,
  nextRound,
  placeBet,
  returnToLobby,
  setRounds,
  stand,
  startGame,
  waitingFor,
} from "./engine";

export class VinteumController extends SeatController<VinteumPlayer, VinteumState, VinteumClientMessage> {
  protected readonly seats = { min: MIN_PLAYERS, max: MAX_PLAYERS, botNames: ["Robô Ás", "Robô Valete", "Robô Ouros", "Robô Rei", "Robô Paus"] };
  /** When each person's automatic move is due: kept while the others play (they all play at the same time). */
  private due = new Map<string, number>();

  protected newPlayer(seat: Seat) {
    return newPlayer(seat);
  }
  protected start(state: VinteumState) {
    return startGame(state, this.clock());
  }
  protected toLobby(state: VinteumState) {
    return returnToLobby(state);
  }
  protected refreshed(state: VinteumState): VinteumState {
    const ms = state.phase === "betting" ? TIMING.BET_MS : state.phase === "playing" ? TIMING.PLAY_MS : 0;
    return ms > 0 ? { ...state, deadline: this.clock() + ms } : state;
  }

  protected play(id: string, m: VinteumClientMessage): VinteumResult {
    const s = this.state;
    const now = this.clock();
    if (m.type === "set_rounds") return s.hostId === id ? setRounds(s, m.rounds) : fail("not_host");
    if (m.type === "bet") return placeBet(s, id, m.amount, this.rng, now);
    if (m.type === "hit") return hit(s, id, now);
    if (m.type === "stand") return stand(s, id, now);
    if (m.type === "double") return double(s, id, now);
    return fail("unknown_message");
  }

  /** The way out for whoever is not there: the smallest bet, or stop. */
  private give(p: VinteumPlayer): VinteumResult {
    return this.state.phase === "betting" ? placeBet(this.state, p.id, Math.min(MIN_BET, p.chips), this.rng, this.clock()) : stand(this.state, p.id, this.clock());
  }

  protected schedule(before: VinteumState) {
    const s = this.state;
    const now = this.clock();
    const hurry = s.players.some((p) => !p.bot && p.connected && p.outAt === 0) ? 1 : TIMING.HURRY;
    // The hurry is only on the time to read the results: the house still opens every card.
    if (s.phase === "result") return this.after(Math.max(0, s.deadline - now - TIMING.RESULT_MS * (1 - hurry)), () => nextRound(this.state, this.clock()));
    if (s.phase !== before.phase || s.round !== before.round) this.due.clear();
    for (const p of waitingFor(s)) {
      const cardsBefore = before.players.find((x) => x.id === p.id)?.cards.length;
      if (!p.bot && p.connected) {
        this.due.delete(p.id);
        continue;
      }
      let at = this.due.get(p.id);
      if (at === undefined || cardsBefore !== p.cards.length) {
        at = now + (p.bot ? (TIMING.BOT_MIN_MS + this.rng() * (TIMING.BOT_MAX_MS - TIMING.BOT_MIN_MS)) * hurry : TIMING.DISCONNECTED_MS);
        this.due.set(p.id, at);
      }
      this.after(at - now, () => {
        const me = this.state.players.find((x) => x.id === p.id)!;
        if (!me.bot) return this.give(me);
        return this.play(me.id, this.state.phase === "betting" ? { type: "bet", amount: botBet(me, this.rng) } : { type: botMove(this.state, me, this.rng) });
      });
    }
    const [first] = waitingFor(s);
    // Time is up: one by one (each one changes the state and comes back here with no time left).
    if (first) this.after(s.deadline - now, () => this.give(waitingFor(this.state)[0]));
  }
}
