// Adedonha texts that show the match numbers (game over panel and standings).

import type { ResultHeadline } from "@/lib/gameResult";
import type { Standing } from "./engine";
import { joinNames } from "./feed";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const num = (x: number | undefined) => x ?? 0;

/** Each player's result on the game over screen. */
export const resultLabel = (s: Standing) => `${s.score} pts`;

/** Shared position? ("empate em 1º"). */
export function tieNote(s: Standing, all: Standing[]): string | null {
  return all.filter((o) => o.rank === s.rank).length > 1 ? `empate em ${s.rank}º` : null;
}

/** Each player's small line ("empate em 1º · 6 únicas · 2 repetidas · 1 anulada · 2 STOPs"). */
export function standingLine(s: Standing, all: Standing[] = []): string {
  const parts: string[] = [];
  const tie = tieNote(s, all);
  if (tie) parts.push(tie);
  parts.push(n(num(s.tens), "única", "únicas"));
  if (num(s.fives) > 0) parts.push(n(s.fives, "repetida", "repetidas"));
  if (num(s.annulled) > 0) parts.push(n(s.annulled, "anulada", "anuladas"));
  if (num(s.stops) > 0) parts.push(n(s.stops, "STOP", "STOPs"));
  return parts.join(" · ");
}

/** Chips with YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const chips = [`⭐ ${s.score} pontos`, `🥇 ${n(num(s.tens), "resposta única (10)", "respostas únicas (10)")}`];
  if (num(s.fives) > 0) chips.push(`🤝 ${n(s.fives, "repetida (5)", "repetidas (5)")}`);
  if (num(s.annulled) > 0) chips.push(`🚫 ${n(s.annulled, "anulada", "anuladas")}`);
  if (num(s.stops) > 0) chips.push(`🛑 ${n(s.stops, "STOP gritado", "STOPs gritados")}`);
  return chips;
}

/**
 * The game over headline from the viewer's point of view, with shared positions (the generic
 * `resultHeadline` ranks by list order, so a tie would read as 2nd place).
 */
export function adedonhaHeadline(standings: Standing[], meId: string | null): ResultHeadline {
  const top = standings.filter((s) => s.rank === 1);
  const mine = standings.find((s) => s.playerId === meId);
  const topNames = joinNames(top.map((s) => s.name));
  const topLine = top.length > 1 ? `Empate no 1º lugar: ${topNames}` : `${topNames} venceu`;
  if (!mine) return { tone: "spectator", kicker: "Fim de jogo", title: topLine };
  if (mine.rank === 1) {
    if (top.length === 1) return { tone: "win", kicker: "Parabéns!", title: "Você venceu!" };
    const others = joinNames(top.filter((s) => s.playerId !== meId).map((s) => s.name));
    return { tone: "win", kicker: "Empate!", title: "Você dividiu o 1º lugar", subtitle: `junto com ${others}` };
  }
  const shared = standings.filter((s) => s.rank === mine.rank).length > 1;
  return { tone: "lose", kicker: "Fim de jogo", title: `Você ficou em ${mine.rank}º lugar${shared ? " (empate)" : ""}`, subtitle: topLine };
}
