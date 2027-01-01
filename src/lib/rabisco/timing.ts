// Times (ms) of Rabisco. The controller (room server) and the UI use the same numbers.

export const TIMING = {
  /** Time to choose one of the three words; if it runs out, the server picks one. */
  PICK_MS: 15_000,
  /** Fractions of the drawing time at which a letter opens (short words get fewer: see hintsFor). */
  HINTS_AT: [0.45, 0.7, 0.85],
  /** After the first person gets it, the others have at most this long. */
  RUSH_MS: 25_000,
  /** The word stays on screen before the next drawing. */
  TURN_END_MS: 7000,
  /** Whoever should draw dropped: time to come back from a reload before the turn is skipped. */
  DISCONNECTED_MS: 8000,
  /** Minimum interval between two guesses of the same person. */
  GUESS_COOLDOWN_MS: 500,
} as const;
