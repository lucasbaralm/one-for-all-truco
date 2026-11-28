// Dominoes timings (ms). The controller (room server) and the UI use the same numbers so the
// animation and the server move together.

export const TIMING = {
  /** Pause before a bot plays (min to max, so it does not look robotic). */
  BOT_THINK_MIN_MS: 700,
  BOT_THINK_MAX_MS: 1400,
  /** Stuck (nothing fits, nothing to draw): the server passes for the player after this visible pause. */
  PASS_MS: 1500,
  /** Someone dropped: the server plays for them after this. */
  DISCONNECTED_MS: 2500,
  /** A tile flying to the line (the game does not go on before it lands). */
  PLAY_SETTLE_MS: 450,
  /** Each tile drawn from the boneyard. */
  DRAW_SETTLE_MS: 220,
  /** All hands face up at the end of a hand, before the next one (or the end of the match). */
  HAND_END_MS: 5500,
  /** Tiles dealt before the first move of a hand. */
  INTRO_MS: 1400,
} as const;
