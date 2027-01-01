// "Me against bots" by the link: ?bots=3&level=hard&themes=brasil.musica&count=10&seconds=15.

import { type BotLevel, botMessages, parseBots } from "@/lib/roomkit/seats";
import { COUNT_CHOICES, MAX_PLAYERS, SECONDS_CHOICES, THEMES, type ThemeId, isTheme } from "./config";
import type { TriviaClientMessage } from "./engine";

export const MAX_BOTS = MAX_PLAYERS - 1;

export interface TriviaSettings {
  themes: ThemeId[];
  count: number;
  seconds: number;
}
export const DEFAULT_SETTINGS: TriviaSettings = { themes: [...THEMES], count: 10, seconds: 15 };

export interface BotsSetup extends TriviaSettings {
  bots: number;
  level: BotLevel;
}

const choice = (options: readonly number[], value: string | undefined, fallback: number) => (options.includes(Number(value)) ? Number(value) : fallback);

/** undefined = an ordinary room. Anything strange in the link becomes the default. */
export function parseBotsSetup(params: { bots?: string; level?: string; themes?: string; count?: string; seconds?: string }): BotsSetup | undefined {
  const base = parseBots(params, MAX_BOTS);
  if (!base) return undefined;
  const wanted = (params.themes ?? "").split(".").filter(isTheme);
  return {
    ...base,
    themes: wanted.length > 0 ? THEMES.filter((t) => wanted.includes(t)) : DEFAULT_SETTINGS.themes,
    count: choice(COUNT_CHOICES, params.count, DEFAULT_SETTINGS.count),
    seconds: choice(SECONDS_CHOICES, params.seconds, DEFAULT_SETTINGS.seconds),
  };
}

/** The same settings, for the link. */
export const settingsQuery = ({ themes, count, seconds }: TriviaSettings) => `&themes=${themes.join(".")}&count=${count}&seconds=${seconds}`;

export const botsSetupMessages = (s: BotsSetup): TriviaClientMessage[] =>
  botMessages<TriviaClientMessage>(s, [
    { type: "set_themes", themes: s.themes },
    { type: "set_count", count: s.count },
    { type: "set_seconds", seconds: s.seconds },
  ]);
