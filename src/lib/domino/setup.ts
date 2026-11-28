// "Me against N bots" in dominoes: a regular room of the room server (as in Uno). Right after
// the room is born, the owner sends the same messages they would send by hand: bots, target
// and start. bots=3 makes 4 players: me plus a bot partner (across) against 2 bots.

import { BotLevel, DEFAULT_TARGET, MAX_PLAYERS, TARGET_OPTIONS } from "./engine";
import type { DominoClientMessage } from "./protocol";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
  target: number;
}

export const MAX_BOTS = MAX_PLAYERS - 1;

export function botsSetupMessages({ bots, level, target }: BotsSetup): DominoClientMessage[] {
  return [
    ...Array.from({ length: bots }, (): DominoClientMessage => ({ type: "add_bot", level })),
    ...(target !== DEFAULT_TARGET ? [{ type: "set_target", target } as DominoClientMessage] : []),
    { type: "start" },
  ];
}

/** Reads ?bots=&level=&target= from the room URL; without `bots` it is not a "vs bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string; target?: string }): BotsSetup | undefined {
  if (params.bots === undefined) return undefined;
  const bots = Math.min(MAX_BOTS, Math.max(1, Number.parseInt(params.bots, 10) || MAX_BOTS));
  const level: BotLevel = params.level === "easy" || params.level === "hard" ? params.level : "medium";
  const asked = Number.parseInt(params.target ?? "", 10);
  const target = (TARGET_OPTIONS as readonly number[]).includes(asked) ? asked : DEFAULT_TARGET;
  return { bots, level, target };
}
