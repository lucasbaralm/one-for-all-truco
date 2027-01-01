// Damas texts that show how the match ended.

import type { ResultHeadline } from "@/lib/gameResult";
import { Side, other } from "./board";
import type { DamasView } from "./engine";
import { SIDE_LABEL, reasonOf } from "./feed";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const START_PIECES = 12;

export const piecesLabel = (count: number) => n(count, "peça", "peças");
/** How many pieces `side` has taken. */
export const takenOf = (view: Pick<DamasView, "left">, side: Side) => START_PIECES - view.left[other(side)];
export const sideOfSeat = (view: Pick<DamasView, "whiteId">, id: string): Side => (id === view.whiteId ? "white" : "black");

export function endHeadline(view: DamasView, me: string): ResultHeadline {
  const why = view.reason ? reasonOf(view, view.reason) : "";
  const winner = view.players.find((p) => p.id === view.winnerId);
  if (!winner) return { tone: "spectator", kicker: "Fim de jogo", title: "Empate", subtitle: why.replace(/^empate: /, "") };
  if (winner.id === me) return { tone: "win", kicker: "Parabéns!", title: "Você venceu!", subtitle: why };
  return { tone: view.mySide ? "lose" : "spectator", kicker: "Fim de jogo", title: `${winner.name} venceu`, subtitle: why };
}

/** The end panel rows, the winner first; in a draw both share the first place. */
export function endRows(view: DamasView) {
  const order = [...view.players].sort((a, b) => Number(b.id === view.winnerId) - Number(a.id === view.winnerId));
  return order.map((p, i) => {
    const side = sideOfSeat(view, p.id);
    const stats = [`jogou com as ${SIDE_LABEL[side]}`, `capturou ${takenOf(view, side)}`, ...(p.wins > 0 ? [n(p.wins, "vitória na sala", "vitórias na sala")] : [])].join(" · ");
    return { id: p.id, name: p.name, side, detail: piecesLabel(view.left[side]), stats, rank: view.winnerId ? i + 1 : 1 };
  });
}

export const myChips = (view: DamasView): string[] => (view.mySide ? [`🎯 ${n(takenOf(view, view.mySide), "captura", "capturas")}`, `♟️ ${n(view.moveNo, "lance", "lances")}`] : []);
