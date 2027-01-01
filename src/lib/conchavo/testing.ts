// Builds a Conchavo table by hand for the tests (this file is not a test): who holds what, how many coins, whose turn.

import { CHARS, Char, DECK } from "./cards";
import { ConchavoState, Ctx, Result, createLobby, joinLobby, startGame } from "./engine";

/** The nth card (0 to 2) of a character. */
export const card = (char: Char, nth = 0) => CHARS.indexOf(char) + CHARS.length * nth;

/** rng always at the start of the range: draws and shuffles repeat. */
export const ctx = (now = 0, rng: () => number = () => 0): Ctx => ({ rng, now });

export const good = (r: Result): ConchavoState => {
  if (!r.ok) throw new Error(`recusado: ${r.error}`);
  return r.state;
};
export const errorOf = (r: Result) => (r.ok ? null : r.error);

export interface SeatSetup {
  hand: number[];
  coins?: number;
  lost?: number[];
}

/** A running match: ids are the keys, the first one plays. */
export function table(seats: Record<string, SeatSetup>, over: Partial<ConchavoState> = {}): ConchavoState {
  let s = createLobby();
  for (const id of Object.keys(seats)) s = good(joinLobby(s, { id, name: id }));
  s = good(startGame(s, ctx()));
  const used = new Set(Object.values(seats).flatMap((x) => [...x.hand, ...(x.lost ?? [])]));
  return {
    ...s,
    turn: Object.keys(seats)[0],
    players: s.players.map((p) => ({ ...p, hand: seats[p.id].hand, lost: seats[p.id].lost ?? [], coins: seats[p.id].coins ?? 2 })),
    deck: DECK.filter((c) => !used.has(c)),
    events: [],
    ...over,
  };
}
