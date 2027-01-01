// "Me against N bots" in 21: a regular room; the owner sends, as soon as it is born, the same messages they would send by
// hand (rounds, bots and start).

import { type BotLevel, type SeatMessage, botMessages, parseBots } from "@/lib/roomkit/seats";
import { MAX_PLAYERS, ROUND_CHOICES, type VinteumClientMessage } from "./engine";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
  rounds: number;
}

export const MAX_BOTS = MAX_PLAYERS - 1;
export const DEFAULT_ROUNDS = 8;

export const botsSetupMessages = (setup: BotsSetup): (VinteumClientMessage | SeatMessage)[] => botMessages<VinteumClientMessage>(setup, [{ type: "set_rounds", rounds: setup.rounds }]);

/** Reads ?bots=&level=&rounds= from the room URL; without `bots` it is not an "against bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string; rounds?: string }): BotsSetup | undefined {
  const base = parseBots(params, MAX_BOTS);
  if (!base) return undefined;
  const rounds = Number(params.rounds);
  return { ...base, rounds: (ROUND_CHOICES as readonly number[]).includes(rounds) ? rounds : DEFAULT_ROUNDS };
}
