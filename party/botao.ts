import { BotaoController } from "../src/lib/botao/controller";
import { createLobby, type BotaoState, type BotaoServerMessage } from "../src/lib/botao/engine";
import type { ControllerHooks, RoomController } from "./game-room";
import { SeatRoom } from "./seat-room";

// Botao room server ("Botao" binding in wrangler.jsonc). Rules and timers are in src/lib/botao; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

export default class BotaoRoom extends SeatRoom<BotaoState> {
  protected createController(hooks: ControllerHooks<BotaoState>): RoomController<BotaoState> {
    return new BotaoController(createLobby(), { ...hooks, speed: this.speed("BOTAO_SPEED") });
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: BotaoState) {
    return JSON.stringify({ type: "state", state: state, now: this.now() } satisfies BotaoServerMessage);
  }

  protected historyPrefix() {
    return "BOTAO:";
  }

  protected historyRow(state: BotaoState) {
    if (!state.standings) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? "Empate",
      // score = goals
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.goals })),
    };
  }
}
