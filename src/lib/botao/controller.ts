// Controller of a Futebol de Botão room: waits for the table to stop, then for whoever plays (or the bot, or the clock).

import { SeatController } from "@/lib/roomkit/controller";
import { Seat, fail } from "@/lib/roomkit/seats";
import { chooseFlick } from "./bot";
import { BotaoClientMessage, BotaoPlayer, BotaoState, MAX_PLAYERS, MIN_PLAYERS, TIMING, flick, newPlayer, playerOfSide, returnToLobby, setTarget, skipTurn, startGame } from "./engine";

export class BotaoController extends SeatController<BotaoPlayer, BotaoState, BotaoClientMessage> {
  protected readonly seats = { min: MIN_PLAYERS, max: MAX_PLAYERS, botNames: ["Robô Palheta"] };

  protected newPlayer(seat: Seat) {
    return newPlayer(seat);
  }
  protected start(state: BotaoState) {
    return startGame(state, this.rng, this.clock());
  }
  protected toLobby(state: BotaoState) {
    return returnToLobby(state);
  }
  protected refreshed(state: BotaoState): BotaoState {
    return state.phase === "playing" ? { ...state, deadline: this.clock() + TIMING.AIM_MS } : state;
  }

  protected play(id: string, m: BotaoClientMessage) {
    if (m.type === "set_target") return this.state.hostId === id ? setTarget(this.state, m.goals) : fail("not_host");
    if (m.type === "flick") return flick(this.state, id, m.button, m.vx, m.vy, this.clock());
    return fail("unknown_message");
  }

  protected schedule() {
    const s = this.state;
    const now = this.clock();
    const p = playerOfSide(s, s.turn)!;
    const rest = Math.max(0, s.busyUntil - now);
    if (p.bot) {
      const level = p.bot;
      return this.after(rest + TIMING.BOT_MIN_MS + this.rng() * (TIMING.BOT_MAX_MS - TIMING.BOT_MIN_MS), () => {
        const shot = chooseFlick(this.state.table, this.state.turn, this.state.touches, level, this.rng);
        return flick(this.state, p.id, shot.button, shot.vx, shot.vy, Math.max(this.clock(), this.state.busyUntil));
      });
    }
    const left = Math.max(0, s.deadline - now);
    this.after(p.connected ? left : Math.min(left, rest + TIMING.DISCONNECTED_MS), () => skipTurn(this.state, this.clock()));
  }
}
