import { countOf } from "../src/lib/damas/board";
import { DamasController } from "../src/lib/damas/controller";
import { createLobby, toView, type DamasState } from "../src/lib/damas/engine";
import type { DamasServerMessage } from "../src/lib/damas/protocol";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Damas room server ("Damas" binding in wrangler.jsonc). Rules and timers are in src/lib/damas; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class DamasRoom extends SeatRoom<DamasState> {
  protected createController(hooks: ControllerHooks<DamasState>): RoomController<DamasState> {
    return new DamasController(createLobby(), { ...hooks, speed: this.speed("DAMAS_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  /** The wait for a walkover starts over when the room comes back: nobody was here to see the other one leave. */
  protected markHumansDisconnected(state: DamasState): DamasState {
    const next = super.markHumansDisconnected(state);
    const awaySince = this.now();
    return { ...next, players: next.players.map((p) => (p.bot ? p : { ...p, awaySince })) };
  }

  protected stateMessage(state: DamasState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies DamasServerMessage);
  }

  protected historyPrefix() {
    return "DAMAS:";
  }

  protected historyRow(state: DamasState) {
    if (state.phase !== "game_over") return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    // score = pieces left; "Empate" is how the history shows a draw
    return {
      winner_name: winner?.name ?? "Empate",
      players_summary: state.players.map((p) => ({ name: p.name, score: countOf(state.board, p.id === state.whiteId ? "white" : "black") })),
    };
  }
}
