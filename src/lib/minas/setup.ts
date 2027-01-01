// "Me against N bots" in Campo Minado: a regular room; the owner sends, as soon as it is born, the same messages they
// would send by hand (the field, the bots and start).

import { type BotLevel, type SeatMessage, botMessages, parseBots } from "@/lib/roomkit/seats";
import { FIELD_IDS, type FieldId, MAX_PLAYERS, type MinasClientMessage } from "./engine";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
  field: FieldId;
}

export const MAX_BOTS = MAX_PLAYERS - 1;

export const botsSetupMessages = ({ bots, level, field }: BotsSetup): (MinasClientMessage | SeatMessage)[] => botMessages<MinasClientMessage>({ bots, level }, [{ type: "set_field", field }]);

/** Reads ?bots=&level=&field= from the room URL; without `bots` it is not an "against bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string; field?: string }): BotsSetup | undefined {
  const base = parseBots(params, MAX_BOTS);
  return base && { ...base, field: FIELD_IDS.find((f) => f === params.field) ?? "medium" };
}
