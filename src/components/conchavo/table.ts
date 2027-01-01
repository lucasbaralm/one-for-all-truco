// What the Conchavo screen says and shows, worked out from my view (pure, tested in conchavo.test.ts).

import { ACTIONS, type ActionKind, COPIES, type Char } from "@/lib/conchavo/cards";
import type { ConchavoView, LossReason, StepView } from "@/lib/conchavo/engine";
import { describeConchavoEvents } from "@/lib/conchavo/feed";
import { CHAR_INFO, MUST_SCANDAL_LABEL } from "@/lib/conchavo/labels";
import { TIMING } from "@/lib/conchavo/timing";

/** The whole time of a decision, for the bar. */
export const stepMs = (step: StepView) => (step.k === "action" ? TIMING.ACTION_MS : step.k === "react" || step.k === "block" ? TIMING.REACT_MS : TIMING.CHOICE_MS);

/** Who the table is waiting for. */
export function deciding(view: ConchavoView): string[] {
  if (view.phase !== "playing") return [];
  const { step } = view;
  if (step.k === "action") return view.turn ? [view.turn] : [];
  return step.k === "react" || step.k === "block" ? step.waiting : [step.who];
}

/** The character on trial right now, and who says they have it. */
export function claimOf(view: ConchavoView): { by: string; char: Char } | null {
  const { step, pending } = view;
  if (!pending) return null;
  if (step.k === "block") return pending.block;
  const char = ACTIONS[pending.action].char;
  return step.k === "react" && step.doubt && char ? { by: pending.actor, char } : null;
}

/** `free` = nobody has to have anything for it. Only I know which of the other two it is. */
export type Honesty = "free" | "honest" | "bluff";
export const honestyOf = (view: ConchavoView, char: Char | null): Honesty => (char === null ? "free" : view.hand.some((c) => c.char === char) ? "honest" : "bluff");

/** How many of the 3 copies of a character I can see somewhere other than with `by`. */
export function seenElsewhere(view: ConchavoView, char: Char, by: string): number {
  const mine = view.hand.filter((c) => c.char === char).length;
  const fallen = view.players.flatMap((p) => p.lost).filter((c) => c === char).length;
  const peeked = view.peeks.filter((k) => k.of !== by && k.char === char).length;
  return mine + fallen + peeked;
}

/** What I know about the claim on the table, in one line (null = nothing useful). */
export function evidence(view: ConchavoView): string | null {
  const claim = claimOf(view);
  if (!claim) return null;
  const { name } = CHAR_INFO[claim.char];
  if (view.peeks.some((k) => k.of === claim.by && k.char === claim.char)) return `👀 Você espiou: ${CHAR_INFO[claim.char].the} está lá.`;
  const seen = seenElsewhere(view, claim.char, claim.by);
  if (seen === 0) return null;
  return seen >= COPIES ? `🔎 ${name}: você já viu as ${COPIES}, é mentira!` : `🔎 ${name}: você já viu ${seen} de ${COPIES}`;
}

export const nameOf = (view: ConchavoView, me: string, id: string | null) => (id === me ? "você" : (view.players.find((p) => p.id === id)?.name ?? "alguém"));
export const NameOf = (view: ConchavoView, me: string, id: string | null) => (id === me ? "Você" : nameOf(view, me, id));

/** The others in the order they play after me (in table order for whoever is watching). */
export function rivalsInOrder(view: ConchavoView, me: string) {
  const at = view.players.findIndex((p) => p.id === me);
  return at < 0 ? view.players : [...view.players.slice(at + 1), ...view.players.slice(0, at)];
}

export const WHY: Record<LossReason, string> = {
  wrong_doubt: "duvidou à toa",
  bluff: "mentiu e a mentira caiu",
  escandalo: "não escapa do escândalo",
  boiada: "ficou no caminho da boiada",
};

/** What the scene in the middle tells, in one sentence. */
export function storyOf(view: ConchavoView, me: string): string {
  const { step, pending } = view;
  const tell = (e: Parameters<typeof describeConchavoEvents>[1][number]) => describeConchavoEvents(view, [e], { me })[0]?.text.replace(/^\S+ /, "") ?? "";
  if (view.phase === "game_over") return `${NameOf(view, me, view.winnerId)} ficou por último no arraial!`;
  if (step.k === "lose") return `${NameOf(view, me, step.who)} ${WHY[step.why]}: um aliado vai embora`;
  if (step.k === "ransom") return `A boiada de ${nameOf(view, me, pending?.actor ?? null)} chegou em ${nameOf(view, me, step.who)}`;
  if (step.k === "swap") return `${NameOf(view, me, step.who)} comprou uma carta e devolve outra`;
  if (step.k === "block" && pending?.block) return tell({ t: "block", p: pending.block.by, char: pending.block.char, action: pending.action, actor: pending.actor });
  if (step.k === "react" && pending) return tell({ t: "declare", p: pending.actor, action: pending.action, target: pending.target });
  return view.turn === me ? "Sua vez" : `Vez de ${nameOf(view, me, view.turn)}`;
}

export function statusOf(view: ConchavoView, me: string): { text: string; tone: "me" | "info" | "good" } {
  if (view.phase === "game_over") return { text: view.winnerId === me ? "Você venceu!" : `${nameOf(view, me, view.winnerId)} venceu`, tone: view.winnerId === me ? "good" : "info" };
  const who = deciding(view);
  const { step, pending } = view;
  if (who.includes(me)) {
    if (step.k === "action") return { text: view.actions.filter((a) => a.enabled).length === 1 ? MUST_SCANDAL_LABEL : "Sua vez! O que você faz?", tone: "me" };
    if (step.k === "lose") return { text: "Qual aliado vai embora?", tone: "me" };
    if (step.k === "ransom") return { text: "A boiada vem aí! Paga ou perde um aliado?", tone: "me" };
    if (step.k === "swap") return { text: "Qual carta volta pro baralho?", tone: "me" };
    const claim = claimOf(view);
    if (claim) return { text: `Você acredita em ${nameOf(view, me, claim.by)}?`, tone: "me" };
    return { text: pending?.target === me ? "Vai deixar?" : "Alguém barra?", tone: "me" };
  }
  if (step.k === "action") return { text: `Vez de ${nameOf(view, me, view.turn)}`, tone: "info" };
  if (who.length === 1) return { text: `Esperando ${nameOf(view, me, who[0])}`, tone: "info" };
  return { text: `Esperando ${who.length} pessoas decidirem`, tone: "info" };
}

/** Everybody who could answer the claim, and whether they still are thinking. */
export function answers(view: ConchavoView): { id: string; thinking: boolean }[] {
  const { step, pending } = view;
  if (!pending || (step.k !== "react" && step.k !== "block")) return [];
  const author = step.k === "block" ? pending.block?.by : pending.actor;
  return view.players.filter((p) => p.allies > 0 && p.id !== author).map((p) => ({ id: p.id, thinking: step.waiting.includes(p.id) }));
}

/** The order of the buttons: what anybody can do, then one per character. */
export const PLAIN_ACTIONS: readonly ActionKind[] = ["bico", "vaquinha", "escandalo"];
export const CHAR_ACTIONS: readonly ActionKind[] = ["chapeu", "espiar", "trambique", "boiada", "benzer", "multa"];
