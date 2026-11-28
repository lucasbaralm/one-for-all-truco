// Dominoes texts shared by the screens, the feed and the summaries.

import type { BotLevel, FinishKind } from "./engine";
import { seatsOfSide, sideOf } from "./engine";
import { isDouble, tileOf } from "./tiles";

/** Colors of the two partnerships (4 players). */
export const TEAM_COLOR = ["#f59e0b", "#38bdf8"] as const;

export const BOT_LEVEL_LABEL: Record<BotLevel, string> = { easy: "Fácil", medium: "Médio", hard: "Difícil" };

/** Bar names of each number (the 6 is "sena", the 0 is "branco"). */
export const PIP_NAME = ["branco", "ás", "duque", "terno", "quadra", "quina", "sena"] as const;

/** Tile name for a sentence: "3|5", or "carroça de sena" for a double. */
export function tileLabel(id: number): string {
  const t = tileOf(id);
  return isDouble(id) ? `carroça de ${PIP_NAME[t.a]}` : `${t.a}|${t.b}`;
}

/** How the hand was won ("bateu de carroça"). */
export const FINISH_LABEL: Record<FinishKind, string> = {
  simple: "batida simples",
  carroca: "carroça",
  laelo: "lá-e-lô",
  cruzada: "cruzada",
};

export const pointsText = (n: number) => `${n} ${n === 1 ? "ponto" : "pontos"}`;

/** Name of a side: the partnership ("Ana e Bia") with 4 players, otherwise the player. */
export function sideName(players: { id: string; name: string }[], side: number, me?: string | null): string {
  const n = players.length;
  const names = seatsOfSide(n, side)
    .map((seat) => players[seat])
    .filter(Boolean)
    .map((p) => (p.id === me ? "Você" : p.name));
  // "Você" first reads better ("Você e Bia").
  names.sort((a, b) => (a === "Você" ? -1 : b === "Você" ? 1 : 0));
  return names.join(" e ");
}

/** My side (null for spectators). */
export function mySide(players: { id: string }[], me: string | null): number | null {
  const seat = players.findIndex((p) => p.id === me);
  return seat === -1 ? null : sideOf(players.length, seat);
}
