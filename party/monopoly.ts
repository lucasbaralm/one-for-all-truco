import { MonoController } from "../src/lib/monopoly/controller";
import type { EditionId } from "../src/lib/monopoly/editions";
import { MonoState, STATE_VERSION, createLobby, toView } from "../src/lib/monopoly/engine";
import type { MonoServerMessage } from "../src/lib/monopoly/protocol";
import { REACTION_EMOJIS } from "../src/lib/party-codes";
import { ControllerHooks, GameRoom, RoomController } from "./game-room";

// Room servers for Monopoly and Banco Imobiliário ("Monopoly" and "Banco" bindings in wrangler.jsonc).
// It is the SAME game: the engine reads the board, the cards and the money from the edition (src/lib/monopoly/editions),
// so the two rooms only differ in the edition, the history prefix and the speed variable of the end-to-end
// test. Everything on the table is public; only the order of the decks stays here, so each
// player receives THEIR own view (toView: their own possible actions, without `decks`). Authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).

type SpeedEnv = { MONOPOLY_SPEED?: string; BANCO_SPEED?: string };

// Note: the GameRoom constructor calls createController() BEFORE the subclass fields exist,
// so what changes per edition is a method (lives on the prototype), not a property.
abstract class MonoRoom extends GameRoom<MonoState> {
  protected abstract editionId(): EditionId;
  /** Divisor of the bots' waits, only for the end-to-end test (wrangler dev --var MONOPOLY_SPEED:8). */
  protected abstract speed(env: SpeedEnv): number;

  protected createController(hooks: ControllerHooks<MonoState>): RoomController<MonoState> {
    return new MonoController(createLobby(this.editionId()), {
      ...hooks,
      speed: this.speed(this.room.env as unknown as SpeedEnv),
    });
  }

  protected perViewer() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected stateMessage(state: MonoState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer) } satisfies MonoServerMessage);
  }

  protected isLobby(state: MonoState) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: MonoState) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: MonoState, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: MonoState): MonoState {
    // State saved by an old version of the game (or of another edition) is no good: starts a clean lobby.
    if (state.version !== STATE_VERSION || state.edition !== this.editionId()) return createLobby(this.editionId());
    return { ...state, players: state.players.map((p) => (p.bot ? p : { ...p, connected: false })) };
  }

  protected historyRow(state: MonoState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      // score = net worth at the end (money + properties + buildings)
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.netWorth })),
    };
  }
}

export class MonopolyRoom extends MonoRoom {
  protected editionId(): EditionId {
    return "monopoly";
  }
  protected speed(env: SpeedEnv) {
    return Number(env.MONOPOLY_SPEED) || 1;
  }
  protected historyPrefix() {
    return "MONOPOLY:";
  }
}

export class BancoRoom extends MonoRoom {
  protected editionId(): EditionId {
    return "banco";
  }
  protected speed(env: SpeedEnv) {
    return Number(env.BANCO_SPEED) || Number(env.MONOPOLY_SPEED) || 1;
  }
  protected historyPrefix() {
    return "BANCO:";
  }
}
