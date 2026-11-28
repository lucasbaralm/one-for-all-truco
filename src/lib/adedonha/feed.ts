// What becomes a line in the Adedonha history, from each new view the server sends: the round's
// letter, who shouted STOP (or the time running out), the review, annulled answers, each person's
// points in the round, people dropping and coming back, and the end.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import type { AdedonhaEvent, AdedonhaView } from "./engine";

export interface FeedCtx {
  /** Id of whoever is looking (becomes "Você"). */
  me: string | null;
}

type Scene = Pick<AdedonhaView, "players" | "categories">;

const nameOf = (v: Scene, id: string, ctx: FeedCtx) => (id === ctx.me ? "Você" : (v.players.find((p) => p.id === id)?.name ?? "Alguém"));
const categoryName = (v: Scene, id: string) => v.categories.find((c) => c.id === id)?.short ?? "uma categoria";

/** "Ana", "Ana e Bia", "Ana, Bia e Caio". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

export function describeAdedonhaEvents(view: Scene, events: AdedonhaEvent[], ctx: FeedCtx): FeedInput[] {
  const out: FeedInput[] = [];
  const color = (id: string) => playerColor(view.players, id);
  for (const e of events) {
    switch (e.t) {
      case "round":
        out.push({ text: `🔤 Letra ${e.letter} (rodada ${e.n})`, tone: "special" });
        break;
      case "stop":
        out.push({ text: `🛑 ${nameOf(view, e.p, ctx)} gritou STOP!`, tone: e.p === ctx.me ? "good" : "special", color: color(e.p) });
        break;
      case "time":
        out.push({ text: "⏰ Tempo esgotado", tone: "info" });
        break;
      case "review":
        out.push({ text: "📋 Conferência: marque o que não vale", tone: "info" });
        break;
      case "annulled":
        out.push(
          e.p === ctx.me
            ? { text: `🚫 Sua resposta em ${categoryName(view, e.c)} foi anulada`, tone: "bad", color: color(e.p) }
            : { text: `🚫 Resposta de ${nameOf(view, e.p, ctx)} em ${categoryName(view, e.c)} anulada`, tone: "info", color: color(e.p) }
        );
        break;
      case "scored":
        out.push({ text: `⭐ ${nameOf(view, e.p, ctx)} fez ${e.points} nesta rodada`, tone: e.p === ctx.me ? "good" : "info", color: color(e.p) });
        break;
      case "draw":
        // The draw is the animation on screen; the line comes when the letter shows up.
        break;
    }
  }
  return out;
}

export interface FeedDiff {
  /** New match (or lobby): the list starts over. */
  reset: boolean;
  items: FeedInput[];
}

/** What to record when going from view `prev` to `next`. */
export function diffAdedonha(prev: AdedonhaView | null, next: AdedonhaView, ctx: FeedCtx): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  const announce = (): FeedInput[] => [
    { text: `▶️ Partida começou: ${next.rounds} rodadas, ${next.categories.length} categorias`, tone: "info" },
    ...describeAdedonhaEvents(next, next.events, ctx),
  ];
  // First screen: a match on its first draw is NEW (announce it); in the middle (a reload) it doesn't make up history.
  if (!prev) return next.roundNo === 1 && next.phase === "drawing" ? { reset: true, items: announce() } : { reset: true, items: [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items: announce() };

  const items: FeedInput[] = [];
  if (next.eventSeq > prev.eventSeq) items.push(...describeAdedonhaEvents(next, next.events, ctx));

  for (const p of next.players) {
    if (p.id === ctx.me) continue;
    const before = prev.players.find((x) => x.id === p.id);
    if (!before) continue;
    const c = playerColor(next.players, p.id);
    if (before.connected && !p.connected) items.push({ text: `📡 ${p.name} desconectou (as respostas continuam valendo)`, tone: "bad", color: c });
    else if (!before.connected && p.connected) items.push({ text: `📡 ${p.name} voltou pra partida`, tone: "good", color: c });
  }

  if (next.phase === "game_over" && prev.phase !== "game_over" && next.standings) {
    const top = next.standings.filter((s) => s.rank === 1);
    const meTop = top.some((s) => s.playerId === ctx.me);
    if (top.length > 1) {
      items.push({ text: `🏆 Empate no 1º lugar: ${joinNames(top.map((s) => (s.playerId === ctx.me ? "você" : s.name)))}!`, tone: meTop ? "good" : "special" });
    } else if (top.length === 1) {
      const w = top[0];
      items.push({ text: `🏆 ${meTop ? "Você venceu" : `${w.name} venceu`}!`, tone: meTop ? "good" : "special", color: playerColor(next.players, w.playerId) });
    }
  }
  return { reset: false, items };
}
