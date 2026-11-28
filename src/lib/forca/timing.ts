// Forca times (ms). The controller (room server) and the UI use the same numbers.

export const TIMING = {
  /** Time for each guess; when it runs out, the server guesses a common letter for whoever did not play. */
  TURN_MS: 40_000,
  /** Time for the chooser to type the word; when it runs out, the round is skipped. */
  CHOOSE_MS: 90_000,
  /** Whoever dropped from the connection: the server skips this person's turn (or the round's choice) after this time. */
  DISCONNECTED_MS: 2500,
  /** The round's word stays on screen (with who hit/missed) before the next. */
  ROUND_END_MS: 4500,
  /** Animation of a letter coming in (the game only continues on its own afterwards). */
  LETTER_SETTLE_MS: 500,
} as const;
