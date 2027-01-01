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

/** The part of every game's state that says who is seated. */
interface SeatedState {
  phase?: unknown;
  gameNumber?: unknown;
  players?: unknown;
}

/**
 * Someone who is only watching a lobby with a free seat should ask for it: the client joins when the connection opens, and
 * a seat may only free up later (a kick, someone leaving, a rematch without the one who dropped, a match that ended).
 * Returns what identifies this lobby (match number + who is seated), so the caller asks once per change; null = there
 * is nothing to ask for (match on, room full, already seated).
 */
export function freeSeatKey(state: SeatedState, me: string, max: number | null): string | null {
  if (state.phase !== "lobby" || !Array.isArray(state.players)) return null;
  const ids = state.players.map((p: { id?: unknown }) => p.id);
  if (ids.includes(me) || (max !== null && ids.length >= max)) return null;
  return `${String(state.gameNumber ?? 0)}:${ids.join(",")}`;
}

/** How long a join may go unanswered before the client connects again. */
export const JOIN_ANSWER_MS = 5000;
/** Times in a row: after that something else is wrong, and trying forever would only hide it. */
export const JOIN_RETRIES = 3;

/**
 * Every join gets an answer: a state with me in it, or an error (room full, match on). A lobby with a free seat and
 * without me, and no error, means the request got lost on the way (the room restarted at that very moment).
 */
export function joinWasLost(state: SeatedState | null, me: string, max: number | null, refused: boolean): boolean {
  return state !== null && !refused && freeSeatKey(state, me, max) !== null;
}
