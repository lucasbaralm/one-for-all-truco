// What becomes a feed line in dominoes, from each new server view: who starts each hand,
// tiles played, tiles drawn, passes, the batida (with its kind and points), the lock (with
// the pip counts), people dropping and coming back, and the end of the match.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import type { DominoEvent, DominoView } from "./engine";
import { mySide, pointsText, sideName, tileLabel } from "./labels";

export interface FeedCtx {
  /** Id of who is looking (becomes "Você"). */
  me: string | null;
}

type Players = Pick<DominoView, "players">;

const nameOf = (v: Players, id: string, ctx: FeedCtx) => (id === ctx.me ? "Você" : (v.players.find((p) => p.id === id)?.name ?? "Alguém"));
const tilesText = (n: number) => (n === 1 ? "1 pedra" : `${n} pedras`);

const FINISH_PHRASE = { simple: "bateu", carroca: "bateu de carroça", laelo: "bateu de lá-e-lô", cruzada: "bateu de cruzada" } as const;

/** The lines of a set of events (the view is only used to find names and sides). */
export function describeDominoEvents(view: Players, events: DominoEvent[], ctx: FeedCtx): FeedInput[] {
  const out: FeedInput[] = [];
  const teams = view.players.length === 4;
  const color = (id: string) => playerColor(view.players, id);
  const mine = mySide(view.players, ctx.me);
  for (const e of events) {
    switch (e.t) {
      case "deal": {
        const who = nameOf(view, e.p, ctx);
        let text: string;
        if (e.reason === "six") text = `▶️ Partida começou. ${who} começa com a carroça de sena`;
        else if (e.reason === "double") text = `▶️ Partida começou. ${who} começa com a maior carroça`;
        else if (e.reason === "heaviest") text = `▶️ Partida começou. ${who} começa com a pedra mais pesada`;
        else if (e.reason === "tie") text = `▶️ Mão ${e.hand}: ${who} começa (jogou a última pedra)`;
        else text = `▶️ Mão ${e.hand}: ${who} começa (ganhou a mão anterior)`;
        out.push({ text, tone: "info", color: color(e.p) });
        break;
      }
      case "play":
        out.push({ text: `🔸 ${nameOf(view, e.p, ctx)} jogou ${tileLabel(e.tile)}`, tone: e.p === ctx.me ? "good" : "info", color: color(e.p) });
        break;
      case "draw":
        out.push({ text: `📥 ${nameOf(view, e.p, ctx)} comprou ${tilesText(e.n)}`, tone: "info", color: color(e.p) });
        break;
      case "pass":
        out.push({ text: `${nameOf(view, e.p, ctx)} passou ✋`, tone: e.p === ctx.me ? "bad" : "info", color: color(e.p) });
        break;
      case "batida": {
        const seat = view.players.findIndex((p) => p.id === e.p);
        const side = teams ? seat % 2 : seat;
        const forWhom = teams ? ` pra ${sideName(view.players, side, ctx.me)}` : "";
        out.push({
          text: `🏁 ${nameOf(view, e.p, ctx)} ${FINISH_PHRASE[e.finish]}: +${pointsText(e.points)}${forWhom}`,
          tone: mine === null ? "special" : mine === side ? "good" : "bad",
          color: color(e.p),
        });
        break;
      }
      case "trancou": {
        const counts = e.sums.map((sum, side) => `${sideName(view.players, side, ctx.me)} ${sum}`).join(", ");
        const outcome = e.side === null ? "Empate, ninguém pontua." : `+${pointsText(e.points)} pra ${sideName(view.players, e.side, ctx.me)}.`;
        out.push({
          text: `🔒 Trancou! Pontos na mão: ${counts}. ${outcome}`,
          tone: e.side === null || mine === null ? "special" : mine === e.side ? "good" : "bad",
        });
        break;
      }
    }
  }
  return out;
}

export interface FeedDiff {
  /** New match (or lobby): the list starts over. */
  reset: boolean;
  items: FeedInput[];
}

/** What to log when going from view `prev` to `next`. */
export function diffDomino(prev: DominoView | null, next: DominoView, ctx: FeedCtx): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  // First screen: a match that had no move yet ("vs bots", no lobby) is new, so announce it;
  // in the middle of one (a reload) do not make up history.
  if (!prev) return next.phase === "playing" && next.handNumber === 1 && next.chain.length === 0 ? { reset: true, items: describeDominoEvents(next, next.events, ctx) } : { reset: true, items: [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items: describeDominoEvents(next, next.events, ctx) };

  const items: FeedInput[] = [];
  if (next.eventSeq > prev.eventSeq) items.push(...describeDominoEvents(next, next.events, ctx));

  for (const p of next.players) {
    if (p.bot || p.id === ctx.me) continue;
    const before = prev.players.find((x) => x.id === p.id);
    if (!before) continue;
    const c = playerColor(next.players, p.id);
    if (before.connected && !p.connected) items.push({ text: `📡 ${p.name} desconectou, um bot assume`, tone: "bad", color: c });
    else if (!before.connected && p.connected) items.push({ text: `📡 ${p.name} voltou pra partida`, tone: "good", color: c });
  }

  if (next.phase === "game_over" && prev.phase !== "game_over" && next.winnerSide !== null) {
    const name = sideName(next.players, next.winnerSide, ctx.me);
    const plural = next.players.length === 4;
    const won = mySide(next.players, ctx.me) === next.winnerSide;
    items.push({ text: `🏆 ${name} ${plural ? "venceram" : "venceu"} a partida!`, tone: won ? "good" : "special" });
  }
  return { reset: false, items };
}
