// Messages exchanged with the Rabisco room server (party/rabisco.ts). None carries "who am I": the server uses the verified
// identity of the connection. The state is per person (RabiscoView); the drawing travels apart, in "ink" and "canvas".

import type { RabiscoView } from "./engine";
import type { InkOp, Shape } from "./ink";

export type RabiscoClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "set_rounds"; rounds: number }
  | { type: "set_seconds"; seconds: number }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  | { type: "pick"; wordId: number }
  | { type: "guess"; text: string }
  | { type: "give_up" }
  /** The pen of whoever is drawing. `turn` = the drawing it belongs to: a late one is dropped. */
  | { type: "ink"; turn: number; op: InkOp }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type RabiscoServerMessage =
  /** `now` is the server clock: the UI computes the time without relying on the device clock. */
  | { type: "state"; state: RabiscoView; now: number }
  /** The whole drawing: on arrival, on a new turn and when the drawer's copy went out of step. */
  | { type: "canvas"; turn: number; shapes: Shape[] }
  /** One more movement of the pen, for everybody but whoever made it. */
  | { type: "ink"; turn: number; op: InkOp }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const RABISCO_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia (até 10 pessoas).",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 pessoas.",
  not_picking: "Agora não dá pra escolher a palavra.",
  not_drawer: "Só quem está desenhando pode fazer isso.",
  bad_word: "Essa palavra não está na sua lista.",
  not_drawing: "Agora não dá pra chutar.",
  drawer_cannot_guess: "Quem desenha não chuta!",
  already_solved: "Você já acertou essa.",
  bad_guess: "Digite um chute (até 50 caracteres).",
  too_fast: "Calma, um chute por vez.",
  already_guessed: "Você já chutou isso.",
  bad_rounds: "Escolha de 1 a 4 voltas.",
  bad_seconds: "Escolha um dos tempos da lista.",
};
