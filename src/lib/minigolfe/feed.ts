// Minigolfe texts: the history lines and the ones with the match numbers.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import { SEAT_ERROR_LABEL } from "@/lib/roomkit/seats";
import { LIMIT, type MinigolfeView, type Standing, UNFINISHED } from "./engine";
import { holeOf } from "./holes";

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
export const strokesLabel = (strokes: number) => n(strokes, "tacada", "tacadas");

/** Next to a color, a robot does not need its first name: "Taquinho". */
export const shortName = (p: { name: string; bot?: unknown }) => (p.bot ? p.name.replace(/^Robô /, "") : p.name);

/** What a score is called next to the par of the hole. */
export function scoreName(strokes: number, par: number): string {
  if (strokes >= UNFINISHED) return "Não fechou";
  if (strokes === 1) return "Buraco em uma!";
  const diff = strokes - par;
  if (diff <= -2) return "Duas abaixo do par!";
  if (diff === -1) return "Uma abaixo do par!";
  if (diff === 0) return "No par";
  return diff === 1 ? "Uma acima do par" : `${diff} acima do par`;
}

/** "+3", "-1", "par": a total next to the par of the holes played. */
export const againstPar = (strokes: number, par: number) => (strokes === par ? "par" : strokes > par ? `+${strokes - par}` : `-${par - strokes}`);

export function minigolfeLines(view: MinigolfeView, me: string | null): FeedInput[] {
  const nameOf = (id: string) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  const seated = me !== null && view.players.some((p) => p.id === me);
  return view.events.map((e): FeedInput => {
    if (e.t === "start") return { text: `▶️ Começou! ${n(view.course.length, "buraco", "buracos")}, ganha quem der menos tacadas`, tone: "info" };
    if (e.t === "hole") {
      const hole = holeOf(view.course[e.no]);
      return { text: `⛳ Buraco ${e.no + 1}: ${hole.name} (par ${hole.par})`, tone: "info" };
    }
    if (e.t === "end" && e.p === null) return { text: "🤝 Fim do campo: empate", tone: "special" };
    if (e.t === "won" && e.p === null) return { text: e.strokes >= UNFINISHED ? "Ninguém fechou o buraco" : `Buraco dividido, com ${strokesLabel(e.strokes)}`, tone: "info" };
    const id = e.p!;
    const color = playerColor(view.players, id);
    if (e.t === "ace") return { text: `🌟 Buraco em uma! ${nameOf(id)} acertou de primeira`, tone: "special", color };
    if (e.t === "holed") return { text: `🏌️ ${nameOf(id)} fechou com ${strokesLabel(e.strokes)}`, tone: id === me ? "good" : "info", color };
    if (e.t === "dive") return { text: `💦 Bola na água! ${nameOf(id)} perdeu uma tacada`, tone: id === me ? "bad" : "info", color };
    if (e.t === "limit") return { text: `✋ ${nameOf(id)} chegou a ${LIMIT} tacadas sem fechar`, tone: id === me ? "bad" : "info", color };
    if (e.t === "time") return { text: `⏰ O tempo acabou pra ${id === me ? "você" : nameOf(id)}`, tone: id === me ? "bad" : "info", color };
    if (e.t === "won") return { text: `🚩 ${nameOf(id)} ganhou o buraco`, tone: id === me ? "good" : "info", color };
    return { text: `🏆 ${nameOf(id)} venceu!`, tone: id === me ? "good" : seated ? "info" : "special", color };
  });
}

export const MINIGOLFE_ERROR_LABEL: Record<string, string> = {
  ...SEAT_ERROR_LABEL,
  room_full: "O campo já tem 8 jogadores.",
  wait: "Espere a sua bola parar.",
  already_done: "Você já terminou este buraco.",
  time_over: "O tempo deste buraco acabou.",
  bad_putt: "Puxe um pouco mais pra dar a tacada.",
  not_playing: "Espere o próximo buraco.",
};

export const resultLabel = (s: Standing) => strokesLabel(s.strokes);
export const standingLine = (s: Standing, par: number) =>
  [againstPar(s.strokes, par), ...(s.won > 0 ? [n(s.won, "buraco ganho", "buracos ganhos")] : []), ...(s.aces > 0 ? [n(s.aces, "de primeira", "de primeira")] : [])].join(" · ");
export const myChips = (s: Standing | undefined, par: number): string[] =>
  s ? [`🏌️ ${resultLabel(s)} (${againstPar(s.strokes, par)})`, ...(s.won > 0 ? [`🚩 ${n(s.won, "buraco ganho", "buracos ganhos")}`] : []), ...(s.aces > 0 ? [`🌟 ${s.aces} de primeira`] : []), ...(s.dives > 0 ? [`💦 ${n(s.dives, "banho", "banhos")}`] : [])] : [];
