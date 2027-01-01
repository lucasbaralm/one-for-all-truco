// Trivia texts: the history lines and the ones with the match numbers.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import { SEAT_ERROR_LABEL } from "@/lib/roomkit/seats";
import type { Standing, TriviaView } from "./engine";

const n = (count: number, one: string, many: string) => `${count.toLocaleString("pt-BR")} ${count === 1 ? one : many}`;
export const pointsLabel = (points: number) => n(points, "ponto", "pontos");
export const secondsLabel = (ms: number) => `${(ms / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

export function triviaLines(view: TriviaView, me: string | null): FeedInput[] {
  const nameOf = (id: string) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  return view.events.map((e): FeedInput => {
    if (e.t === "start") return { text: `🎬 Valendo! ${view.count} perguntas, a última vale o dobro`, tone: "info" };
    if (e.t === "reveal") {
      const who = e.hits.map((h) => `${nameOf(h.p)} (+${h.gain.toLocaleString("pt-BR")})`).join(", ");
      const mine = e.hits.some((h) => h.p === me);
      const result = who ? `${e.hits.length > 1 ? "Acertaram" : "Acertou"}: ${who}` : "Ninguém acertou";
      return { text: `${e.no}. ${e.answer}. ${result}`, tone: mine ? "good" : e.hits.length === 0 ? "bad" : "info" };
    }
    const color = playerColor(view.players, e.p);
    if (e.t === "streak") return { text: `🔥 ${nameOf(e.p)}: ${e.n} acertos seguidos`, tone: "special", color };
    return { text: `👑 ${nameOf(e.p)} assumiu a liderança`, tone: "special", color };
  });
}

export const TRIVIA_ERROR_LABEL: Record<string, string> = {
  ...SEAT_ERROR_LABEL,
  too_late: "O tempo dessa pergunta acabou.",
  already_answered: "Você já respondeu. Valeu a primeira!",
  not_in_match: "Você está só assistindo.",
  no_theme: "Escolha pelo menos um tema.",
};

/** "Empate" only when the first place is shared. */
export function drawLabel(standings: readonly Standing[]): string | null {
  const top = standings.filter((s) => s.score === standings[0]?.score);
  if (top.length < 2) return null;
  if (top[0].score === 0) return "Ninguém pontuou: empate geral";
  const names = top.map((s) => s.name);
  return `Empate entre ${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

export const resultLabel = (s: Standing) => pointsLabel(s.score);
export const standingLine = (s: Standing, count: number) =>
  [`${s.hits} de ${count}`, ...(s.bestStreak > 1 ? [`${s.bestStreak} seguidas`] : []), ...(s.fastest !== null ? [`mais rápida em ${secondsLabel(s.fastest)}`] : [])].join(" · ");
export const myChips = (s: Standing | undefined, count: number): string[] =>
  s ? [`💡 ${pointsLabel(s.score)}`, `✅ ${s.hits} de ${count} certas`, ...(s.bestStreak > 1 ? [`🔥 ${s.bestStreak} seguidas`] : []), ...(s.fastest !== null ? [`⚡ ${secondsLabel(s.fastest)}`] : [])] : [];
