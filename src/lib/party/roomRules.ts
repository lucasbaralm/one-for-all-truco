import { AUTH_UNAVAILABLE_CLOSE_CODE, KICKED_CLOSE_CODE, UNAUTHORIZED_CLOSE_CODE } from "../party-codes";

// Client-room decisions that don't depend on React (and so can
// be tested directly): what each connection close code means and
// when a room has just been born so I can set up the "against bots" match.

/**
 * connecting = not open yet; open = connected; reconnecting = dropped and
 * trying again; kicked = the host kicked; unauthorized = the server did not
 * accept the session (expired login); auth_unavailable = the game server
 * could not reach Supabase to validate the login (keeps trying).
 */
export type RoomStatus = "connecting" | "open" | "reconnecting" | "kicked" | "unauthorized" | "auth_unavailable";

/** Connection state after it CLOSED with `code`, and whether it's worth trying to reconnect again. */
export function statusAfterClose(code: number): { status: RoomStatus; stopRetrying: boolean } {
  // Kicked or refused at login: retrying in a loop is pointless.
  if (code === KICKED_CLOSE_CODE) return { status: "kicked", stopRetrying: true };
  if (code === UNAUTHORIZED_CLOSE_CODE) return { status: "unauthorized", stopRetrying: true };
  // Server-side problem (Supabase down): it keeps trying by itself.
  if (code === AUTH_UNAVAILABLE_CLOSE_CODE) return { status: "auth_unavailable", stopRetrying: false };
  return { status: "reconnecting", stopRetrying: false };
}

/**
 * State after the connection OPENED. If the server just said it can't
 * reach Supabase, the connection opens and closes again: the warning stays until
 * a real state arrives (`open` via a "state" message).
 */
export function statusAfterOpen(previous: RoomStatus): RoomStatus {
  return previous === "auth_unavailable" ? previous : "open";
}

/**
 * Room freshly created by me: in the lobby, no match played yet and only I
 * am seated in it. It's time for the owner to set up the "against bots" match, only once.
 * After a rematch (gameNumber > 0), on a reload (the match is already
 * running) or with more people in the room, it doesn't repeat.
 */
export function isFreshRoomOf(room: { phase: string; gameNumber: number; players: { id: string }[] }, me: string): boolean {
  return room.phase === "lobby" && room.gameNumber === 0 && room.players.length === 1 && room.players[0].id === me;
}
