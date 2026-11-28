// Adedonha timings (ms). The controller (room server) and the UI use the same numbers.
// ADEDONHA_SPEED (end to end tests only) divides all of them.

export const TIMING = {
  /** The letter draw animation before writing starts. */
  DRAW_MS: 2800,
  /** After STOP (or the timer): the server still accepts answers that were already on their way. */
  GRACE_MS: 1500,
  /** Longest review; it ends earlier when every connected player is ready (or the host ends it). */
  REVIEW_MS: 90_000,
  /** The round results stay on screen before the next draw. */
  RESULTS_MS: 9000,
  /** Everybody ready: a short pause so the last "Pronto" shows up before the results. */
  READY_SETTLE_MS: 800,
  /** Client: wait after the last keystroke before sending the answers. */
  ANSWER_DEBOUNCE_MS: 400,
} as const;

/** Writing time of a round, from the lobby setting (seconds). */
export const writingMs = (seconds: number) => seconds * 1000;
