// Pieces of the 21 tests: cards by name and a round already dealt the way the test wants. Only imported by tests.

import { MAX_PLAYERS, RANKS, SUITS, type VinteumPlayer, type VinteumState, createLobby, newPlayer } from "./engine";
import { joinSeat } from "@/lib/roomkit/seats";

/** "10♥", "A♠"; without the suit it is spades. */
export const card = (name: string): number => {
  const suit = SUITS.findIndex((s) => name.endsWith(s));
  return RANKS.indexOf((suit === -1 ? name : name.slice(0, -1)) as (typeof RANKS)[number]) + 13 * Math.max(0, suit);
};
export const cards = (names: string) => names.split(" ").filter(Boolean).map(card);

export function lobbyOf(...names: string[]): VinteumState {
  let s = createLobby();
  for (const id of names) {
    const r = joinSeat<VinteumPlayer, VinteumState>(s, { id, name: id }, MAX_PLAYERS, newPlayer);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
  }
  return s;
}

/** A round in the middle of the hands. `deck` = the next cards to come out, in order. */
export function dealt(hands: Record<string, { bet?: number; chips?: number; cards: string; done?: boolean }>, house: string, deck = ""): VinteumState {
  const s = lobbyOf(...Object.keys(hands));
  return {
    ...s,
    phase: "playing",
    round: 1,
    gameNumber: 1,
    deadline: 25_000,
    house: cards(house),
    // cards come out of the end; what is under them doesn't matter
    deck: [...Array.from({ length: 20 }, () => card("2")), ...cards(deck).reverse()],
    players: s.players.map((p) => {
      const h = hands[p.id];
      return { ...p, bet: h.bet ?? 10, chips: h.chips ?? 90, cards: cards(h.cards), done: h.done ?? false };
    }),
  };
}
