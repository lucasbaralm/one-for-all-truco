import { REACTION_EMOJIS } from "../src/lib/party-codes";
import { DominoController } from "../src/lib/domino/controller";
import { DominoState, createLobby, toView } from "../src/lib/domino/engine";
import { sideName } from "../src/lib/domino/labels";
import type { DominoServerMessage } from "../src/lib/domino/protocol";
import { ControllerHooks, GameRoom, RoomController } from "./game-room";

// Dominoes room server (binding "Domino" in wrangler.jsonc). The server shuffles, checks every
// move, plays for the bots and KEEPS the hands: each player gets a message of their own
// (perViewer) with their own tiles; the other hands and the boneyard never leave this place
// until the end of a hand reveals them. Auth, rooms, reconnection and history come from
// GameRoom (party/game-room.ts).

export default class DominoRoom extends GameRoom<DominoState> {
  protected createController(hooks: ControllerHooks<DominoState>): RoomController<DominoState> {
    const env = this.room.env as unknown as { DOMINO_SPEED?: string };
    return new DominoController(createLobby(), {
      ...hooks,
      // Only the end to end test sets DOMINO_SPEED (wrangler dev --var DOMINO_SPEED:8).
      speed: Number(env.DOMINO_SPEED) || 1,
    });
  }

  protected perViewer() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected stateMessage(state: DominoState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer) } satisfies DominoServerMessage);
  }

  protected isLobby(state: DominoState) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: DominoState) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: DominoState, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: DominoState): DominoState {
    return { ...state, players: state.players.map((p) => (p.bot ? p : { ...p, connected: false })) };
  }

  protected historyPrefix() {
    return "DOMINO:";
  }

  protected historyRow(state: DominoState) {
    if (!state.standings || state.winnerSide === null) return null;
    const winners = sideName(state.players, state.winnerSide);
    return {
      // With 4 players the partnership wins: "Dupla Ana e Bia venceu!" in the history.
      winner_name: state.players.length === 4 ? `Dupla ${winners}` : winners,
      // score = points of the player's side (the partnership with 4 players)
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.sidePoints })),
    };
  }
}
