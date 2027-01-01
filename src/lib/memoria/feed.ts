// What becomes a line in the Memória history, from each new server view.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import { faceEmoji } from "./decks";
import type { MemoriaView } from "./engine";

export interface FeedCtx {
  /** Id of whoever is looking (becomes "Você"). */
  me: string | null;
}

export interface FeedDiff {
  /** New match (or lobby): the list starts from zero. */
  reset: boolean;
  items: FeedInput[];
}

function lines(view: MemoriaView, ctx: FeedCtx): FeedInput[] {
  const nameOf = (id: string) => (id === ctx.me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  return view.events.flatMap((e): FeedInput[] => {
    const color = playerColor(view.players, e.p);
    if (e.t === "start") return [{ text: `▶️ ${view.pairs * 2} cartas na mesa. ${nameOf(e.p)} começa`, tone: "info", color }];
    if (e.t === "pair") return [{ text: `${faceEmoji(view.deck, e.face) ?? "🔷"} ${nameOf(e.p)} fez um par${e.run > 1 ? `, ${e.run} seguidos!` : ""}`, tone: e.p === ctx.me ? "good" : "special", color }];
    if (e.t === "miss") return [{ text: `${nameOf(e.p)} errou`, tone: "info", color }];
    if (e.t === "pass") return [{ text: `⏰ ${nameOf(e.p)} perdeu a vez`, tone: "bad", color }];
    return [];
  });
}

/** What to record when going from view `prev` to `next`. */
export function diffMemoria(prev: MemoriaView | null, next: MemoriaView, ctx: FeedCtx): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  // First screen: a match that just began is announced; one already under way (a reload) doesn't invent history.
  if (!prev) return { reset: true, items: next.events.some((e) => e.t === "start") ? lines(next, ctx) : [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items: lines(next, ctx) };
  const items = next.eventSeq > prev.eventSeq ? lines(next, ctx) : [];
  for (const p of next.players) {
    const before = prev.players.find((x) => x.id === p.id);
    if (!before || p.id === ctx.me || before.connected === p.connected) continue;
    items.push({ text: `📡 ${p.name} ${p.connected ? "voltou pra partida" : "desconectou"}`, tone: p.connected ? "good" : "bad", color: playerColor(next.players, p.id) });
  }
  if (next.phase === "game_over" && prev.phase !== "game_over") {
    const w = next.players.find((p) => p.id === next.winnerId);
    if (w) items.push({ text: `🏆 ${w.id === ctx.me ? "Você venceu" : `${w.name} venceu`}!`, tone: w.id === ctx.me ? "good" : "special", color: playerColor(next.players, w.id) });
  }
  return { reset: false, items };
}
