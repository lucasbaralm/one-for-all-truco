import { REACTION_EMOJIS } from "../src/lib/party-codes";
import { AdedonhaController } from "../src/lib/adedonha/controller";
import { ADEDONHA_VERSION, AdedonhaState, createLobby, toView } from "../src/lib/adedonha/engine";
import type { AdedonhaServerMessage } from "../src/lib/adedonha/protocol";
import { ControllerHooks, GameRoom, RoomController } from "./game-room";

// Adedonha (Stop) room server (binding "Adedonha" in wrangler.jsonc). The answers are SECRET while
// people write: each person gets a message of their own (perViewer) with only their own answers and,
// for the others, how many fields they filled. From the review on everybody sees the whole table.
// The countdowns use the server clock (`now` goes along with the state, as in Forca).
// Authentication, rooms, reconnection and history come from GameRoom (party/game-room.ts).

export default class AdedonhaRoom extends GameRoom<AdedonhaState> {
  protected createController(hooks: ControllerHooks<AdedonhaState>): RoomController<AdedonhaState> {
    const env = this.room.env as unknown as { ADEDONHA_SPEED?: string };
    return new AdedonhaController(createLobby(), {
      ...hooks,
      // Only the end to end test sets ADEDONHA_SPEED (wrangler dev --var ADEDONHA_SPEED:8).
      speed: Number(env.ADEDONHA_SPEED) || 1,
    });
  }

  protected perViewer() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected stateMessage(state: AdedonhaState, viewer: string | null) {
    const clock = (this.controller as AdedonhaController).clock();
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: clock } satisfies AdedonhaServerMessage);
  }

  protected isLobby(state: AdedonhaState) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: AdedonhaState) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: AdedonhaState, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: AdedonhaState): AdedonhaState {
    // A room saved in another shape (an older version): incompatible, back to the lobby instead of crashing.
    if (!state || state.version !== ADEDONHA_VERSION || !Array.isArray(state.players) || !state.settings) return createLobby();
    return { ...state, players: state.players.map((p) => ({ ...p, connected: false })) };
  }

  protected historyPrefix() {
    return "ADEDONHA:";
  }

  protected historyRow(state: AdedonhaState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // `score` = total points (the history shows "<name> (N pts)").
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.score })),
    };
  }
}
