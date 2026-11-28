// "Me against N bots": a regular room of the room server (like in Uno). The owner sends, as soon as it is born,
// the same messages they would send by hand: bots, duration and start.

import { BotLevel, LIMIT_OPTIONS, MAX_PLAYERS } from "./engine";
import type { MonoClientMessage } from "./protocol";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
  /** Rounds (0 = until bankruptcy). */
  limit: number;
}

export const MAX_BOTS = MAX_PLAYERS - 1;

export function botsSetupMessages({ bots, level, limit }: BotsSetup): MonoClientMessage[] {
  return [
    ...Array.from({ length: bots }, (): MonoClientMessage => ({ type: "add_bot", level })),
    ...(limit > 0 ? [{ type: "set_limit", limit } as MonoClientMessage] : []),
    { type: "start" },
  ];
}

/** Reads ?bots=&level=&limit= from the room URL; without `bots` it is not an "against bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string; limit?: string }): BotsSetup | undefined {
  if (params.bots === undefined) return undefined;
  const bots = Math.min(MAX_BOTS, Math.max(1, Number.parseInt(params.bots, 10) || 3));
  const level: BotLevel = params.level === "easy" || params.level === "hard" ? params.level : "medium";
  const asked = Number.parseInt(params.limit ?? "", 10);
  const limit = (LIMIT_OPTIONS as readonly number[]).includes(asked) ? asked : 0;
  return { bots, level, limit };
}
