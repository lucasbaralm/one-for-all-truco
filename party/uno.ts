import { REACTION_EMOJIS } from "../src/lib/party-codes";
import { UnoController } from "../src/lib/uno/controller";
import { UnoState, createLobby, toView } from "../src/lib/uno/engine";
import type { UnoServerMessage } from "../src/lib/uno/protocol";
import { ControllerHooks, GameRoom, RoomController } from "./game-room";

// Uno room server ("Uno" binding in wrangler.jsonc). The server shuffles the
// deck, checks each play, plays for the bots and HOLDS the hands: each player
// receives a message of their own (perViewer) with their own hand; the others' hands, and the
// draw pile, never leave here. Authentication, rooms, reconnection and history come from
// GameRoom (party/game-room.ts).

export default class UnoRoom extends GameRoom<UnoState> {
  protected createController(hooks: ControllerHooks<UnoState>): RoomController<UnoState> {
    const env = this.room.env as unknown as { UNO_SPEED?: string };
    return new UnoController(createLobby(), {
      ...hooks,
      // Only the end-to-end test defines UNO_SPEED (wrangler dev --var UNO_SPEED:8).
      speed: Number(env.UNO_SPEED) || 1,
    });
  }

  protected perViewer() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected stateMessage(state: UnoState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer) } satisfies UnoServerMessage);
  }

  protected isLobby(state: UnoState) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: UnoState) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: UnoState, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: UnoState): UnoState {
    return { ...state, players: state.players.map((p) => (p.bot ? p : { ...p, connected: false })) };
  }

  protected historyPrefix() {
    return "UNO:";
  }

  protected historyRow(state: UnoState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // score = cards left in hand (0 = the winner)
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.cards })),
    };
  }
}

