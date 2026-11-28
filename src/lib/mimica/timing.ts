// Times (ms) for Mímica. The controller (room server) and the UI use the same numbers.

export const TIMING = {
  /** Time for the mime performer to pick the song from the card; if it runs out, the server picks one. */
  PICK_MS: 25_000,
  /** Mime time; if it runs out, nobody scores. */
  MIME_MS: 90_000,
  /** Once this fraction of the mime has passed, the boxes show the first letter of each word. */
  HINT_AT: 0.5,
  /** Whoever dropped the connection: the server skips that person's turn after this time. */
  DISCONNECTED_MS: 2500,
  /** The song (and who guessed it) stays on screen before the next mime. */
  TURN_END_MS: 5500,
  /** Minimum interval between two guesses from the same person (prevents guessing the whole list of titles). */
  GUESS_COOLDOWN_MS: 700,
} as const;
