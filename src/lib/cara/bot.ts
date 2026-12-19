// The test bot of Cara a Cara: only for trying the game alone, so it plays at random on purpose. It answers Sim, Não
// or Não sei at random, asks one of the deck's question ideas, and after a few questions guesses a random card. Pure:
// the controller decides when (TIMING.BOT_THINK_*) and sends the move as if the bot had sent it.

import { QUESTION_IDEAS } from "./catalog";
import { ANSWERS, CaraState, missedBy } from "./engine";
import type { CaraClientMessage } from "./protocol";

type Rng = () => number;

/** The bot asks at least this many questions in a round before it may guess. */
export const BOT_MIN_QUESTIONS = 3;
/** After that, the chance that its turn is a guess instead of a question. */
export const BOT_GUESS_CHANCE = 0.3;

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))];

/** The bot's move when it is its turn (null = nothing to do). */
export function chooseBotMove(state: CaraState, botId: string, rng: Rng): CaraClientMessage | null {
  const round = state.round;
  if (state.phase !== "playing" || !round || state.turnId !== botId) return null;
  if (state.step === "answer") return { type: "answer", answer: pick(ANSWERS, rng) };
  const asked = round.questions.filter((q) => q.by === botId).length;
  if (asked >= BOT_MIN_QUESTIONS && rng() < BOT_GUESS_CHANCE) {
    // any card but its own secret (which can never be the other's) and the ones it already missed (free guess mode)
    const missed = missedBy(round, botId);
    const options = round.board.filter((id) => id !== round.secrets[botId] && !missed.includes(id));
    if (options.length > 0) return { type: "guess", characterId: pick(options, rng) };
  }
  return { type: "ask", text: pick(QUESTION_IDEAS[state.deck], rng) };
}
