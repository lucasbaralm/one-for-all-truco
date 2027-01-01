// Times (ms) of Memória. The controller (room server) and the UI use the same numbers.

import type { BotLevel } from "./engine";

export const TIMING = {
  /** To flip each card; if it runs out, the turn passes. */
  FLIP_MS: 20_000,
  /** Two different cards stay up this long, for everybody to memorize. */
  MISS_MS: 1700,
  /** A pair stays up a little before the same person goes on. */
  PAIR_MS: 700,
  BOT_THINK_MIN_MS: 700,
  BOT_THINK_MAX_MS: 1400,
  /** Whoever dropped: the turn passes after this time. */
  DISCONNECTED_MS: 4000,
} as const;

/** Chance of a bot memorizing a card each time it is shown. */
export const BOT_MEMORY: Record<BotLevel, number> = { easy: 0.25, medium: 0.55, hard: 0.9 };
