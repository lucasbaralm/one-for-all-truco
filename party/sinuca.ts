import { DRAW } from "../src/lib/matchHistory";
import { SinucaController } from "../src/lib/sinuca/controller";
import { createLobby, nameOfSide, toView, type SinucaServerMessage, type SinucaState } from "../src/lib/sinuca/engine";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Sinuca room server ("Sinuca" binding in wrangler.jsonc). Rules and timers are in src/lib/sinuca; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class SinucaRoom extends SeatRoom<SinucaState> {
  protected createController(hooks: ControllerHooks<SinucaState>): RoomController<SinucaState> {
    return new SinucaController(createLobby(), { ...hooks, speed: this.speed("SINUCA_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: SinucaState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies SinucaServerMessage);
  }

  protected historyPrefix() {
    return "SINUCA:";
  }

  protected historyRow(state: SinucaState) {
    if (!state.standings) return null;
    // Two pairs: "Dupla Ana e Bia venceu!" in the history.
    const winner = state.winnerSide === null ? DRAW : `${state.players.length === 4 ? "Dupla " : ""}${nameOfSide(state.players, state.winnerSide)}`;
    // score = balls pocketed
    return { winner_name: winner, players_summary: state.standings.map((s) => ({ name: s.name, score: s.balls })) };
  }
}
