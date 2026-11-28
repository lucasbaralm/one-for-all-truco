// Messages exchanged with the Dobble room server (party/dobble.ts). None
// carries "who am I": the server uses the connection's verified identity.

import type { BotLevel, DobbleMode, DobbleView } from "./engine";

export type DobbleClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "set_mode"; mode: DobbleMode }
  | { type: "add_bot"; level: BotLevel }
  | { type: "remove_bot"; botId: string }
  | { type: "set_bot_level"; botId: string; level: BotLevel }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  /** `round` keeps a late click (from the previous round) from counting in the new round. */
  | { type: "claim"; symbol: number; round: number }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type DobbleServerMessage =
  /** `now` is the server clock: the UI computes the remaining lockout without depending on the device clock. */
  | { type: "state"; state: DobbleView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const DOBBLE_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia.",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 jogadores.",
  locked: "Calma! Você errou e está de castigo.",
};
