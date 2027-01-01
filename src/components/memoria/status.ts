// The line above the table: what is going on, from the point of view of whoever is looking.

import type { StatusTone } from "@/components/roomkit/GameFrame";
import type { MemoriaView } from "@/lib/memoria/engine";

export function statusOf(view: MemoriaView, me: string): { text: string; tone: StatusTone } {
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? "Alguém";
  if (view.phase === "game_over") return { text: view.winnerId === me ? "Você venceu!" : `${nameOf(view.winnerId)} venceu!`, tone: view.winnerId === me ? "good" : "info" };
  const mine = view.turn === me;
  const who = nameOf(view.turn);
  if (view.open.length === 2) {
    if (view.taken[view.open[0]] === null) return { text: mine ? "Não era o par. Guarde o lugar!" : `${who} errou. Guarde o lugar!`, tone: "info" };
    const last = view.taken.every((t) => t !== null);
    return { text: mine ? (last ? "Você achou o último par!" : "Par! Jogue de novo") : last ? `${who} achou o último par` : `${who} achou um par e joga de novo`, tone: mine ? "good" : "info" };
  }
  if (!mine) return { text: `Vez de ${who}`, tone: "info" };
  return { text: view.open.length === 1 ? "Agora ache o par dela" : "Sua vez: vire uma carta", tone: "me" };
}
