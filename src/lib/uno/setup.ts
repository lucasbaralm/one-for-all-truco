// "Me against N bots" in Uno: a regular room-server room (like in Ludo and
// Dobble). The owner sends, as soon as it is born, the same messages they would send
// by hand: bots and start.

import type { BotLevel } from "./engine";
import { MAX_PLAYERS } from "./engine";
import type { UnoClientMessage } from "./protocol";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
}

export const MAX_BOTS = MAX_PLAYERS - 1;

export function botsSetupMessages({ bots, level }: BotsSetup): UnoClientMessage[] {
  return [...Array.from({ length: bots }, (): UnoClientMessage => ({ type: "add_bot", level })), { type: "start" }];
}

/** Reads ?bots=&level= from the room URL; without `bots` it is not an "against bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string }): BotsSetup | undefined {
  if (params.bots === undefined) return undefined;
  const bots = Math.min(MAX_BOTS, Math.max(1, Number.parseInt(params.bots, 10) || 3));
  const level: BotLevel = params.level === "easy" || params.level === "hard" ? params.level : "medium";
  return { bots, level };
}
