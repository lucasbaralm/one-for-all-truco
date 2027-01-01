// What becomes a line in the Rabisco history, from each new server view.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import type { RabiscoEvent, RabiscoView } from "./engine";
import { LEVEL_LABEL } from "./labels";

export interface FeedCtx {
  /** Id of whoever is looking (becomes "Você"). */
  me: string | null;
}

const clip = (text: string, max = 28) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function describeRabiscoEvents(view: Pick<RabiscoView, "players">, events: RabiscoEvent[], ctx: FeedCtx): FeedInput[] {
  const nameOf = (id: string) => (id === ctx.me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  const color = (id: string) => playerColor(view.players, id);
  return events.flatMap((e): FeedInput[] => {
    switch (e.t) {
      case "turn":
        return [{ text: e.drawer === ctx.me ? `✏️ Desenho ${e.n}: sua vez` : `✏️ Desenho ${e.n}: ${nameOf(e.drawer)} vai desenhar`, tone: "special", color: color(e.drawer) }];
      case "picked":
        return [
          {
            text: `${nameOf(e.p)} ${e.auto ? "ficou com" : "escolheu"} uma palavra ${LEVEL_LABEL[e.level].toLowerCase()}: ${plural(e.letters, "letra", "letras")}${e.words > 1 ? ` em ${e.words} palavras` : ""}${e.auto ? " (o tempo acabou)" : ""}`,
            tone: "info",
            color: color(e.p),
          },
        ];
      case "hint":
        return [{ text: "💡 Abriu uma letra", tone: "info" }];
      case "wrong":
        return [{ text: `${nameOf(e.p)}: “${clip(e.text)}”${e.close ? " (quase!)" : ""}`, tone: e.close ? "special" : "info", color: color(e.p) }];
      case "solved":
        return [{ text: `✅ ${nameOf(e.p)} acertou${e.place === 1 ? " primeiro" : ""}: +${e.points}`, tone: e.p === ctx.me ? "good" : "special", color: color(e.p) }];
      case "end": {
        const was = e.word ? `Era “${e.word}”` : "";
        const why = { all: "Todo mundo acertou!", time: "⏰ Tempo esgotado.", gave_up: `🏳️ ${nameOf(e.drawer)} desistiu.`, away: `📡 ${nameOf(e.drawer)} saiu, desenho pulado.` }[e.reason];
        const lines: FeedInput[] = [{ text: [why, was].filter(Boolean).join(" "), tone: e.solved > 0 ? "good" : "bad" }];
        if (e.drawerPoints > 0) lines.push({ text: `✏️ ${nameOf(e.drawer)} ganhou +${e.drawerPoints} pelo desenho`, tone: e.drawer === ctx.me ? "good" : "info", color: color(e.drawer) });
        return lines;
      }
    }
  });
}

export interface FeedDiff {
  /** New match (or lobby): the list starts from zero. */
  reset: boolean;
  items: FeedInput[];
}

/** What to record when going from view `prev` to `next`. */
export function diffRabisco(prev: RabiscoView | null, next: RabiscoView, ctx: FeedCtx): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  const announce = (): FeedInput[] => [{ text: `▶️ Partida começou: ${plural(next.totalTurns, "desenho", "desenhos")}`, tone: "info" }, ...describeRabiscoEvents(next, next.events, ctx)];
  // First screen: a match that just began is announced; one already under way (a reload) doesn't invent history.
  if (!prev) return { reset: true, items: next.turnNo === 1 && next.phase === "picking" ? announce() : [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items: announce() };

  const items: FeedInput[] = next.eventSeq > prev.eventSeq ? describeRabiscoEvents(next, next.events, ctx) : [];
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
