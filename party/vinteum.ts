import { VinteumController } from "../src/lib/vinteum/controller";
import { createLobby, toView, type VinteumState, type VinteumServerMessage } from "../src/lib/vinteum/engine";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Vinteum room server ("Vinteum" binding in wrangler.jsonc). Rules and timers are in src/lib/vinteum; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class VinteumRoom extends SeatRoom<VinteumState> {
  protected createController(hooks: ControllerHooks<VinteumState>): RoomController<VinteumState> {
    return new VinteumController(createLobby(), { ...hooks, speed: this.speed("VINTEUM_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: VinteumState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies VinteumServerMessage);
  }

  protected historyPrefix() {
    return "VINTEUM:";
  }

  protected historyRow(state: VinteumState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // score = chips at the end
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.chips })),
    };
  }
}
