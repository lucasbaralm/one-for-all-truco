// What becomes a line in the Conchavo history, from each new server view.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import type { ActionKind } from "./cards";
import type { ConchavoEvent, ConchavoView } from "./engine";
import { ACTION_INFO, CHAR_INFO, coins } from "./labels";

export interface FeedCtx {
  /** Id of whoever is looking (becomes "Você"). */
  me: string | null;
}

/** "passou o chapéu" and so on: what was announced. `t` = the target's name. */
const DECLARED: Record<ActionKind, (t: string) => string> = {
  bico: () => "fez um bico",
  vaquinha: () => "quer fazer uma vaquinha",
  escandalo: (t) => `armou um escândalo contra ${t}`,
  chapeu: () => "diz que é Sanfoneiro e passa o chapéu",
  espiar: (t) => `diz que tem a Fofoqueira e quer espiar ${t}`,
  trambique: (t) => `diz que tem o Trambiqueiro e quer passar a perna em ${t}`,
  boiada: (t) => `diz que tem o Boiadeiro e solta a boiada em ${t}`,
  benzer: () => "diz que tem a Benzedeira e quer se benzer",
  multa: (t) => `diz que tem a Delegada e quer multar ${t}`,
};

export function describeConchavoEvents(view: Pick<ConchavoView, "players">, events: ConchavoEvent[], ctx: FeedCtx): FeedInput[] {
  const nameOf = (id: string | null) => (id !== null && id === ctx.me ? "você" : (view.players.find((p) => p.id === id)?.name ?? "alguém"));
  const Name = (id: string) => (id === ctx.me ? "Você" : nameOf(id));
  const color = (id: string) => playerColor(view.players, id);
  return events.flatMap((e): FeedInput[] => {
    switch (e.t) {
      case "start":
        return [{ text: `▶️ Cartas na mão. ${Name(e.p)} começa`, tone: "info", color: color(e.p) }];
      case "declare":
        // The plain job is settled at once: the "+1" line says it all.
        if (e.action === "bico") return [];
        return [{ text: `${ACTION_INFO[e.action].icon} ${Name(e.p)} ${DECLARED[e.action](nameOf(e.target))}`, tone: e.target === ctx.me ? "bad" : "info", color: color(e.p) }];
      case "block":
        return [{ text: `✋ ${Name(e.p)} diz que tem ${CHAR_INFO[e.char].the} e barra`, tone: "special", color: color(e.p) }];
      case "doubt":
        return [
          {
            text: e.proven ? `🫣 ${Name(e.by)} duvidou, mas ${nameOf(e.of)} tinha mesmo ${CHAR_INFO[e.char].the}` : `🎯 ${Name(e.by)} duvidou e pegou a mentira: ${nameOf(e.of)} não tinha ${CHAR_INFO[e.char].the}`,
            tone: (e.proven ? e.by : e.of) === ctx.me ? "bad" : (e.proven ? e.of : e.by) === ctx.me ? "good" : "special",
            color: color(e.by),
          },
        ];
      case "lost":
        return [
          { text: `💔 ${Name(e.p)} perdeu ${CHAR_INFO[e.char].the}`, tone: e.p === ctx.me ? "bad" : "info", color: color(e.p) },
          ...(e.out ? [{ text: `🚪 ${Name(e.p)} ficou sem aliados e saiu do jogo`, tone: "bad" as const, color: color(e.p) }] : []),
        ];
      case "coins": {
        const from = e.from.filter((f) => f.n > 0);
        if (e.action === "multa") return [{ text: `🚨 ${Name(e.from[0].p)} perdeu ${coins(e.from[0].n)} na multa`, tone: e.from[0].p === ctx.me ? "bad" : "info", color: color(e.p) }];
        return [{ text: `${ACTION_INFO[e.action].icon} ${Name(e.p)} ganhou ${coins(e.gain)}${from.length > 0 ? ` (de ${from.map((f) => nameOf(f.p)).join(" e ")})` : ""}`, tone: e.p === ctx.me ? "good" : from.some((f) => f.p === ctx.me) ? "bad" : "info", color: color(e.p) }];
      }
      case "peek":
        if (e.p === ctx.me && e.char) return [{ text: `👀 Você viu: ${nameOf(e.target)} tem ${CHAR_INFO[e.char].the}`, tone: "good", color: color(e.p) }];
        if (e.target === ctx.me && e.char) return [{ text: `👀 ${Name(e.p)} viu ${CHAR_INFO[e.char].the} na sua mão`, tone: "bad", color: color(e.p) }];
        return [{ text: `👀 ${Name(e.p)} espiou um aliado de ${nameOf(e.target)}`, tone: "info", color: color(e.p) }];
      case "ransom":
        return [{ text: `💰 ${Name(e.p)} pagou pra desviar a boiada`, tone: "info", color: color(e.p) }];
      case "swap":
        return [{ text: `🌿 ${Name(e.p)} se benzeu com o baralho`, tone: "info", color: color(e.p) }];
      case "blocked":
        return [{ text: `🛑 ${Name(e.p)} barrou ${nameOf(e.actor)}`, tone: e.actor === ctx.me ? "bad" : "info", color: color(e.p) }];
    }
  });
}

export interface FeedDiff {
  /** New match (or lobby): the list starts from zero. */
  reset: boolean;
  items: FeedInput[];
}

/** What to record when going from view `prev` to `next`. */
export function diffConchavo(prev: ConchavoView | null, next: ConchavoView, ctx: FeedCtx): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  const items = describeConchavoEvents(next, next.events, ctx);
  // First screen: a match that just began is announced; one already under way (a reload) doesn't invent history.
  if (!prev) return { reset: true, items: next.events.some((e) => e.t === "start") ? items : [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items };

  const out: FeedInput[] = next.eventSeq > prev.eventSeq ? items : [];
  for (const p of next.players) {
    const before = prev.players.find((x) => x.id === p.id);
    if (!before || p.id === ctx.me || before.connected === p.connected) continue;
    out.push({ text: `📡 ${p.name} ${p.connected ? "voltou pra partida" : "desconectou"}`, tone: p.connected ? "good" : "bad", color: playerColor(next.players, p.id) });
  }
  if (next.phase === "game_over" && prev.phase !== "game_over") {
    const w = next.players.find((p) => p.id === next.winnerId);
    if (w) out.push({ text: `🏆 ${w.id === ctx.me ? "Você venceu" : `${w.name} venceu`}!`, tone: w.id === ctx.me ? "good" : "special", color: playerColor(next.players, w.id) });
  }
  return { reset: false, items: out };
}
