// 21 texts: the history lines and the ones with the match numbers.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import { SEAT_ERROR_LABEL } from "@/lib/roomkit/seats";
import { type Outcome, type Standing, type VinteumView, total } from "./engine";

export const OUTCOME_LABEL: Record<Outcome, string> = { natural: "21 de cara!", win: "Ganhou", push: "Empatou", lose: "Perdeu", bust: "Estourou" };

/** "16 ou 6" while the ace can still be either; only the best total once the hand is over (or it is already 21). */
export function totalLabel(cards: readonly number[], done = false): string {
  const { points, soft } = total(cards);
  return soft && !done && points < 21 ? `${points} ou ${points - 10}` : String(points);
}

/** "Ana", "Ana e Bia", "Ana, Bia e Caio". */
export const listNames = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`);

export function vinteumLines(view: VinteumView, me: string | null): FeedInput[] {
  const nameOf = (id: string) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  return view.events.map((e): FeedInput => {
    if (e.t === "round") return { text: `▶️ Rodada ${e.n} de ${view.rounds}: façam as apostas`, tone: "info" };
    if (e.t === "house") return { text: e.natural ? "🏠 A banca fez 21 de cara" : e.points > 21 ? `🏠 A banca estourou com ${e.points}` : `🏠 A banca parou em ${e.points}`, tone: "special" };
    const color = playerColor(view.players, e.p);
    if (e.t === "broke") return { text: `🫙 ${nameOf(e.p)} ficou sem fichas`, tone: "bad", color };
    const verb = { natural: "fez 21 de cara", win: "ganhou da banca", push: "empatou", lose: "perdeu", bust: "estourou" }[e.outcome];
    return { text: `${nameOf(e.p)} ${verb}${e.gain !== 0 ? `: ${e.gain > 0 ? "+" : ""}${e.gain}` : ""}`, tone: e.gain > 0 ? "good" : e.gain < 0 ? "bad" : "info", color };
  });
}

export const VINTEUM_ERROR_LABEL: Record<string, string> = {
  ...SEAT_ERROR_LABEL,
  bad_bet: "Essa aposta não dá com as suas fichas.",
  already_bet: "Você já apostou nesta rodada.",
  already_done: "Você já parou nesta rodada.",
  cannot_double: "Só dá pra dobrar com duas cartas e fichas pra isso.",
  out: "Você está fora desta partida.",
};

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
export const chipsLabel = (count: number) => n(count, "ficha", "fichas");
export const resultLabel = (s: Standing) => (s.outAt > 0 ? `saiu na ${s.outAt}ª rodada` : chipsLabel(s.chips));
export const standingLine = (s: Standing) => [`ganhou ${n(s.won, "rodada", "rodadas")}`, ...(s.naturals > 0 ? [`${s.naturals}x 21 de cara`] : []), `chegou a ${s.peak}`].join(" · ");
export const myChips = (s: Standing | undefined): string[] => (s ? [`🪙 ${chipsLabel(s.chips)}`, `✅ ${n(s.won, "rodada ganha", "rodadas ganhas")}`, ...(s.naturals > 0 ? [`✨ ${s.naturals}x 21 de cara`] : [])] : []);
