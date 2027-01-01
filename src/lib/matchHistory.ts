// All the games write to the same match_history table; the room_id prefix is
// what tells one from another (party/ludo.ts, party/dobble.ts...). No prefix = Fodinha.

import { money } from "./monopoly/labels";

export type Game = "fodinha" | "ludo" | "dobble" | "uno" | "forca" | "mimica" | "monopoly" | "banco" | "domino" | "adedonha" | "cara" | "rabisco" | "conchavo" | "memoria" | "damas" | "minas" | "vinteum" | "botao" | "sinuca" | "minigolfe" | "trivia";

export const HISTORY_PREFIX: Record<Exclude<Game, "fodinha">, string> = {
  ludo: "LUDO:",
  dobble: "DOBBLE:",
  uno: "UNO:",
  forca: "FORCA:",
  mimica: "MIMICA:",
  monopoly: "MONOPOLY:",
  banco: "BANCO:",
  domino: "DOMINO:",
  adedonha: "ADEDONHA:",
  cara: "CARA:",
  rabisco: "RABISCO:",
  conchavo: "CONCHAVO:",
  memoria: "MEMORIA:",
  damas: "DAMAS:",
  minas: "MINAS:",
  vinteum: "VINTEUM:",
  botao: "BOTAO:",
  sinuca: "SINUCA:",
  minigolfe: "MINIGOLFE:",
  trivia: "TRIVIA:",
};

/** The games with a prefix (all but Fodinha). */
export const PREFIXED_GAMES = Object.keys(HISTORY_PREFIX) as Exclude<Game, "fodinha">[];

export interface Summary {
  name: string;
  score: number;
  mode?: string;
}

/** What the room servers write as the winner of a match that ended in a draw (Damas, Futebol de Botão). */
export const DRAW = "Empate";

export function gameOf(roomId: string): Game {
  return PREFIXED_GAMES.find((g) => roomId.startsWith(HISTORY_PREFIX[g])) ?? "fodinha";
}

/** The room code without the game prefix (what the person knows). */
export function roomCodeOf(roomId: string): string {
  const game = gameOf(roomId);
  return game === "fodinha" ? roomId : roomId.slice(HISTORY_PREFIX[game].length);
}

/** A line of one player's result, in the way each game counts points. */
export function describeResult(game: Game, p: Summary): string {
  if (game === "ludo") return `${p.name} (${p.score}/4 em casa)`;
  if (game === "dobble") {
    // Torre: cards in the pile. Poço: cards that were left to play.
    return p.mode === "well" ? `${p.name} (${p.score === 0 ? "acabou" : `faltavam ${p.score}`})` : `${p.name} (${p.score} ${p.score === 1 ? "carta" : "cartas"})`;
  }
  if (game === "uno") return `${p.name} (${p.score === 0 ? "zerou a mão" : `${p.score} ${p.score === 1 ? "carta" : "cartas"}`})`;
  if (game === "forca" || game === "mimica" || game === "adedonha" || game === "rabisco" || game === "trivia") return `${p.name} (${p.score} pts)`;
  // Dominó: points of the pair (or of the person, with 2 or 3 at the table): 1 per simple win, 2 carroça, 3 lá-e-lô, 4 cruzada.
  // Cara a Cara: rounds won in the match (best of 1, 3 or 5).
  if (game === "cara") return `${p.name} (${p.score} ${p.score === 1 ? "rodada" : "rodadas"})`;
  if (game === "domino") return `${p.name} (${p.score} ${p.score === 1 ? "ponto" : "pontos"})`;
  // Monopoly / Banco Imobiliário: the score is net worth at the end (money + properties + buildings).
  if (game === "monopoly" || game === "banco") return `${p.name} (patrimônio ${money(game, p.score)})`;
  if (game === "conchavo") return `${p.name} (${p.score}º lugar)`;
  if (game === "memoria") return `${p.name} (${p.score} ${p.score === 1 ? "par" : "pares"})`;
  // Damas: pieces left on the board.
  if (game === "damas") return `${p.name} (${p.score} ${p.score === 1 ? "peça" : "peças"})`;
  if (game === "minas") return `${p.name} (${p.score}% do campo)`;
  if (game === "vinteum") return `${p.name} (${p.score} ${p.score === 1 ? "ficha" : "fichas"})`;
  if (game === "sinuca") return `${p.name} (${p.score} ${p.score === 1 ? "bola" : "bolas"})`;
  if (game === "minigolfe") return `${p.name} (${p.score} ${p.score === 1 ? "tacada" : "tacadas"})`;
  if (game === "botao") return `${p.name} (${p.score} ${p.score === 1 ? "gol" : "gols"})`;
  return `${p.name} (${p.score})`;
}
