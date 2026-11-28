// Messages exchanged with the dominoes room server (party/domino.ts). None carries "who I am":
// the server uses the verified identity of the connection. And the state that comes back is
// each player's own view (their hand; the other hands and the boneyard never leave the server).

import type { BotLevel, DominoView, Side } from "./engine";

export type DominoClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "add_bot"; level: BotLevel }
  | { type: "remove_bot"; botId: string }
  | { type: "set_bot_level"; botId: string; level: BotLevel }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  /** Host: match target (3, 6 or 10 points). */
  | { type: "set_target"; target: number }
  /** Host: swaps two seats (with 4 players, that is how partnerships are picked). */
  | { type: "swap_seats"; a: string; b: string }
  | { type: "start" }
  /** Plays a tile; `side` is required only when it fits both ends with different numbers. */
  | { type: "play"; tile: number; side?: Side }
  /** Draws from the boneyard until something fits. */
  | { type: "draw" }
  /** Pass: only accepted when stuck (the server also does it by itself). */
  | { type: "pass" }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type DominoServerMessage =
  | { type: "state"; state: DominoView }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const DOMINO_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia (até 4 jogadores).",
  game_in_progress: "A partida já começou, você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 jogadores.",
  not_your_turn: "Calma, ainda não é a sua vez.",
  illegal_tile: "Essa pedra não encaixa em nenhuma ponta.",
  must_open: "A primeira pedra da partida é obrigatória.",
  choose_side: "Escolha em qual ponta jogar.",
  can_play: "Você tem pedra pra jogar.",
  must_draw: "Compre do dorme antes de passar.",
  boneyard_empty: "Não tem mais pedra no dorme.",
  not_in_hand: "Essa pedra não está na sua mão.",
  bad_target: "Escolha 3, 6 ou 10 pontos.",
};
