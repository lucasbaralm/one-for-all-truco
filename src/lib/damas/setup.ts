// "Me against the bot" in Damas: a regular room; the owner sends, as soon as it is born, the same messages they would
// send by hand (the bot and start), like in Uno.

import type { BotLevel } from "./engine";
import type { DamasClientMessage } from "./protocol";

export interface BotsSetup {
  level: BotLevel;
}

export const botsSetupMessages = ({ level }: BotsSetup): DamasClientMessage[] => [{ type: "add_bot", level }, { type: "start" }];

/** Reads ?bots=&level= from the room URL; without `bots` it is not an "against the bot" room. */
export function parseBotsSetup(params: { bots?: string; level?: string }): BotsSetup | undefined {
  if (params.bots === undefined) return undefined;
  return { level: params.level === "easy" || params.level === "hard" ? params.level : "medium" };
}
