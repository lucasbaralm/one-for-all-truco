// What each person may see of a Fodinha game. The room server (party/server.ts) keeps the full state and sends every
// connection its own view, so nobody can read the other hands in the browser's dev tools:
//   • normal rounds: you see your own cards; the others' are placeholders (only how many they hold);
//   • the one-card "blind" round: the opposite, as in the real game: you see everyone's card but your own.
// Someone watching (not at the table) sees what any player sees of the others: nothing in normal rounds, every card
// in the blind round. The cards played on the table are public and never hidden.

import type { Card } from "./rules";
import type { GameState } from "./state-machine";

/** A card the viewer may not see. Only its count matters; the screen draws it face down. */
export const HIDDEN_CARD = { suit: "hidden", value: "hidden" } as unknown as Card;

export function isHiddenCard(card: Card | null | undefined): boolean {
  return !!card && (card.suit as string) === "hidden";
}

/** True in the round where each player sees the others' card but not their own. */
export const isBlindRound = (state: Pick<GameState, "currentRoundCards">) => state.currentRoundCards === 1;

export function fodinhaView(state: GameState, viewerId: string | null): GameState {
  const blind = isBlindRound(state);
  return {
    ...state,
    players: state.players.map((p) => {
      const mine = viewerId !== null && p.id === viewerId;
      const visible = blind ? !mine : mine;
      return visible ? p : { ...p, cards: p.cards.map(() => HIDDEN_CARD) };
    }),
  };
}
