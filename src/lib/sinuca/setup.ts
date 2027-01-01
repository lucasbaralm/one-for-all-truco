// "Me against the bots" in Sinuca: a regular room; the owner sends, as soon as it is born, the same messages they would
// send by hand (the bots and start). One bot, or three for a match in pairs (the first and the third seats are a pair).

import { type BotLevel, type SeatMessage, botMessages, parseBots } from "@/lib/roomkit/seats";

export interface SinucaSetup {
  bots: number;
  level: BotLevel;
}

/** Reads ?bots=1&level= from the room URL; without `bots` it is not an "against the bots" room. */
export function parseSetup(params: { bots?: string; level?: string }): SinucaSetup | undefined {
  const setup = parseBots(params, 3);
  // Two bots would make three people at the table, which is no match.
  return setup && { ...setup, bots: setup.bots >= 2 ? 3 : 1 };
}

export const setupMessages = (setup: SinucaSetup): SeatMessage[] => botMessages<SeatMessage>(setup);
