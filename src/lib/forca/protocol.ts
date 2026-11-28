// Messages exchanged with the Forca room server (party/forca.ts). None carries
// "who I am": the server uses the connection's verified identity. The state that
// comes back is per person (ForcaView): the word only goes to the chooser, until the round ends.

import type { ForcaView } from "./engine";

export type ForcaClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "set_rounds"; rounds: number }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  /** The round's chooser types the word (or phrase). */
  | { type: "choose_word"; word: string }
  /** Guesses a letter (on their turn). */
  | { type: "guess"; letter: string }
  /** Guesses the whole word (on their turn): a miss costs 2 figure parts. */
  | { type: "guess_word"; word: string }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type ForcaServerMessage =
  /** `now` is the server clock: the UI computes the turn time without depending on the device clock. */
  | { type: "state"; state: ForcaView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const FORCA_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia (até 4 pessoas).",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 pessoas.",
  not_your_turn: "Calma, ainda não é a sua vez.",
  not_choosing: "Agora não dá pra escolher a palavra.",
  not_chooser: "Quem escolhe a palavra nesta rodada é outra pessoa.",
  bad_letter: "Chute uma letra de A a Z.",
  already_guessed: "Essa letra já foi chutada.",
  bad_word: "Use só letras e espaços (de 2 a 30 caracteres).",
  bad_rounds: "Escolha de 1 a 5 palavras.",
};
