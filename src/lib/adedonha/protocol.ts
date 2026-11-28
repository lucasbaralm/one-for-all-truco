// Messages exchanged with the Adedonha room server (party/adedonha.ts). None of them says "who I am":
// the server uses the connection's verified identity. The state that comes back is per person
// (AdedonhaView): while writing, each one only receives their own answers.
// Every in-round message carries the round number, so a late message never lands in the next round.

import type { AdedonhaView } from "./engine";

export type AdedonhaClientMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  | { type: "toggle_category"; id: string }
  | { type: "add_category"; label: string }
  | { type: "remove_category"; id: string }
  | { type: "set_rounds"; rounds: number }
  | { type: "set_seconds"; seconds: number }
  | { type: "set_hard_letters"; on: boolean }
  /** The latest answers (category id → text). Sent debounced while typing and on blur. */
  | { type: "answers"; round: number; answers: Record<string, string> }
  | { type: "stop"; round: number }
  /** Flags (or unflags) someone else's answer as "não vale" in the review. */
  | { type: "flag"; round: number; playerId: string; categoryId: string; on: boolean }
  | { type: "ready"; round: number; ready: boolean }
  /** Host only: closes the review now. */
  | { type: "end_review"; round: number }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

export type AdedonhaServerMessage =
  /** `now` is the server clock: the UI measures the countdowns without trusting the device clock. */
  | { type: "state"; state: AdedonhaView; now: number }
  | { type: "emoji"; emoji: string; fromPlayerId: string }
  | { type: "error"; error: string };

export const ADEDONHA_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia (até 10 pessoas).",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 pessoas.",
  not_in_lobby: "Isso só muda no lobby.",
  unknown_category: "Essa categoria não existe.",
  min_categories: "Deixe pelo menos 3 categorias marcadas.",
  max_categories: "No máximo 12 categorias por partida.",
  max_custom: "Dá pra criar até 4 categorias suas.",
  bad_category: "Dê um nome de 1 a 24 caracteres pra categoria.",
  duplicate_category: "Essa categoria já está na lista.",
  bad_rounds: "Escolha 3, 5, 8 ou 10 rodadas.",
  bad_seconds: "Escolha 60, 90, 120 ou 180 segundos.",
  not_writing: "Agora não é hora de escrever.",
  not_all_filled: "Preencha todas as categorias antes de gritar STOP.",
  already_stopped: "Alguém já gritou STOP.",
  not_review: "A conferência já acabou.",
  not_in_game: "Você está só assistindo esta partida.",
  own_answer: "Não dá pra marcar a sua própria resposta.",
  not_flaggable: "Essa resposta já não vale.",
  bad_flag: "Resposta não encontrada.",
  bad_answers: "Resposta inválida.",
};

/** Errors the screen doesn't need to show: an answer that arrived after the lock, a message from the previous round. */
export const SILENT_ERRORS: ReadonlySet<string> = new Set(["answers_locked", "stale_round"]);
