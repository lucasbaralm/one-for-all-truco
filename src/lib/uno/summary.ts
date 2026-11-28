// Uno texts that show the game's numbers.

import type { Standing } from "./engine";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const num = (x: number | undefined) => x ?? 0;

/** Result of each player on the end-of-game screen: "venceu" or how many cards were left. */
export function resultLabel(s: Standing, rank: number): string {
  if (rank === 0) return "zerou a mão";
  return `${n(s.cards, "carta", "cartas")} (${s.handPoints} pts)`;
}

/** Small line for each player ("jogou 12 · comprou 5 · pegou 1"). */
export function standingLine(s: Standing): string {
  const parts = [`jogou ${num(s.played)}`, `comprou ${num(s.drawn)}`];
  if (num(s.caught) > 0) parts.push(`pegou ${num(s.caught)}`);
  if (num(s.forgot) > 0) parts.push(`esqueceu o UNO ${n(s.forgot, "vez", "vezes")}`);
  return parts.join(" · ");
}

/** Chips for YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const chips = [`🃏 ${n(num(s.played), "carta jogada", "cartas jogadas")}`, `📥 ${n(num(s.drawn), "carta comprada", "cartas compradas")}`];
  if (num(s.caught) > 0) chips.push(`🚨 pegou ${n(s.caught, "jogador", "jogadores")} sem UNO`);
  if (num(s.forgot) > 0) chips.push(`😳 esqueceu o UNO ${n(s.forgot, "vez", "vezes")}`);
  return chips;
}
