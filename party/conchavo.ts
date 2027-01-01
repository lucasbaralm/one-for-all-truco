import { ConchavoController } from "../src/lib/conchavo/controller";
import { createLobby, toView, type ConchavoState } from "../src/lib/conchavo/engine";
import type { ConchavoServerMessage } from "../src/lib/conchavo/protocol";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Conchavo room server ("Conchavo" binding in wrangler.jsonc). Rules and timers are in src/lib/conchavo; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class ConchavoRoom extends SeatRoom<ConchavoState> {
  protected createController(hooks: ControllerHooks<ConchavoState>): RoomController<ConchavoState> {
    return new ConchavoController(createLobby(), { ...hooks, speed: this.speed("CONCHAVO_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: ConchavoState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies ConchavoServerMessage);
  }

  protected historyPrefix() {
    return "CONCHAVO:";
  }

  protected historyRow(state: ConchavoState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // score = the place in the match (1 = the winner)
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.place })),
    };
  }
}
