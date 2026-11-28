// "Me against N bots" in Dobble: a regular room on the room server (as in Ludo and
// in Fodinha's Test Mode). The owner sends, as soon as it is created, the same
// messages they would send by hand: mode, bots and start.

import type { BotLevel, DobbleMode } from "./engine";
import { MAX_PLAYERS } from "./engine";
import type { DobbleClientMessage } from "./protocol";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
  mode: DobbleMode;
}

export const MAX_BOTS = MAX_PLAYERS - 1;

export function botsSetupMessages({ bots, level, mode }: BotsSetup): DobbleClientMessage[] {
  return [
    { type: "set_mode", mode },
    ...Array.from({ length: bots }, (): DobbleClientMessage => ({ type: "add_bot", level })),
    { type: "start" },
  ];
}

/** Reads ?bots=&level=&mode= from the room URL; without `bots` it is not an "against bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string; mode?: string }): BotsSetup | undefined {
  if (params.bots === undefined) return undefined;
  const bots = Math.min(MAX_BOTS, Math.max(1, Number.parseInt(params.bots, 10) || 3));
  const level: BotLevel = params.level === "easy" || params.level === "hard" ? params.level : "medium";
  const mode: DobbleMode = params.mode === "well" ? "well" : "tower";
  return { bots, level, mode };
}
