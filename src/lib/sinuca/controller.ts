// Controller of a Sinuca room: waits for the balls to stop, then for whoever plays (or the bot, or the clock).

import { SeatController } from "@/lib/roomkit/controller";
import { type Seat, fail } from "@/lib/roomkit/seats";
import { chooseShot } from "./bot";
import { MAX_PLAYERS, MIN_PLAYERS, type SinucaClientMessage, type SinucaPlayer, type SinucaState, TIMING, loseTurn, newPlayer, returnToLobby, shoot, startGame, swapPairs } from "./engine";

export class SinucaController extends SeatController<SinucaPlayer, SinucaState, SinucaClientMessage> {
  protected readonly seats = { min: MIN_PLAYERS, max: MAX_PLAYERS, botNames: ["Robô Taco", "Robô Giz", "Robô Caçapa"] };

  protected newPlayer(seat: Seat) {
    return newPlayer(seat);
  }
  protected start(state: SinucaState) {
    return startGame(state, this.rng, this.clock());
  }
  protected toLobby(state: SinucaState) {
    return returnToLobby(state);
  }
  protected refreshed(state: SinucaState): SinucaState {
    return state.phase === "playing" ? { ...state, deadline: this.clock() + TIMING.AIM_MS } : state;
  }

  protected play(id: string, m: SinucaClientMessage) {
    if (m.type === "swap_pairs") return this.state.hostId === id ? swapPairs(this.state) : fail("not_host");
    if (m.type === "shot") return shoot(this.state, id, m, this.clock());
    return fail("unknown_message");
  }

  protected schedule() {
    const s = this.state;
    const now = this.clock();
    const p = s.players[s.turn];
    const rest = Math.max(0, s.busyUntil - now);
    if (p.bot) {
      const level = p.bot;
      return this.after(rest + TIMING.BOT_MIN_MS + this.rng() * (TIMING.BOT_MAX_MS - TIMING.BOT_MIN_MS), () => {
        const at = Math.max(this.clock(), this.state.busyUntil);
        const r = shoot(this.state, p.id, { ...chooseShot(this.state, level, this.rng), no: this.state.shotNo }, at);
        return r.ok ? r : loseTurn(this.state, at);
      });
    }
    const left = Math.max(0, s.deadline - now);
    this.after(p.connected ? left : Math.min(left, rest + TIMING.DISCONNECTED_MS), () => loseTurn(this.state, this.clock()));
  }
}
