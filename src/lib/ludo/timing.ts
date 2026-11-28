// Timings (ms) of the Ludo animations. They live here, in a single module, because the
// controller (server/local mode) must wait for the client's animation
// to finish before acting again, and the UI uses the same numbers to animate.

import type { LastMove } from "./engine";

export const TIMING = {
  /** Die spinning until it shows the result. */
  DICE_MS: 800,
  /** Each square walked (little hop). */
  STEP_MS: 160,
  /** Piece leaving the base for the exit square. */
  EXIT_MS: 380,
  /** Captured piece going back to the base. */
  CAPTURE_MS: 750,
  /** Effect of a piece arriving home. */
  HOME_MS: 650,
  /** Time showing the die when there is no move (or 3 sixes in a row). */
  PASS_MS: 800,
  /** Pause before a bot rolls/plays (min to max, so it does not look robotic). */
  BOT_THINK_MIN_MS: 300,
  BOT_THINK_MAX_MS: 650,
  /** Pause before playing by itself when only one move is possible. */
  AUTO_SINGLE_MS: 380,
  /** Disconnected player: the server plays for them after this time. */
  DISCONNECTED_MS: 2500,
  /** Match opening (board entering) before any action. */
  INTRO_MS: 1200,
} as const;

/** How long a move's animation takes on the client. */
export function moveAnimationMs(move: LastMove | null): number {
  if (!move) return 0;
  const walk = move.from === -1 ? TIMING.EXIT_MS : (move.to - move.from) * TIMING.STEP_MS;
  const capture = move.captures.length > 0 ? TIMING.CAPTURE_MS : 0;
  const home = move.finished ? TIMING.HOME_MS : 0;
  return walk + capture + home;
}
