// Messages exchanged with the Uno room server (party/uno.ts). None carries
// "who I am": the server uses the connection's verified identity. And the state
// that comes back is each player's view (their own hand; the others' never leave the server).

import type { UnoColor } from "./cards";
import type { BotLevel, UnoView } from "./engine";

export type UnoClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "add_bot"; level: BotLevel }
  | { type: "remove_bot"; botId: string }
  | { type: "set_bot_level"; botId: string; level: BotLevel }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  /** Plays a card from the hand; a Wild carries the chosen color; \`uno\` shouts UNO along with it (valid when 1 card is left). */
  | { type: "play"; card: number; color?: UnoColor; uno?: boolean }
  | { type: "draw" }
  /** Drew a playable card and prefers not to play it. */
  | { type: "pass" }
  | { type: "uno" }
  /** Catches whoever was left with 1 card without shouting UNO. */
  | { type: "catch" }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type UnoServerMessage =
  | { type: "state"; state: UnoView }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const UNO_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia.",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 jogadores.",
  not_your_turn: "Calma, ainda não é a sua vez.",
  illegal_card: "Essa carta não combina com a do centro.",
  wild4_blocked: "O Coringa +4 só vale se você não tiver carta da cor atual.",
  must_play_drawn: "Você comprou uma carta: jogue ela ou passe a vez.",
  need_color: "Escolha uma cor pro Coringa.",
  already_drew: "Você já comprou nesta vez.",
  must_draw: "Compre uma carta antes de passar.",
  cannot_uno: "Ainda não dá pra gritar UNO.",
  nobody_to_catch: "Ninguém esqueceu o UNO agora.",
};
