import { MinigolfeController } from "../src/lib/minigolfe/controller";
import { DRAW } from "../src/lib/matchHistory";
import { createLobby, toView, type MinigolfeServerMessage, type MinigolfeState } from "../src/lib/minigolfe/engine";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Minigolfe room server ("Minigolfe" binding in wrangler.jsonc). Rules and timers are in src/lib/minigolfe; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class MinigolfeRoom extends SeatRoom<MinigolfeState> {
  protected createController(hooks: ControllerHooks<MinigolfeState>): RoomController<MinigolfeState> {
    return new MinigolfeController(createLobby(), { ...hooks, speed: this.speed("MINIGOLFE_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: MinigolfeState, viewer: string | null) {
    const now = this.now();
    return JSON.stringify({ type: "state", state: toView(state, viewer, now, this.speed("MINIGOLFE_SPEED")), now } satisfies MinigolfeServerMessage);
  }

  protected historyPrefix() {
    return "MINIGOLFE:";
  }

  protected historyRow(state: MinigolfeState) {
    if (!state.standings) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? DRAW,
      // score = strokes in the whole course (fewer is better)
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.strokes })),
    };
  }
}
