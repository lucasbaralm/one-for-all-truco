// What becomes a line in the Cara a Cara history, from each new server view: the round and who starts, each
// question and its answer, the final guess (right or wrong), who took the round, connections and the end.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import { characterOf } from "./catalog";
import type { Answer, CaraEvent, CaraView } from "./engine";

export interface FeedCtx {
  /** Id of whoever is looking (becomes "Você"). */
  me: string | null;
}

type Scene = Pick<CaraView, "players"> & Partial<Pick<CaraView, "yesAgain">>;

export const ANSWER_LABEL: Record<Answer, string> = { yes: "Sim", no: "Não", unsure: "Não sei" };
const ANSWER_ICON: Record<Answer, string> = { yes: "✅", no: "❌", unsure: "🤷" };

const nameOf = (v: Scene, id: string, ctx: FeedCtx) => (id === ctx.me ? "Você" : (v.players.find((p) => p.id === id)?.name ?? "Alguém"));
const charName = (id: string) => characterOf(id)?.name ?? "?";

export function describeCaraEvents(view: Scene, events: CaraEvent[], ctx: FeedCtx): FeedInput[] {
  const out: FeedInput[] = [];
  const color = (id: string) => playerColor(view.players, id);
  for (const e of events) {
    switch (e.t) {
      case "round":
        out.push({ text: `🎲 Rodada ${e.n}: ${e.starter === ctx.me ? "você começa perguntando" : `${nameOf(view, e.starter, ctx)} começa perguntando`}`, tone: "special", color: color(e.starter) });
        break;
      case "ask":
        out.push({ text: `❓ ${nameOf(view, e.p, ctx)}: ${e.text}`, tone: "info", color: color(e.p) });
        break;
      case "answer":
        out.push({
          text:
            `${ANSWER_ICON[e.answer]} ${nameOf(view, e.p, ctx)} respondeu ${ANSWER_LABEL[e.answer].toUpperCase()}` +
            (e.answer === "yes" && view.yesAgain ? `: ${e.asker === ctx.me ? "você pergunta" : `${nameOf(view, e.asker, ctx)} pergunta`} de novo` : ""),
          tone: e.asker === ctx.me ? (e.answer === "unsure" ? "info" : "good") : "info",
          color: color(e.p),
        });
        break;
      case "aloud":
        out.push({
          text: e.by === e.p ? `🎙️ ${nameOf(view, e.p, ctx)} perguntou por voz e passou a vez` : `🎙️ ${nameOf(view, e.by, ctx)} respondeu por voz a pergunta de ${nameOf(view, e.p, ctx)}`,
          tone: "info",
          color: color(e.p),
        });
        break;
      case "guess":
        out.push(
          e.correct
            ? { text: `🎯 ${nameOf(view, e.p, ctx)} chutou ${charName(e.character)} e acertou!`, tone: e.p === ctx.me ? "good" : "special", color: color(e.p) }
            : { text: `💥 ${nameOf(view, e.p, ctx)} chutou ${charName(e.character)} e errou`, tone: e.p === ctx.me ? "bad" : "info", color: color(e.p) }
        );
        break;
      case "miss":
        out.push({ text: `💨 ${nameOf(view, e.p, ctx)} chutou ${charName(e.character)} e errou: a vez passa`, tone: e.p === ctx.me ? "bad" : "info", color: color(e.p) });
        break;
      case "round_won": {
        const w = view.players.find((p) => p.id === e.p);
        const score = view.players.map((p) => p.wins).join(" x ");
        out.push({ text: `🏅 ${e.p === ctx.me ? "Você levou" : `${w?.name ?? "Alguém"} levou`} a rodada (${score})`, tone: e.p === ctx.me ? "good" : "special", color: color(e.p) });
        break;
      }
      case "walkover":
        out.push({ text: `🏳️ ${nameOf(view, e.p, ctx)} ficou com a vitória por W.O.`, tone: e.p === ctx.me ? "good" : "info", color: color(e.p) });
        break;
    }
  }
  return out;
}

export interface FeedDiff {
  /** New match (or lobby): the list starts from zero. */
  reset: boolean;
  items: FeedInput[];
}

/** What to record when going from view `prev` to `next`. */
export function diffCara(prev: CaraView | null, next: CaraView, ctx: FeedCtx): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  const announce = (): FeedInput[] => [
    { text: `▶️ Partida começou: melhor de ${next.bestOf}`, tone: "info" },
    ...describeCaraEvents(next, next.events, ctx),
  ];
  // First screen: a brand new match (round 1, nothing asked yet) is announced; one already going (reload) is not retold.
  if (!prev) return next.roundNo === 1 && next.phase === "playing" && next.questions.length === 0 ? { reset: true, items: announce() } : { reset: true, items: [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items: announce() };

  const items: FeedInput[] = [];
  if (next.eventSeq > prev.eventSeq) items.push(...describeCaraEvents(next, next.events, ctx));

  for (const p of next.players) {
    if (p.id === ctx.me) continue;
    const before = prev.players.find((x) => x.id === p.id);
    if (!before) continue;
    const c = playerColor(next.players, p.id);
    if (before.connected && !p.connected) items.push({ text: `📡 ${p.name} desconectou`, tone: "bad", color: c });
    else if (!before.connected && p.connected) items.push({ text: `📡 ${p.name} voltou pra partida`, tone: "good", color: c });
  }

  if (next.phase === "game_over" && prev.phase !== "game_over") {
    const w = next.players.find((p) => p.id === next.winnerId);
    if (w) items.push({ text: `🏆 ${w.id === ctx.me ? "Você venceu" : `${w.name} venceu`} a partida!`, tone: w.id === ctx.me ? "good" : "special", color: playerColor(next.players, w.id) });
  }
  return { reset: false, items };
}
