// Messages exchanged with the Mímica room server (party/mimica.ts). None carries
// "who am I": the server uses the verified identity of the connection. The state that
// comes back is per person (MimicaView): the card and the song only go to whoever does the mime.

import type { CallSignal, RtcMessage } from "@/lib/call/signaling";
import type { MimicaView } from "./engine";

export type MimicaClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "set_rounds"; rounds: number }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  /** The mime performer picks a song from the card (the id). */
  | { type: "pick"; songId: number }
  /** Guesses the title (whoever is not doing the mime). */
  | { type: "guess"; text: string }
  /** The mime performer accepts a guess the server rejected (the guess number). */
  | { type: "accept"; guess: number }
  /** The mime performer gives up: the song is revealed and nobody scores. */
  | { type: "give_up" }
  | { type: "rematch" }
  /** Videocall signaling to another person at the table (the server just relays it). */
  | { type: "rtc"; to: string; signal: CallSignal }
  | { type: "emoji"; emoji: string };

export type MimicaServerMessage =
  /** `now` is the server clock: the UI computes the time without relying on the device clock. */
  | { type: "state"; state: MimicaView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  /** Videocall signaling coming from another person at the table. */
  | RtcMessage
  | { type: "error"; error: string };

export const MIMICA_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia (até 8 pessoas).",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 pessoas.",
  not_picking: "Agora não dá pra escolher a música.",
  not_mimer: "Só quem está fazendo a mímica pode fazer isso.",
  bad_song: "Essa música não está na carta.",
  not_miming: "Agora não dá pra chutar.",
  mimer_cannot_guess: "Quem faz a mímica não chuta. É só mostrar!",
  bad_guess: "Digite o nome da música (até 60 caracteres).",
  too_fast: "Calma, um chute por vez.",
  already_guessed: "Você já chutou isso.",
  no_such_guess: "Esse chute não existe mais.",
  bad_rounds: "Escolha de 1 a 5 voltas.",
};
