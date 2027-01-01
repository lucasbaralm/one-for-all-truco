// Controller of a Campo Minado room: everybody plays at the same time, so the only thing that happens on its own is the
// bots opening squares (each at its own pace) and the time limit.

import { SeatController } from "@/lib/roomkit/controller";
import { Seat, fail } from "@/lib/roomkit/seats";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  MinasClientMessage,
  MinasPlayer,
  MinasState,
  TIMING,
  botSquare,
  newPlayer,
  openAround,
  openSquare,
  returnToLobby,
  setField,
  startGame,
  timeUp,
  toggleFlag,
} from "./engine";

export class MinasController extends SeatController<MinasPlayer, MinasState, MinasClientMessage> {
  protected readonly seats = { min: MIN_PLAYERS, max: MAX_PLAYERS, botNames: ["Robô Tatu", "Robô Enxada", "Robô Minhoca", "Robô Toupeira", "Robô Rastelo"] };
  /** When each bot opens its next square: kept across the others' moves, which happen all the time. */
  private nextBot = new Map<string, number>();

  protected newPlayer(seat: Seat) {
    return newPlayer(seat);
  }
  protected start(state: MinasState) {
    this.nextBot.clear();
    return startGame(state, this.rng, this.clock());
  }
  protected toLobby(state: MinasState) {
    return returnToLobby(state);
  }
  protected refreshed(state: MinasState) {
    // Somebody is back in an empty room: the bots start their pace again instead of playing all at once.
    this.nextBot.clear();
    return state;
  }

  protected play(id: string, m: MinasClientMessage) {
    const now = this.clock();
    if (m.type === "set_field") return this.state.hostId === id ? setField(this.state, m.field) : fail("not_host");
    if (m.type === "open") return openSquare(this.state, id, m.at, now);
    if (m.type === "flag") return toggleFlag(this.state, id, m.at, now);
    if (m.type === "around") return openAround(this.state, id, m.at, now);
    return fail("unknown_message");
  }

  protected schedule() {
    const s = this.state;
    const now = this.clock();
    for (const p of s.players) {
      if (!p.bot) continue;
      const [min, max, slip] = TIMING.BOT[p.bot];
      const free = Math.max(s.startAt, p.stuckUntil);
      let at = this.nextBot.get(p.id);
      // A move that is already due stays due: somebody clicking all the time must not push it away.
      if (at === undefined || at < free) {
        at = Math.max(now, free) + min + this.rng() * (max - min);
        this.nextBot.set(p.id, at);
      }
      this.after(at - now, () => {
        this.nextBot.delete(p.id);
        const square = botSquare(this.state, p.id, this.rng() < slip, this.rng);
        return square === null ? fail("nothing") : openSquare(this.state, p.id, square, this.clock());
      });
    }
    this.after(s.startAt + TIMING.LIMIT_MS - now, () => timeUp(this.state, this.clock()));
  }
}
