// Dobble texts that show time and match numbers.

import type { Standing } from "./engine";

/** 1234 → "1,2 s". */
// Math.round instead of toFixed: (0.85).toFixed(1) gives "0.8" (floating point); 850 ms has to become "0,9 s".
export const fmtSeconds = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1).replace(".", ",")} s`;

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const num = (x: number | undefined) => x ?? 0;

/** Small line for each player at the end of the game ("12 rodadas · ⚡ 0,8 s · 2 erros"). */
export function standingLine(s: Standing): string {
  const parts: string[] = [];
  if (num(s.won) > 0) parts.push(n(s.won, "rodada", "rodadas"));
  if (s.fastestMs != null) parts.push(`⚡ ${fmtSeconds(s.fastestMs)}`);
  if (num(s.wrong) > 0) parts.push(n(s.wrong, "erro", "erros"));
  return parts.join(" · ");
}

/** Small chips for YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const chips: string[] = [];
  if (s.fastestMs != null) chips.push(`⚡ melhor tempo ${fmtSeconds(s.fastestMs)}`);
  chips.push(`🏅 ${n(num(s.won), "rodada ganha", "rodadas ganhas")}`);
  if (num(s.wrong) > 0) chips.push(`❌ ${n(s.wrong, "erro", "erros")}`);
  return chips;
}
