// Cara a Cara texts that show the match's numbers (end of match screen).

import type { Standing } from "./engine";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Main result of each row: rounds won. */
export const resultLabel = (s: Standing) => n(s.wins, "rodada", "rodadas");

/** Small line under each name ("6 perguntas · 1 chute certo · 1 chute errado"). */
export function standingLine(s: Standing): string {
  const parts = [n(s.questions, "pergunta", "perguntas")];
  if (s.rightGuesses > 0) parts.push(n(s.rightGuesses, "chute certo", "chutes certos"));
  if (s.wrongGuesses > 0) parts.push(n(s.wrongGuesses, "chute errado", "chutes errados"));
  return parts.join(" · ");
}

/** Chips for YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const chips = [`🏅 ${n(s.wins, "rodada vencida", "rodadas vencidas")}`, `❓ ${n(s.questions, "pergunta", "perguntas")}`];
  if (s.rightGuesses > 0) chips.push(`🎯 ${n(s.rightGuesses, "chute certo", "chutes certos")}`);
  if (s.wrongGuesses > 0) chips.push(`💥 ${n(s.wrongGuesses, "chute errado", "chutes errados")}`);
  return chips;
}
