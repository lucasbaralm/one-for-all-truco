// Messages exchanged with the Conchavo room server (party/conchavo.ts). None carries "who am I": the server uses the
// verified identity of the connection. The state that comes back is each player's own view (their allies only).

import type { ActionKind } from "./cards";
import type { BotLevel, ConchavoView, Reply } from "./engine";

export type ConchavoClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "add_bot"; level: BotLevel }
  | { type: "remove_bot"; botId: string }
  | { type: "set_bot_level"; botId: string; level: BotLevel }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  | { type: "act"; action: ActionKind; target?: string | null }
  /** Let it go, doubt or stop it. `step` = the decision it answers (a late click is refused). */
  | { type: "reply"; step: number; reply: Reply }
  /** Which ally leaves. */
  | { type: "lose"; card: number }
  /** The stampede: pay to turn it away (true) or lose an ally. */
  | { type: "ransom"; pay: boolean }
  /** The blessing: which card goes back to the deck. */
  | { type: "give_back"; card: number }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type ConchavoServerMessage =
  /** `now` is the server clock: the UI computes the time without relying on the device clock. */
  | { type: "state"; state: ConchavoView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const CONCHAVO_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia (até 6 jogadores).",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 jogadores.",
  not_your_turn: "Calma, ainda não é a sua vez.",
  not_now: "Agora não dá pra fazer isso.",
  not_your_call: "Essa decisão não é sua.",
  too_late: "Tarde demais: alguém respondeu antes.",
  must_scandal: "Com 11 moedas ou mais, só dá pra fazer um escândalo.",
  no_coins: "Faltam moedas pra isso.",
  no_target: "Ninguém pode ser alvo disso agora.",
  bad_target: "Escolha um alvo válido.",
  cannot_block: "Você não pode barrar isso.",
  cannot_doubt: "Não dá pra duvidar disso.",
  bad_card: "Essa carta não está com você.",
};
