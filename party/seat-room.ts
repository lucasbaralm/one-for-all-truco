import { REACTION_EMOJIS } from "../src/lib/party-codes";
import type { Seat } from "../src/lib/roomkit/seats";
import { GameRoom } from "./game-room";

// GameRoom for the games whose state has the usual seats (`players`, `phase` with "lobby" and "game_over", a `version`):
// what is left for each one is its controller, what each person may see and the history row.

export interface SeatRoomState {
  version: number;
  hostId: string | null;
  phase: string;
  players: Seat[];
}

export abstract class SeatRoom<S extends SeatRoomState> extends GameRoom<S> {
  /** An empty lobby, for a saved state of another version of the rules. */
  protected abstract emptyLobby(): S;

  protected perViewer() {
    return true;
  }

  protected emojis() {
    return REACTION_EMOJIS;
  }

  protected isLobby(state: S) {
    return state.phase === "lobby";
  }

  protected isGameOver(state: S) {
    return state.phase === "game_over";
  }

  protected findPlayer(state: S, id: string) {
    return state.players.find((p) => p.id === id);
  }

  protected markHumansDisconnected(state: S): S {
    const fresh = this.emptyLobby();
    if (state.version !== fresh.version) return fresh;
    return { ...state, players: state.players.map((p) => (p.bot ? p : { ...p, connected: false })) };
  }

  /** Only the end-to-end tests define it (wrangler dev --var <GAME>_SPEED:8). */
  protected speed(name: string): number {
    return Number((this.room.env as unknown as Record<string, string | undefined>)[name]) || 1;
  }

  /** The game clock: the same one the controller measures the deadlines with. */
  protected now(): number {
    return (this.controller as unknown as { clock(): number }).clock();
  }
}
