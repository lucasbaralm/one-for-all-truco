// What becomes a line in the Damas history, from each new server view, and the words for how a match ended.

import type { FeedInput } from "@/lib/feed";
import { Side, squareName } from "./board";
import type { DamasView, EndReason } from "./engine";

export interface FeedCtx {
  /** Id of whoever is looking (becomes "Você"). */
  me: string | null;
}

export interface FeedDiff {
  /** New match (or lobby): the list starts from zero. */
  reset: boolean;
  items: FeedInput[];
}

export const SIDE_LABEL: Record<Side, string> = { white: "claras", black: "escuras" };
export const SIDE_COLOR: Record<Side, string> = { white: "#f3e3c3", black: "#8b2f1d" };

/** How it ended, from the outside: "por desistência". */
export const REASON_LABEL: Record<EndReason, string> = {
  stuck: "o outro lado ficou sem jogada",
  resigned: "por desistência",
  away: "por abandono",
  quiet: "empate: 20 lances de cada lado só com damas, sem captura",
  repeat: "empate: a mesma posição se repetiu 3 vezes",
};

/** The same, telling a cleared board from a blocked one. */
export const reasonOf = (view: Pick<DamasView, "left">, reason: EndReason): string =>
  reason === "stuck" && Math.min(view.left.white, view.left.black) === 0 ? "todas as peças capturadas" : REASON_LABEL[reason];

function lines(view: DamasView, ctx: FeedCtx): FeedInput[] {
  const nameOf = (id: string | null) => (id !== null && id === ctx.me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  const colorOf = (id: string | null) => SIDE_COLOR[id === view.whiteId ? "white" : "black"];
  return view.events.flatMap((e): FeedInput[] => {
    if (e.t === "start") return [{ text: `▶️ ${nameOf(e.white)} joga com as claras e começa`, tone: "info", color: SIDE_COLOR.white }];
    if (e.t === "move") {
      const took = e.captured > 0 ? `, capturou ${e.captured}` : "";
      return [
        { text: `${nameOf(e.p)}: ${squareName(e.from)} → ${squareName(e.to)}${took}`, tone: e.captured > 0 ? (e.p === ctx.me ? "good" : "bad") : "info", color: SIDE_COLOR[e.side] },
        ...(e.crowned ? [{ text: `👑 ${nameOf(e.p)} fez uma dama`, tone: "special" as const, color: SIDE_COLOR[e.side] }] : []),
      ];
    }
    if (e.winner === null) return [{ text: `🤝 ${REASON_LABEL[e.reason][0].toUpperCase()}${REASON_LABEL[e.reason].slice(1)}`, tone: "special" }];
    return [{ text: `🏆 ${nameOf(e.winner)} venceu (${reasonOf(view, e.reason)})`, tone: e.winner === ctx.me ? "good" : "special", color: colorOf(e.winner) }];
  });
}

/** What to record when going from view `prev` to `next`. */
export function diffDamas(prev: DamasView | null, next: DamasView, ctx: FeedCtx): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  // First screen: a match that just began is announced; one already under way (a reload) doesn't invent history.
  if (!prev) return { reset: true, items: next.events.some((e) => e.t === "start") ? lines(next, ctx) : [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items: lines(next, ctx) };
  const items = next.eventSeq > prev.eventSeq ? lines(next, ctx) : [];
  for (const p of next.players) {
    const before = prev.players.find((x) => x.id === p.id);
    if (!before || p.id === ctx.me || before.connected === p.connected) continue;
    items.push({ text: `📡 ${p.name} ${p.connected ? "voltou pra partida" : "desconectou"}`, tone: p.connected ? "good" : "bad" });
  }
  return { reset: false, items };
}
