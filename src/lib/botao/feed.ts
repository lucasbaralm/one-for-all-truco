// Futebol de Botão texts: the history lines and the ones with the match numbers.

import type { FeedInput } from "@/lib/feed";
import { SEAT_ERROR_LABEL } from "@/lib/roomkit/seats";
import { BotaoView, GOLDEN_TURNS, Standing } from "./engine";
import type { SideId } from "./physics";

export const SIDE_COLOR: Record<SideId, string> = { home: "#e8590c", away: "#1c7ed6" };

export function botaoLines(view: BotaoView, me: string | null): FeedInput[] {
  const nameOf = (id: string) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  const score = ["home", "away"].map((s) => view.players.find((p) => p.side === s)?.goals ?? 0).join(" a ");
  return view.events.map((e): FeedInput => {
    if (e.t === "golden") return { text: `✨ Empate! Gol de ouro: mais ${GOLDEN_TURNS} vezes`, tone: "special" };
    if (e.t === "end" && e.p === null) return { text: "🤝 Fim de jogo: empate", tone: "special" };
    const id = e.p!;
    const color = SIDE_COLOR[view.players.find((p) => p.id === id)?.side ?? "home"];
    if (e.t === "start") return { text: `▶️ ${nameOf(id)} dá a saída. Quem fizer ${view.target} primeiro vence`, tone: "info", color };
    if (e.t === "goal") return { text: `⚽ ${e.own ? `Gol contra! Ponto pra ${id === me ? "você" : nameOf(id)}` : `Gol! ${nameOf(id)} marcou`} (${score})`, tone: id === me ? "good" : me !== null && view.players.some((p) => p.id === me) ? "bad" : "special", color };
    if (e.t === "foul") return { text: `🟨 ${nameOf(id)} bateu no rival antes da bola`, tone: "info", color };
    if (e.t === "miss") return { text: `${nameOf(id)} não tocou na bola`, tone: "info", color };
    if (e.t === "pass") return { text: `⏰ ${nameOf(id)} perdeu a vez`, tone: "bad", color };
    return { text: `🏆 ${nameOf(id)} venceu!`, tone: id === me ? "good" : "special", color };
  });
}

export const BOTAO_ERROR_LABEL: Record<string, string> = {
  ...SEAT_ERROR_LABEL,
  room_full: "A mesa já tem 2 jogadores.",
  not_enough_players: "Precisa de 2 jogadores (ou 1 bot).",
  wait: "Espere os botões pararem.",
  bad_flick: "Puxe um botão seu, com um pouco mais de força.",
};

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
export const resultLabel = (s: Standing) => n(s.goals, "gol", "gols");
export const standingLine = (s: Standing) => [n(s.shots, "toque", "toques"), ...(s.fouls > 0 ? [n(s.fouls, "falta", "faltas")] : [])].join(" · ");
export const myChips = (s: Standing | undefined): string[] => (s ? [`⚽ ${resultLabel(s)}`, `👆 ${n(s.shots, "toque", "toques")}`, ...(s.fouls > 0 ? [`🟨 ${n(s.fouls, "falta", "faltas")}`] : [])] : []);
