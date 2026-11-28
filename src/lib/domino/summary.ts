// Dominoes texts that show the numbers of the match (game over panel).

import type { ResultHeadline } from "@/lib/gameResult";
import { resultHeadline } from "@/lib/gameResult";
import type { FinishKind, Standing } from "./engine";
import { mySide, pointsText, sideName } from "./labels";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const num = (x: number | undefined) => x ?? 0;

const KINDS: FinishKind[] = ["carroca", "laelo", "cruzada"];
const KIND_NAME: Record<FinishKind, [string, string]> = {
  simple: ["simples", "simples"],
  carroca: ["carroça", "carroças"],
  laelo: ["lá-e-lô", "lá-e-lôs"],
  cruzada: ["cruzada", "cruzadas"],
};

export const batidasOf = (s: Partial<Standing>) => num(s.simple) + num(s.carroca) + num(s.laelo) + num(s.cruzada);

/** Main result of each row: the points of the player's side. */
export function resultLabel(s: Standing): string {
  return pointsText(s.sidePoints);
}

/** Small line of each player ("bateu 2 vezes (1 carroça) · passou 3 · comprou 4"). */
export function standingLine(s: Standing): string {
  const b = batidasOf(s);
  const special = KINDS.filter((k) => num(s[k]) > 0).map((k) => n(num(s[k]), ...KIND_NAME[k]));
  const parts = [b === 0 ? "não bateu" : `bateu ${n(b, "vez", "vezes")}${special.length ? ` (${special.join(", ")})` : ""}`];
  parts.push(`jogou ${num(s.played)}`);
  if (num(s.passes) > 0) parts.push(`passou ${num(s.passes)}`);
  if (num(s.drawn) > 0) parts.push(`comprou ${num(s.drawn)}`);
  return parts.join(" · ");
}

/** Chips of YOUR performance. */
export function myChips(s: Standing | undefined): string[] {
  if (!s) return [];
  const chips = [`⭐ ${n(num(s.points), "ponto seu", "pontos seus")}`, `🏁 ${n(batidasOf(s), "batida", "batidas")}`];
  for (const k of KINDS) if (num(s[k]) > 0) chips.push(`🎯 ${n(num(s[k]), ...KIND_NAME[k])}`);
  if (num(s.passes) > 0) chips.push(`✋ ${n(num(s.passes), "passe", "passes")}`);
  if (num(s.drawn) > 0) chips.push(`📥 ${n(num(s.drawn), "pedra comprada", "pedras compradas")}`);
  return chips;
}

/**
 * Game over headline from the viewer's point of view. With 4 players the partnership wins
 * together ("Vocês venceram!"); with 2 or 3 it is the common one of the other games.
 */
export function dominoHeadline(players: { id: string; name: string }[], standings: Standing[], winnerSide: number | null, me: string | null): ResultHeadline {
  if (players.length !== 4) {
    const winnerId = winnerSide === null ? null : (players[winnerSide]?.id ?? null);
    return resultHeadline(
      standings.map((s) => ({ id: s.playerId, name: s.name })),
      winnerId,
      me
    );
  }
  const side = mySide(players, me);
  const winners = winnerSide === null ? null : sideName(players, winnerSide);
  if (side === null) return { tone: "spectator", kicker: "Fim de jogo", title: winners ? `${winners} venceram` : "Fim de jogo" };
  if (side === winnerSide) return { tone: "win", kicker: "Parabéns!", title: "Vocês venceram!", subtitle: `Dupla: ${sideName(players, side, me)}` };
  return { tone: "lose", kicker: "Fim de jogo", title: "Vocês perderam", subtitle: winners ? `${winners} venceram` : undefined };
}
