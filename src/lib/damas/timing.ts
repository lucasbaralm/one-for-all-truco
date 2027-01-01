// Times (ms) of Damas. The controller (room server) and the UI use the same numbers.

export const TIMING = {
  BOT_THINK_MIN_MS: 700,
  BOT_THINK_MAX_MS: 1500,
  /** Each jump of a move takes this long on screen (the bot waits for the animation). */
  HOP_MS: 260,
  /** With the other person gone for this long, one can claim the match. */
  AWAY_MS: 60_000,
} as const;
