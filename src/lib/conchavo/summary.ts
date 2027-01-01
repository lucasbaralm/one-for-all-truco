// Conchavo texts that show the match numbers.

import type { Standing } from "./engine";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const resultLabel = (s: Standing) => (s.place === 1 ? `sobrou com ${n(s.allies, "aliado", "aliados")}` : `${s.place}º lugar`);

/** Small line for each player ("2 blefes (1 pego) · 1 dúvida certa"). */
export function standingLine(s: Standing): string {
  const parts = [s.bluffs === 0 ? "não blefou" : `${n(s.bluffs, "blefe", "blefes")}${s.caught > 0 ? ` (${n(s.caught, "pego", "pegos")})` : ""}`];
  if (s.rightDoubts > 0) parts.push(n(s.rightDoubts, "dúvida certa", "dúvidas certas"));
  if (s.wrongDoubts > 0) parts.push(n(s.wrongDoubts, "dúvida errada", "dúvidas erradas"));
  if (s.hits > 0) parts.push(`derrubou ${n(s.hits, "aliado", "aliados")}`);
  return parts.join(" · ");
}

/** Chips for YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const chips = [`🎭 ${n(s.bluffs, "blefe", "blefes")}`];
  if (s.bluffs > s.caught) chips.push(`😏 ${n(s.bluffs - s.caught, "passou batido", "passaram batido")}`);
  if (s.rightDoubts > 0) chips.push(`🎯 ${n(s.rightDoubts, "mentira pega", "mentiras pegas")}`);
  if (s.wrongDoubts > 0) chips.push(`🫣 ${n(s.wrongDoubts, "dúvida errada", "dúvidas erradas")}`);
  if (s.hits > 0) chips.push(`💥 ${n(s.hits, "aliado derrubado", "aliados derrubados")}`);
  return chips;
}
