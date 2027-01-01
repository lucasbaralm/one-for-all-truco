// Memória texts that show the match numbers.

import type { Standing } from "./engine";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const resultLabel = (s: Standing) => n(s.pairs, "par", "pares");
export const standingLine = (s: Standing) => [`errou ${n(s.misses, "vez", "vezes")}`, ...(s.best > 1 ? [`${s.best} pares seguidos`] : [])].join(" · ");

/** Chips for YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const tries = s.pairs + s.misses;
  const chips = [`🧠 ${resultLabel(s)}`];
  if (tries > 0) chips.push(`🎯 ${Math.round((s.pairs / tries) * 100)}% de acerto`);
  if (s.best > 1) chips.push(`🔥 ${s.best} seguidos`);
  return chips;
}
