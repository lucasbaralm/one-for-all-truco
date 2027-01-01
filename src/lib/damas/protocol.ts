// Messages exchanged with the Damas room server (party/damas.ts). None carries "who am I": the server uses the verified
// identity of the connection.

import type { BotLevel, DamasView } from "./engine";

export type DamasClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "add_bot"; level: BotLevel }
  | { type: "remove_bot"; botId: string }
  | { type: "set_bot_level"; botId: string; level: BotLevel }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  /** The piece on `from` lands on each square of `path`, in order. */
  | { type: "move"; from: number; path: number[] }
  | { type: "resign" }
  /** The other person is gone for more than a minute. */
  | { type: "claim" }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type DamasServerMessage =
  /** `now` is the server clock: the UI computes the time without relying on the device clock. */
  | { type: "state"; state: DamasView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const DAMAS_ERROR_LABEL: Record<string, string> = {
  room_full: "A mesa já tem 2 jogadores.",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de 2 jogadores (ou 1 bot).",
  not_your_turn: "Calma, ainda não é a sua vez.",
  must_capture: "A captura é obrigatória, e tem que ser a maior.",
  illegal_move: "Essa peça não anda assim.",
  still_waiting: "Espere mais um pouco: a pessoa ainda pode voltar.",
};
