// Timings (ms) of Monopoly / Banco Imobiliário. The controller (room server) and the UI use the same
// numbers so animation and server move together.

export const TIMING = {
  /** Pause before a bot acts (min to max, so it does not look robotic). */
  BOT_THINK_MIN_MS: 700,
  BOT_THINK_MAX_MS: 1400,
  /** Bot only watching its own turn to roll (a little slower: gives time to see what happened). */
  BOT_ROLL_MS: 900,
  /** Whoever dropped the connection: the server plays for that person after this time. */
  DISCONNECTED_MS: 2500,
  /** Animation of the dice rolling. */
  DICE_MS: 700,
  /** Time the piece takes on each square walked. */
  STEP_MS: 140,
  /** Time to read a card (Sorte / Caixa Comunitária) before the game continues. */
  CARD_MS: 1800,
  /** Start of the match. */
  INTRO_MS: 1200,
} as const;
