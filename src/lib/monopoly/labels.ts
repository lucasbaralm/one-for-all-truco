import { DeckId, EditionId, getEdition } from "./editions";
import type { BotLevel } from "./engine";

export const BOT_LEVEL_LABEL: Record<BotLevel, string> = { easy: "Fácil", medium: "Médio", hard: "Difícil" };

/**
 * "$1.500" (Monopoly) / "R$ 2.500" (Banco Imobiliário): thousands with a dot and the edition's currency. Done by hand
 * (not toLocaleString) so server and browser write it the SAME, with or without ICU. Negative gets a "−" in front.
 */
export function money(edition: EditionId, amount: number): string {
  const n = Math.round(amount);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "−" : ""}${getEdition(edition).currency}${digits}`;
}

/** Name of a board square; card ones use the deck name ("Sorte", "Caixa Comunitária"). */
export function squareLabel(edition: EditionId, idx: number): string {
  const ed = getEdition(edition);
  const sq = ed.squares[idx];
  if (!sq) return "?";
  return sq.kind === "card" ? ed.deckNames[sq.deck] : sq.name;
}

/** The text of a Sorte / Caixa Comunitária card. */
export function cardText(edition: EditionId, deck: DeckId, idx: number): string {
  return getEdition(edition).decks[deck][idx]?.text ?? "";
}

/** The match length (0 = until bankruptcy). */
export function limitLabel(limit: number): string {
  if (limit <= 0) return "Até a falência";
  return `${limit} ${limit === 1 ? "rodada" : "rodadas"}`;
}
