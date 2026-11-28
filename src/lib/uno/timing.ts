// Uno times (ms). The controller (room server) and the UI use the same numbers
// so animation and server move together.

import type { BotLevel } from "./engine";

export const TIMING = {
  /** Pause before a bot plays (min to max, so it does not look robotic). */
  BOT_THINK_MIN_MS: 800,
  BOT_THINK_MAX_MS: 1500,
  /** Whoever dropped from the connection: the server plays for this person after this time. */
  DISCONNECTED_MS: 2500,
  /** Duration of the animation of a card going to the pile (the game does not continue before). */
  PLAY_SETTLE_MS: 500,
  /** Draw animation time. */
  DRAW_SETTLE_MS: 350,
  /** Cards dealt before the first play. */
  INTRO_MS: 1600,
} as const;

/** How long a bot takes to "catch" whoever forgot UNO (min to max); easy: never catches. */
export const BOT_CATCH_MS: Record<BotLevel, [number, number] | null> = {
  easy: null,
  medium: [2600, 4200],
  hard: [1500, 2600],
};

/** Chance of the bot forgetting to shout UNO on the play that leaves it with 1 card. */
export const BOT_FORGET_UNO: Record<BotLevel, number> = { easy: 0.35, medium: 0.12, hard: 0 };
