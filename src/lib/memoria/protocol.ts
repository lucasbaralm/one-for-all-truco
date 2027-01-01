// Messages exchanged with the Memória room server (party/memoria.ts). None carries "who am I": the server uses the
// verified identity of the connection.

import type { DeckId } from "./decks";
import type { BotLevel, MemoriaView } from "./engine";

export type MemoriaClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "add_bot"; level: BotLevel }
  | { type: "remove_bot"; botId: string }
  | { type: "set_bot_level"; botId: string; level: BotLevel }
  | { type: "set_deck"; deck: DeckId }
  | { type: "set_pairs"; pairs: number }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  /** Flips the card at this position. */
  | { type: "flip"; at: number }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type MemoriaServerMessage =
  /** `now` is the server clock: the UI computes the time without relying on the device clock. */
  | { type: "state"; state: MemoriaView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const MEMORIA_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia (até 6 jogadores).",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 jogadores.",
  not_your_turn: "Calma, ainda não é a sua vez.",
  wait: "Espere as cartas virarem de volta.",
  bad_card: "Essa carta já está virada.",
};
