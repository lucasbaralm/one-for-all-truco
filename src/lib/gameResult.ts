// End-of-match text, the same for the three games and always from the point of view of
// whoever is looking: the winner sees "Você venceu!", the loser sees what place they
// came in, and whoever was only watching sees the winner's name.

export type ResultTone = "win" | "lose" | "spectator";

export interface ResultHeadline {
  tone: ResultTone;
  /** Small line, on top. */
  kicker: string;
  /** Big line. */
  title: string;
  /** Supporting line, at the bottom (optional). */
  subtitle?: string;
}

/** Position (1 = first) of `meId` in an already sorted ranking; null if not in it. */
export function rankOf(order: { id: string }[], meId: string | null): number | null {
  if (!meId) return null;
  const i = order.findIndex((p) => p.id === meId);
  return i === -1 ? null : i + 1;
}

export function resultHeadline(
  order: { id: string; name: string }[],
  winnerId: string | null,
  meId: string | null
): ResultHeadline {
  const winner = order.find((p) => p.id === winnerId);
  const rank = rankOf(order, meId);
  if (rank === null) {
    return { tone: "spectator", kicker: "Fim de jogo", title: winner ? `${winner.name} venceu` : "Fim de jogo" };
  }
  if (winnerId === meId) return { tone: "win", kicker: "Parabéns!", title: "Você venceu!" };
  return {
    tone: "lose",
    kicker: "Fim de jogo",
    title: `Você ficou em ${rank}º lugar`,
    subtitle: winner ? `${winner.name} venceu` : undefined,
  };
}
