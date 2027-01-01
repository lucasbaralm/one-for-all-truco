import { MemoriaController } from "../src/lib/memoria/controller";
import { createLobby, toView, type MemoriaState } from "../src/lib/memoria/engine";
import type { MemoriaServerMessage } from "../src/lib/memoria/protocol";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Memoria room server ("Memoria" binding in wrangler.jsonc). Rules and timers are in src/lib/memoria; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class MemoriaRoom extends SeatRoom<MemoriaState> {
  protected createController(hooks: ControllerHooks<MemoriaState>): RoomController<MemoriaState> {
    return new MemoriaController(createLobby(), { ...hooks, speed: this.speed("MEMORIA_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: MemoriaState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies MemoriaServerMessage);
  }

  protected historyPrefix() {
    return "MEMORIA:";
  }

  protected historyRow(state: MemoriaState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // score = pairs
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.pairs })),
    };
  }
}
