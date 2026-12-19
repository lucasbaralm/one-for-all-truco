// Messages exchanged with the Cara a Cara room server (party/cara.ts). None carries "who I am": the server uses
// the connection's verified identity. The state that comes back is per person (CaraView): your own secret character
// and flipped cards only go to you.

import type { DeckId } from "./catalog";
import type { Answer, CaraView, GuessMode } from "./engine";

export type CaraClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "set_deck"; deck: DeckId }
  | { type: "set_best_of"; bestOf: number }
  /** What a wrong guess costs: the round ("single") or only the turn ("free"). */
  | { type: "set_guess_mode"; guessMode: GuessMode }
  /** On: a "Sim" lets whoever asked ask again; off: every answer passes the turn. */
  | { type: "set_yes_again"; yesAgain: boolean }
  | { type: "kick"; playerId: string }
  /** Host only, in the lobby: seats the test bot (plays at random) in the free seat. Kick removes it. */
  | { type: "add_bot" }
  | { type: "leave" }
  | { type: "start" }
  /** A yes/no question (on your turn). */
  | { type: "ask"; text: string }
  /** The answer to the question you were asked. */
  | { type: "answer"; answer: Answer }
  /**
   * The question was asked and answered outside the game (a call, in person): passes the turn. Either player can send
   * it on the asker's turn; `seen` = how many questions this screen showed, so a double tap only passes once.
   */
  | { type: "aloud"; seen: number }
  /** Names the other's character (on your turn): a wrong guess loses the round. */
  | { type: "guess"; characterId: string }
  /** Flips a card of your own board down (or back up). */
  | { type: "flip"; characterId: string; down: boolean }
  | { type: "reset_flips" }
  /** "Próxima rodada" on the round's result. */
  | { type: "ready" }
  /** Ends the match keeping the win when the other player is gone for a while. */
  | { type: "claim_walkover" }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type CaraServerMessage =
  /** `now` is the server's game clock: countdowns on screen use it, not the device clock. */
  | { type: "state"; state: CaraView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const CARA_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala já tem 2 jogadores. Você está assistindo.",
  no_seat_for_bot: "Não tem lugar pro robô: a sala já tem 2 jogadores.",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Cara a Cara precisa de exatamente 2 jogadores.",
  not_your_turn: "Calma, ainda não é a sua vez.",
  bad_question: "Escreva uma pergunta de 3 a 140 letras.",
  bad_answer: "Responda Sim, Não ou Não sei.",
  no_question: "Não tem pergunta esperando resposta.",
  not_on_board: "Esse personagem não está no tabuleiro.",
  not_playing: "A rodada não está em andamento.",
  not_a_player: "Só quem está jogando pode fazer isso.",
  cannot_claim: "Ainda não dá pra encerrar: o outro jogador pode voltar.",
  bad_deck: "Escolha Pokémon ou Anime.",
  bad_best_of: "Escolha melhor de 1, 3 ou 5.",
  bad_guess_mode: "Escolha chute único ou chute livre.",
  bad_yes_again: "Escolha se o Sim passa a vez ou dá outra pergunta.",
  already_guessed: "Você já chutou esse personagem nesta rodada.",
};
