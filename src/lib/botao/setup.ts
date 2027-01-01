// "Me against the bot" in Futebol de Botão: a regular room; the owner sends, as soon as it is born, the same messages
// they would send by hand (goals, the bot and start).

import { type BotLevel, type SeatMessage, botMessages, parseBots } from "@/lib/roomkit/seats";
import { type BotaoClientMessage, DEFAULT_GOALS, GOAL_CHOICES } from "./engine";

export interface BotaoSetup {
  bots: number;
  level: BotLevel;
  goals: number;
}

/** Reads ?bots=1&level=&goals= from the room URL; without `bots` it is not an "against the bot" room. */
export function parseSetup(params: { bots?: string; level?: string; goals?: string }): BotaoSetup | undefined {
  const bots = parseBots(params, 1);
  const goals = Number(params.goals);
  return bots && { ...bots, goals: (GOAL_CHOICES as readonly number[]).includes(goals) ? goals : DEFAULT_GOALS };
}

export const setupMessages = (setup: BotaoSetup): (BotaoClientMessage | SeatMessage)[] => botMessages<BotaoClientMessage>(setup, [{ type: "set_target", goals: setup.goals }]);
