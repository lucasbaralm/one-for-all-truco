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
