// "Me against N bots": instead of running in the browser, it is a regular room on the room
// server (like Fodinha's Test Mode): the room owner only sends, as soon as
// it is created, the same messages they would send by hand: pick the color, bring in
// the bots and start. That way the server plays for the bots and, if the game server goes down,
// the person notices right away (the room does not connect).

import { COLORS, LudoColor } from "./board";
import type { BotLevel } from "./engine";
import type { LudoClientMessage } from "./protocol";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
  color: LudoColor;
}

/** Bot colors: the opposite of the player's first (as on the physical board), then the neighbors. */
export function botColors(mine: LudoColor, count: number): LudoColor[] {
  const i = COLORS.indexOf(mine);
  return [COLORS[(i + 2) % 4], COLORS[(i + 1) % 4], COLORS[(i + 3) % 4]].slice(0, count);
}

export function botsSetupMessages({ bots, level, color }: BotsSetup): LudoClientMessage[] {
  return [
    { type: "set_color", color },
    ...botColors(color, bots).map((c): LudoClientMessage => ({ type: "add_bot", level, color: c })),
    { type: "start" },
  ];
}

/** Reads ?bots=&level=&color= from the room URL; without `bots` it is not an "against bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string; color?: string }): BotsSetup | undefined {
  if (params.bots === undefined) return undefined;
  const bots = Math.min(3, Math.max(1, Number.parseInt(params.bots, 10) || 3));
  const level: BotLevel = params.level === "easy" || params.level === "hard" ? params.level : "medium";
  const color: LudoColor = COLORS.includes(params.color as LudoColor) ? (params.color as LudoColor) : "red";
  return { bots, level, color };
}
