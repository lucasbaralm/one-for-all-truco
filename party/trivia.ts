import { DRAW } from "../src/lib/matchHistory";
import { TriviaController } from "../src/lib/trivia/controller";
import { createLobby, toView, type TriviaServerMessage, type TriviaState } from "../src/lib/trivia/engine";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Trivia room server ("Trivia" binding in wrangler.jsonc). Rules and timers are in src/lib/trivia; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class TriviaRoom extends SeatRoom<TriviaState> {
  protected createController(hooks: ControllerHooks<TriviaState>): RoomController<TriviaState> {
    return new TriviaController(createLobby(), { ...hooks, speed: this.speed("TRIVIA_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: TriviaState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies TriviaServerMessage);
  }

  protected historyPrefix() {
    return "TRIVIA:";
  }

  protected historyRow(state: TriviaState) {
    if (!state.standings) return null;
    const winner = state.standings.find((s) => s.playerId === state.winnerId);
    return {
      winner_name: winner?.name ?? DRAW,
      // score = points
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.score })),
    };
  }
}
