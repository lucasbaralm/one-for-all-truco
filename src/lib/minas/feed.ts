// Campo Minado texts: the history lines and the ones with the match numbers.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import { SEAT_ERROR_LABEL } from "@/lib/roomkit/seats";
import { FIELDS, MinasView, Standing } from "./engine";

export function minasLines(view: MinasView, me: string | null): FeedInput[] {
  const nameOf = (id: string) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  return view.events.map((e): FeedInput => {
    if (e.t === "start") return { text: `▶️ ${FIELDS[view.field].label}: ${FIELDS[view.field].mines} minas, o mesmo campo pra todos`, tone: "info" };
    const color = playerColor(view.players, e.p);
    if (e.t === "boom") return { text: `💥 ${nameOf(e.p)} pisou numa mina`, tone: e.p === me ? "bad" : "info", color };
    if (e.t === "half") return { text: `🏃 ${nameOf(e.p)} passou da metade`, tone: "special", color };
    return { text: `🏆 ${nameOf(e.p)} venceu!`, tone: e.p === me ? "good" : "special", color };
  });
}

export const MINAS_ERROR_LABEL: Record<string, string> = { ...SEAT_ERROR_LABEL, not_yet: "Calma, já vai começar!", stuck: "Você pisou numa mina: espere um pouco." };

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
export const clockLabel = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
export const resultLabel = (s: Standing) => `${s.percent}% do campo`;
export const standingLine = (s: Standing) => (s.booms === 0 ? "não pisou em nenhuma mina" : `pisou em ${n(s.booms, "mina", "minas")}`);
export const myChips = (s: Standing | undefined, tookMs: number): string[] => (s ? [`🧭 ${s.percent}% aberto`, `💥 ${n(s.booms, "mina", "minas")}`, `⏱️ ${clockLabel(tookMs)}`] : []);
