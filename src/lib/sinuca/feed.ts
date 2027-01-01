// Sinuca texts: the history lines, what the status line says and the ones with the match numbers.

import type { FeedInput } from "@/lib/feed";
import { SEAT_ERROR_LABEL } from "@/lib/roomkit/seats";
import { type Foul, type Group, type OverWhy, type Side, type SinucaEvent, type SinucaView, type Standing, groupOfSide, leftOf, nameOfSide, otherGroup, otherSide } from "./engine";

export const SIDE_COLOR: readonly [string, string] = ["#fbbf24", "#38bdf8"];
export const GROUP_LABEL: Record<Group, string> = { solids: "lisas", stripes: "listradas" };

/** Color of each number: 1 to 7 plain, 9 to 15 the same seven with a stripe. */
const COLORS = ["#fafaf5", "#f5b90b", "#2456c9", "#dc2f2f", "#6b35a8", "#ee7a1a", "#12834a", "#8c2332"];
export const ballColor = (ball: number) => (ball === 8 ? "#16161a" : COLORS[ball % 8]);

export const FOUL_LABEL: Record<Foul, string> = {
  scratch: "a branca caiu",
  nothing: "não acertou nenhuma bola",
  wrong: "bateu antes na bola errada",
  rail: "nenhuma bola chegou na tabela",
  break: "saída fraca demais",
  time: "o tempo acabou",
  away: "saiu da mesa",
};

const list = (items: (string | number)[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`);
const theBalls = (balls: number[]) => (balls.length === 1 ? `a ${balls[0]}` : `as bolas ${list(balls)}`);

const nameIn = (view: SinucaView, me: string | null) => (id: string) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
export const sideOf = (view: Pick<SinucaView, "players">, id: string | null): Side | null => view.players.find((p) => p.id === id)?.side ?? null;

/** "Você e Bia", with me first. */
export function sideName(view: Pick<SinucaView, "players">, side: Side, me: string | null): string {
  const names = view.players.filter((p) => p.side === side).sort((a, b) => Number(b.id === me) - Number(a.id === me));
  return names.map((p) => (p.id === me ? "Você" : p.name)).join(" e ");
}

const OVER: Record<Exclude<OverWhy, "eight">, string> = {
  eight_early: "a 8 caiu antes da hora",
  eight_foul: "a 8 caiu numa jogada com falta",
  dry: "ninguém matava mais nada, valeu quem tinha menos bolas",
};

/** How the match ended, in one line. */
export function overText(view: SinucaView, e: Extract<SinucaEvent, { t: "end" }>, me: string | null): string {
  if (e.side === null) return "Empate: ninguém matava mais nada";
  const mine = sideOf(view, me) === e.side;
  const names = sideName(view, e.side, me);
  const won = `${names} ${mine && names === "Você" ? "venceu" : names.includes(" e ") ? "venceram" : "venceu"}`;
  return e.why === "eight" ? `${won}: a 8 caiu` : `${won}: ${OVER[e.why]}`;
}

export function sinucaLines(view: SinucaView, me: string | null): FeedInput[] {
  const nameOf = nameIn(view, me);
  const mine = sideOf(view, me);
  return view.events.map((e): FeedInput => {
    if (e.t === "end") return { text: `🏆 ${overText(view, e, me)}`, tone: e.side !== null && e.side === mine ? "good" : "special", color: e.side === null ? undefined : SIDE_COLOR[e.side] };
    const side = sideOf(view, e.p) ?? 0;
    const color = SIDE_COLOR[side];
    const friend = side === mine;
    if (e.t === "start") return { text: `🎱 ${nameOf(e.p)} abre o jogo`, tone: "info", color };
    if (e.t === "pocket") return { text: `${nameOf(e.p)} matou ${theBalls(e.balls)}`, tone: friend ? "good" : "info", color };
    if (e.t === "spot") return { text: "A 8 caiu na saída e voltou pra mesa", tone: "special" };
    if (e.t === "groups") return { text: `${sideName(view, side, me)}: ${GROUP_LABEL[e.group]}. ${sideName(view, otherSide(side), me)}: ${GROUP_LABEL[otherGroup(e.group)]}`, tone: "special", color };
    if (e.t === "foul") return { text: `🟥 Falta ${e.p === me ? "sua" : `de ${nameOf(e.p)}`}: ${FOUL_LABEL[e.why]}`, tone: friend ? "bad" : "info", color };
    return { text: `${nameOf(e.p)} não matou e passou a vez`, tone: "info", color };
  });
}

export interface Moment {
  text: string;
  tone: "me" | "good" | "bad" | "info";
}

/** The status line once the balls stopped. */
export function momentOf(view: SinucaView, me: string | null): Moment {
  if (view.phase === "game_over") {
    const end = view.events.find((e) => e.t === "end");
    return { text: end ? overText(view, end, me) : "Fim de jogo", tone: "info" };
  }
  const p = view.players[view.turn];
  const mine = sideOf(view, me);
  if (p.id !== me) return { text: `Vez de ${p.name}${p.side === mine ? ", da sua dupla" : ""}${view.hand === "anywhere" ? " (branca na mão)" : ""}`, tone: "info" };
  if (view.hand === "line") return { text: "Sua vez: abra o jogo!", tone: "me" };
  if (view.hand === "anywhere") return { text: "Sua vez, branca na mão: ponha onde quiser", tone: "me" };
  const group = groupOfSide(view, p.side);
  if (!group) return { text: "Sua vez: mesa aberta, vale qualquer uma menos a 8", tone: "me" };
  return { text: leftOf(view, p.side) === 0 ? "Sua vez: agora é a 8!" : `Sua vez: mate as ${GROUP_LABEL[group]}`, tone: "me" };
}

/** What just happened that deserves a banner over the table: fouls, groups, the 8 coming back. */
export function bannerOf(view: SinucaView, me: string | null): { title: string; text: string; bad: boolean } | null {
  const foul = view.events.find((e) => e.t === "foul");
  if (foul) return { title: foul.p === me ? "Falta sua!" : `Falta de ${nameIn(view, me)(foul.p)}!`, text: FOUL_LABEL[foul.why], bad: true };
  const groups = view.events.find((e) => e.t === "groups");
  if (groups) {
    const mine = sideOf(view, me);
    const seen = mine ?? sideOf(view, groups.p)!;
    const g = groupOfSide(view, seen)!;
    return { title: GROUP_LABEL[g] === "lisas" ? "Lisas!" : "Listradas!", text: mine === null || view.players.length === 4 ? `${sideName(view, seen, me)}: ${GROUP_LABEL[g]}` : `Você fica com as ${GROUP_LABEL[g]}`, bad: false };
  }
  return view.events.some((e) => e.t === "spot") ? { title: "A 8 voltou!", text: "na saída ela não vale", bad: false } : null;
}

export const SINUCA_ERROR_LABEL: Record<string, string> = {
  ...SEAT_ERROR_LABEL,
  not_enough_players: "Precisa de 2 ou 4 jogadores (bots valem).",
  odd_players: "Com 3 não dá: chame mais um ou ponha um bot.",
  need_four: "As duplas são só com 4 na mesa.",
  wait: "Espere as bolas pararem.",
  bad_shot: "Mais força nesse taco!",
  bad_place: "A branca não cabe aí.",
};

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
export const resultLabel = (s: Standing) => n(s.balls, "bola", "bolas");
export const standingLine = (s: Standing) => [n(s.shots, "tacada", "tacadas"), ...(s.best > 1 ? [`${s.best} seguidas`] : []), ...(s.fouls > 0 ? [n(s.fouls, "falta", "faltas")] : [])].join(" · ");
export const myChips = (s: Standing | undefined): string[] =>
  s ? [`🎱 ${resultLabel(s)}`, `🎯 ${n(s.shots, "tacada", "tacadas")}`, ...(s.best > 1 ? [`🔥 ${s.best} seguidas`] : []), ...(s.fouls > 0 ? [`🟥 ${n(s.fouls, "falta", "faltas")}`] : [])] : [];

/** "Você venceu" from the point of view of whoever looks, pairs included. null = the usual one is fine. */
export function headlineOf(view: SinucaView, me: string | null) {
  const mine = sideOf(view, me);
  const end = view.events.find((e) => e.t === "end");
  const subtitle = end && (end.side === null ? undefined : end.why === "eight" ? undefined : `${OVER[end.why][0].toUpperCase()}${OVER[end.why].slice(1)}`);
  if (view.winnerSide === null) return { tone: "spectator" as const, kicker: "Fim de jogo", title: "Empate!", subtitle: "Ninguém matava mais nada" };
  const pair = view.players.length === 4;
  if (mine === null) return { tone: "spectator" as const, kicker: "Fim de jogo", title: `${nameOfSide(view.players, view.winnerSide)} ${pair ? "venceram" : "venceu"}`, subtitle };
  if (mine === view.winnerSide) return { tone: "win" as const, kicker: "Parabéns!", title: pair ? "Vocês venceram!" : "Você venceu!", subtitle };
  return { tone: "lose" as const, kicker: "Fim de jogo", title: `${nameOfSide(view.players, view.winnerSide)} ${pair ? "venceram" : "venceu"}`, subtitle };
}
