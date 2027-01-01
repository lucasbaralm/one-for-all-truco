// "Me against the bots" in Minigolfe: a regular room; the owner sends, as soon as it is born, the same messages they would
// send by hand (how many holes, the bots and start).

import { type BotLevel, type SeatMessage, botMessages, parseBots } from "@/lib/roomkit/seats";
import { DEFAULT_HOLES, HOLE_CHOICES, MAX_PLAYERS, type MinigolfeClientMessage } from "./engine";

export interface MinigolfeSetup {
  bots: number;
  level: BotLevel;
  holes: number;
}

/** Reads ?bots=3&level=&holes= from the room URL; without `bots` it is not an "against bots" room. */
export function parseSetup(params: { bots?: string; level?: string; holes?: string }): MinigolfeSetup | undefined {
  const bots = parseBots(params, MAX_PLAYERS - 1);
  const holes = Number(params.holes);
  return bots && { ...bots, holes: (HOLE_CHOICES as readonly number[]).includes(holes) ? holes : DEFAULT_HOLES };
}

export const setupMessages = (setup: MinigolfeSetup): (MinigolfeClientMessage | SeatMessage)[] => botMessages<MinigolfeClientMessage>(setup, [{ type: "set_holes", holes: setup.holes }]);
