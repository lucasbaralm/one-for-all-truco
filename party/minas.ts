import { MinasController } from "../src/lib/minas/controller";
import { createLobby, toView, type MinasState, type MinasServerMessage } from "../src/lib/minas/engine";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Minas room server ("Minas" binding in wrangler.jsonc). Rules and timers are in src/lib/minas; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class MinasRoom extends SeatRoom<MinasState> {
  protected createController(hooks: ControllerHooks<MinasState>): RoomController<MinasState> {
    return new MinasController(createLobby(), { ...hooks, speed: this.speed("MINAS_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: MinasState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies MinasServerMessage);
  }

  protected historyPrefix() {
    return "MINAS:";
  }

  protected historyRow(state: MinasState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // score = how much of the field was open (percent)
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.percent })),
    };
  }
}
