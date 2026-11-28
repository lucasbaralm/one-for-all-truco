// Dobble timings (ms). The controller (room server) and the UI share these
// numbers so animation and server move together.

import type { BotLevel } from "./engine";

export const TIMING = {
  /** "3, 2, 1" before the first round (cards still face down). */
  COUNTDOWN_MS: 3300,
  /** The won round stays still on the table (symbol highlighted) before advancing. */
  ROUND_END_MS: 1900,
} as const;

/** How long a bot takes to "find" the symbol (min to max, drawn every round). */
export const BOT_REACTION_MS: Record<BotLevel, [number, number]> = {
  easy: [4200, 7500],
  medium: [2600, 4800],
  hard: [1500, 3000],
};

/** Chance that the bot clicks a wrong symbol before getting it right (and takes the lockout). */
export const BOT_MISS_RATE: Record<BotLevel, number> = {
  easy: 0.18,
  medium: 0.07,
  hard: 0,
};
