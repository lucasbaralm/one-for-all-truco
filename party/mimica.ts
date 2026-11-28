import { REACTION_EMOJIS } from "../src/lib/party-codes";
import { MimicaController } from "../src/lib/mimica/controller";
import { MIMICA_VERSION, MimicaState, createLobby, toView } from "../src/lib/mimica/engine";
import type { MimicaServerMessage } from "../src/lib/mimica/protocol";
import { ControllerHooks, GameRoom, RoomController } from "./game-room";

// Mímica (charades) room server ("Mimica" binding in wrangler.jsonc). The card and the chosen song stay ONLY
// here: each person receives a message of their own (perViewer). The card goes to whoever does the mime, the chosen
// song too, and everyone sees the title when the turn ends. The deadline uses the server clock
// (`now` goes along with the state, as in Forca).
// The video call (WebRTC) only passes through here for signaling: GameRoom relays the "rtc" messages between
// those at the table; video and audio go straight from one person to the other.
// Authentication, rooms, reconnection and history come from GameRoom (party/game-room.ts).

export default class MimicaRoom extends GameRoom<MimicaState> {
  protected createController(hooks: ControllerHooks<MimicaState>): RoomController<MimicaState> {
    const env = this.room.env as unknown as { MIMICA_SPEED?: string };
    return new MimicaController(createLobby(), {
      ...hooks,
      // Only the end-to-end test defines MIMICA_SPEED (wrangler dev --var MIMICA_SPEED:8).
      speed: Number(env.MIMICA_SPEED) || 1,
    });
  }

  protected perViewer() {
    return true;
  }

  protected supportsCall() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected stateMessage(state: MimicaState, viewer: string | null) {
    const clock = (this.controller as MimicaController).clock();
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: clock } satisfies MimicaServerMessage);
  }

  protected isLobby(state: MimicaState) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: MimicaState) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: MimicaState, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: MimicaState): MimicaState {
    // Room saved by an old version of Mímica: incompatible format, goes back to the lobby.
    if (state.version !== MIMICA_VERSION) return createLobby();
    return { ...state, players: state.players.map((p) => ({ ...p, connected: false })) };
  }

  protected historyPrefix() {
    return "MIMICA:";
  }

  protected historyRow(state: MimicaState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.score })),
    };
  }
}
