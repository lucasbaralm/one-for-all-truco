import { REACTION_EMOJIS } from "../src/lib/party-codes";
import { ForcaController } from "../src/lib/forca/controller";
import { FORCA_VERSION, ForcaState, createLobby, toView } from "../src/lib/forca/engine";
import type { ForcaServerMessage } from "../src/lib/forca/protocol";
import { ControllerHooks, GameRoom, RoomController } from "./game-room";

// Forca (hangman) room server ("Forca" binding in wrangler.jsonc). Whoever picks the round's word
// types it here, and the server HOLDS the secret: each person receives a message of their own
// (perViewer) and the word only goes to the chooser; the others see what has been revealed, and
// everyone sees the full word when the round ends. The turn and the deadline use the server clock
// (`now` goes along with the state, as in Dobble).
// Authentication, rooms, reconnection and history come from GameRoom (party/game-room.ts).

export default class ForcaRoom extends GameRoom<ForcaState> {
  protected createController(hooks: ControllerHooks<ForcaState>): RoomController<ForcaState> {
    const env = this.room.env as unknown as { FORCA_SPEED?: string };
    return new ForcaController(createLobby(), {
      ...hooks,
      // Only the end-to-end test defines FORCA_SPEED (wrangler dev --var FORCA_SPEED:8).
      speed: Number(env.FORCA_SPEED) || 1,
    });
  }

  protected perViewer() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected stateMessage(state: ForcaState, viewer: string | null) {
    const clock = (this.controller as ForcaController).clock();
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: clock } satisfies ForcaServerMessage);
  }

  protected isLobby(state: ForcaState) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: ForcaState) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: ForcaState, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: ForcaState): ForcaState {
    // Room saved by an old version of Forca (drawn word, bots...): incompatible format, goes back to the lobby.
    if (state.version !== FORCA_VERSION) return createLobby();
    return { ...state, players: state.players.map((p) => ({ ...p, connected: false })) };
  }

  protected historyPrefix() {
    return "FORCA:";
  }

  protected historyRow(state: ForcaState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.score })),
    };
  }
}
