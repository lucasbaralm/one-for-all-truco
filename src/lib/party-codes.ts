// Connection close codes with the room servers (beyond the standard ones of
// WebSocket), shared by all games that use PartyServer.

/** The server validated the token and refused it: expired/invalid login, or a name that doesn't match. */
export const UNAUTHORIZED_CLOSE_CODE = 4001;
/** The server couldn't reach Supabase to validate the login (down / slow). */
export const AUTH_UNAVAILABLE_CLOSE_CODE = 4002;
/** The host kicked the player. */
export const KICKED_CLOSE_CODE = 4003;

/** Reactions (emoji) that players can send to the table. */
export const REACTION_EMOJIS = ["😂", "😡", "😎", "🙏", "🎉", "😱", "👏", "🔥"];

// ── Changing game ───────────────────────────────────────────────────────────
// Messages every room understands, whatever the game (party/room-link.ts on the server, usePartyRoom on the client).

/** Host → room: take everybody to a room of another game (a `Game` id). */
export interface ChangeGameMessage {
  type: "change_game";
  game: string;
}

/** Room → everybody in it: this group is now in another room. */
export interface RoomMovedMessage {
  type: "moved";
  game: string;
  room: string;
  /** Who changed the game. */
  by: string;
}

/** Room → the host: the change didn't happen. */
export interface MoveFailedMessage {
  type: "move_failed";
  error: string;
}
