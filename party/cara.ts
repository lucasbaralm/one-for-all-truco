import { REACTION_EMOJIS } from "../src/lib/party-codes";
import { CaraController } from "../src/lib/cara/controller";
import { CARA_VERSION, CaraState, createLobby, isBotId, toView } from "../src/lib/cara/engine";
import type { CaraServerMessage } from "../src/lib/cara/protocol";
import { ControllerHooks, GameRoom, RoomController } from "./game-room";

// Cara a Cara room server (binding "Cara" in wrangler.jsonc). Each player's secret character and the cards they
// flipped down are SECRET: each connection gets a message of its own (perViewer) with only its own secret and flips;
// for the other player, only how many cards are still standing. Both characters go to everyone when the round ends.
// Authentication, rooms, reconnection and history come from GameRoom (party/game-room.ts).

export default class CaraRoom extends GameRoom<CaraState> {
  protected createController(hooks: ControllerHooks<CaraState>): RoomController<CaraState> {
    const env = this.room.env as unknown as { CARA_SPEED?: string };
    return new CaraController(createLobby(), {
      ...hooks,
      // Only the end to end test sets CARA_SPEED (wrangler dev --var CARA_SPEED:8).
      speed: Number(env.CARA_SPEED) || 1,
    });
  }

  protected perViewer() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected stateMessage(state: CaraState, viewer: string | null) {
    const clock = (this.controller as CaraController).clock();
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: clock } satisfies CaraServerMessage);
  }

  protected isLobby(state: CaraState) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: CaraState) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: CaraState, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: CaraState): CaraState {
    // A room saved in another shape (an older version): incompatible, back to the lobby instead of crashing.
    if (!state || state.version !== CARA_VERSION || !Array.isArray(state.players)) return createLobby();
    // awaySince null = "gone since the restart": the walkover window only starts once someone is back (setPaused).
    // the test bot has no connection to lose: it stays seated and keeps playing
    return { ...state, players: state.players.map((p) => (isBotId(p.id) ? p : { ...p, connected: false, awaySince: null })) };
  }

  protected historyPrefix() {
    return "CARA:";
  }

  protected historyRow(state: CaraState) {
    if (!state.standings || !state.winnerId) return null;
    // a match against the test bot is only a test: it stays out of the history
    if (state.players.some((p) => isBotId(p.id))) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // `score` = rounds won (the history shows "<name> (N rodadas)").
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.wins })),
    };
  }
}
