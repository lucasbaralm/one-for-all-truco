import type { WordLevel } from "./words";

export const LEVEL_LABEL: Record<WordLevel, string> = { easy: "Fácil", medium: "Média", hard: "Difícil" };
export const ROUNDS_LABEL = (n: number) => `${n} ${n === 1 ? "volta" : "voltas"}`;
export const PLACE_LABEL = (n: number) => `${n}º`;
