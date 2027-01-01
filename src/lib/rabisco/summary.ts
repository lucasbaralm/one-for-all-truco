// Rabisco texts that show the match numbers.

import type { Standing } from "./engine";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const resultLabel = (s: Standing) => `${s.score} pts`;

/** Small line for each player ("acertou 3 (2 primeiro) · desenhou 2, entendidos por 5"). */
export function standingLine(s: Standing): string {
  const parts = [`acertou ${s.guessed}${s.first > 0 ? ` (${s.first} em primeiro)` : ""}`];
  if (s.drawn > 0) parts.push(`desenhou ${s.drawn}, ${s.understood === 0 ? "ninguém entendeu" : `${n(s.understood, "acerto", "acertos")} da galera`}`);
  return parts.join(" · ");
}

/** Chips for YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const chips = [`🎯 ${n(s.guessed, "palavra acertada", "palavras acertadas")}`];
  if (s.first > 0) chips.push(`⚡ ${n(s.first, "vez em primeiro", "vezes em primeiro")}`);
  if (s.drawn > 0) chips.push(`✏️ ${n(s.drawn, "desenho", "desenhos")}`);
  if (s.understood > 0) chips.push(`👏 ${n(s.understood, "acerto nos seus desenhos", "acertos nos seus desenhos")}`);
  if (s.wrong > 0) chips.push(`💭 ${n(s.wrong, "chute errado", "chutes errados")}`);
  return chips;
}
