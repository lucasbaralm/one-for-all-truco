// Times (ms) of Conchavo. The controller (room server) and the UI use the same numbers.

export const TIMING = {
  /** To choose what to do on your turn; if it runs out: a "bico" (or the scandal, when it is mandatory). */
  ACTION_MS: 60_000,
  /** To doubt, block or let it go; silence means "let it go". */
  REACT_MS: 18_000,
  /** To choose which ally leaves, pay the ransom or finish the blessing. */
  CHOICE_MS: 30_000,
  /** Bots think for a while (min to max). */
  BOT_THINK_MIN_MS: 1100,
  BOT_THINK_MAX_MS: 2300,
  BOT_REPLY_MIN_MS: 900,
  BOT_REPLY_MAX_MS: 2400,
  /** Whoever dropped: the server decides for them after this time. */
  DISCONNECTED_MS: 2500,
  /** Time to read a doubt being settled / an ally leaving, before the next bot moves. */
  DOUBT_SETTLE_MS: 2600,
  LOST_SETTLE_MS: 1300,
  /** Cards dealt. */
  INTRO_MS: 1200,
  /** With no person alive in the match the bots hurry to the end. */
  HURRY: 0.4,
} as const;
