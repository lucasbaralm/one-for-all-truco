// Cara a Cara times (ms). The controller (room server) and the screen use the same numbers.

export const TIMING = {
  /** Both secret characters stay on screen after a round ends; then the next round starts (or the match ends). */
  ROUND_END_MS: 12_000,
  /** How long the other player must be gone before whoever stayed can end the match and keep the win. */
  WALKOVER_MS: 60_000,
} as const;
