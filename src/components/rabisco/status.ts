import type { StatusTone } from "@/components/roomkit/GameFrame";
import type { EndReason, RabiscoView } from "@/lib/rabisco/engine";

// The line above the table: what is happening and what is expected from me.

export function statusOf(view: RabiscoView, me: string): { text: string; tone?: StatusTone } {
  const drawer = view.players.find((p) => p.id === view.drawerId);
  const name = drawer?.name ?? "Alguém";
  const mine = drawer?.id === me;
  const seated = view.players.some((p) => p.id === me);
  if (view.phase === "picking") return mine ? { text: "Sua vez! Escolha o que desenhar", tone: "me" } : { text: `${name} está escolhendo a palavra` };
  if (view.phase === "turn_end") return { text: endTitle(view), tone: view.solves.length > 0 ? "good" : "bad" };
  if (view.phase !== "drawing") return { text: "Fim de jogo!", tone: "good" };
  if (drawer && !drawer.connected) return { text: `${name} caiu, esperando voltar...`, tone: "bad" };
  if (mine) {
    const got = view.solves.length;
    return got === 0 ? { text: "Desenhe a palavra (sem escrever letras!)", tone: "me" } : { text: `${got} de ${view.players.length - 1} já ${got === 1 ? "acertou" : "acertaram"}`, tone: "good" };
  }
  const solved = view.solves.find((s) => s.p === me);
  if (solved) return { text: `Você acertou! +${solved.points}`, tone: "good" };
  const last = view.guesses.filter((g) => g.by === me).at(-1);
  if (last?.result === "close") return { text: `Quase! “${last.text}” passou perto`, tone: "me" };
  return seated ? { text: `O que ${name} está desenhando?` } : { text: `${name} está desenhando` };
}

/** How a drawing ended. */
export function endTitle(view: Pick<RabiscoView, "reason" | "solves" | "players" | "drawerId">): string {
  const name = view.players.find((p) => p.id === view.drawerId)?.name ?? "Quem desenhava";
  const titles: Record<EndReason, string> = {
    all: view.players.length > 2 ? "Todo mundo acertou!" : "Acertou!",
    time: view.solves.length > 0 ? "Acabou o tempo!" : "Ninguém acertou!",
    gave_up: `${name} desistiu do desenho`,
    away: `${name} saiu, desenho pulado`,
  };
  return titles[view.reason ?? "time"];
}
