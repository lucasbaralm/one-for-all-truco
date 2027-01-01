// "Me against N bots" in Memória: a regular room; the owner sends, as soon as it is born, the same messages they would
// send by hand (deck, size, bots and start), like in Uno.

import { DeckId, isDeck } from "./decks";
import type { BotLevel } from "./engine";
import { DEFAULT_PAIRS, MAX_PLAYERS, PAIR_CHOICES } from "./engine";
import type { MemoriaClientMessage } from "./protocol";

export interface BotsSetup {
  bots: number;
  level: BotLevel;
  deck: DeckId;
  pairs: number;
}

export const MAX_BOTS = MAX_PLAYERS - 1;

export function botsSetupMessages({ bots, level, deck, pairs }: BotsSetup): MemoriaClientMessage[] {
  return [{ type: "set_deck", deck }, { type: "set_pairs", pairs }, ...Array.from({ length: bots }, (): MemoriaClientMessage => ({ type: "add_bot", level })), { type: "start" }];
}

/** Reads ?bots=&level=&deck=&pairs= from the room URL; without `bots` it is not an "against bots" room. */
export function parseBotsSetup(params: { bots?: string; level?: string; deck?: string; pairs?: string }): BotsSetup | undefined {
  if (params.bots === undefined) return undefined;
  const pairs = Number(params.pairs);
  return {
    bots: Math.min(MAX_BOTS, Math.max(1, Number.parseInt(params.bots, 10) || 1)),
    level: params.level === "easy" || params.level === "hard" ? params.level : "medium",
    deck: isDeck(params.deck) ? params.deck : "bichos",
    pairs: (PAIR_CHOICES as readonly number[]).includes(pairs) ? pairs : DEFAULT_PAIRS,
  };
}
