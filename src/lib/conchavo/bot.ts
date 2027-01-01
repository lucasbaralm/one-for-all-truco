// Conchavo bots. They only use what a person at the table would know: their own allies, the ones already face up, the
// coins, and what they saw themselves with the Fofoqueira. Three levels:
//  • easy: mostly honest, doubts at random, sometimes forgets it could have defended itself.
//  • medium: bluffs now and then and counts the cards that are already in sight.
//  • hard: bluffs more (only what can still be true), aims at whoever is winning and defends itself to the end.

import { ACTIONS, ActionKind, COPIES, Char, MUST_SCANDAL, RANSOM, SCANDAL_COST, charOf } from "./cards";
import { ActionOption, BotLevel, ConchavoPlayer, ConchavoState, Reply, actionsFor, blockersFor, canDoubt, playerOf, rivalsOf } from "./engine";

type Rng = () => number;

const STYLE: Record<BotLevel, { bluff: number; blockBluff: number; doubt: number; count: number; careless: number }> = {
  easy: { bluff: 0.08, blockBluff: 0.05, doubt: 0.09, count: 0.05, careless: 0.25 },
  medium: { bluff: 0.2, blockBluff: 0.25, doubt: 0.07, count: 0.16, careless: 0.05 },
  hard: { bluff: 0.32, blockBluff: 0.4, doubt: 0.06, count: 0.24, careless: 0 },
};

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];
const holds = (p: ConchavoPlayer, char: Char) => p.hand.some((c) => charOf(c) === char);

/** How many cards of this character the bot can account for outside `other`'s hand. */
export function copiesInSight(state: ConchavoState, me: ConchavoPlayer, char: Char, other?: string): number {
  const seen = new Set<number>([...me.hand, ...state.players.flatMap((p) => p.lost)]);
  for (const k of state.peeks) if (k.by === me.id && k.of !== other) seen.add(k.card);
  return [...seen].filter((c) => charOf(c) === char).length;
}

/** The rival it hurts the most to leave alone: more allies, then more coins. */
function strongest(state: ConchavoState, ids: string[], rng: Rng): string {
  const score = (id: string) => {
    const p = playerOf(state, id)!;
    return p.hand.length * 6 + p.coins + rng();
  };
  return ids.map((id) => ({ id, s: score(id) })).sort((a, b) => b.s - a.s)[0].id;
}

export interface BotAction {
  action: ActionKind;
  target: string | null;
}

export function chooseAction(state: ConchavoState, id: string, level: BotLevel, rng: Rng): BotAction {
  const me = playerOf(state, id)!;
  const style = STYLE[level];
  const options = actionsFor(state, id).filter((o) => o.enabled);
  const can = (action: ActionKind) => options.find((o) => o.action === action);
  const aim = (o: ActionOption): string | null => {
    if (o.targets.length === 0) return null;
    if (level === "easy") return pick(o.targets, rng);
    if (o.action === "trambique" || o.action === "multa") return [...o.targets].sort((a, b) => playerOf(state, b)!.coins - playerOf(state, a)!.coins)[0];
    if (o.action === "boiada") {
      // Whoever can't pay the ransom is a better target.
      const poor = o.targets.filter((t) => playerOf(state, t)!.coins < RANSOM);
      return strongest(state, poor.length > 0 ? poor : o.targets, rng);
    }
    return strongest(state, o.targets, rng);
  };
  const go = (o: ActionOption): BotAction => ({ action: o.action, target: aim(o) });

  const scandal = can("escandalo");
  if (scandal && (me.coins >= MUST_SCANDAL || rng() >= style.careless)) return go(scandal);

  // How good each action would be now, if nobody complains.
  const rivals = rivalsOf(state, id);
  const richest = Math.max(...rivals.map((r) => r.coins));
  const worth: Partial<Record<ActionKind, number>> = {
    bico: 1,
    vaquinha: 1.9,
    chapeu: 1 + rivals.filter((r) => r.coins > 0).length * 0.9,
    trambique: 0.6 + Math.min(2, richest) * 1.3,
    boiada: 4.2 + (rivals.some((r) => r.coins < RANSOM) ? 1 : 0),
    multa: 1 + (richest >= SCANDAL_COST - 2 ? Math.floor(richest / 2) * 0.9 : richest * 0.15),
    espiar: 1.5,
    // Two of the same, or somebody saw one of mine: time to shuffle things.
    benzer: new Set(me.hand.map(charOf)).size < me.hand.length ? 2.8 : state.peeks.some((k) => k.of === id) && level === "hard" ? 2.2 : 0.9,
  };
  const scored = options
    .filter((o) => o.action !== "escandalo")
    .flatMap((o) => {
      const char = ACTIONS[o.action].char;
      const honest = !char || holds(me, char);
      if (!honest) {
        // A lie that everybody can see through is not worth telling.
        if (copiesInSight(state, me, char) >= COPIES || rng() >= style.bluff) return [];
      }
      return [{ o, s: (worth[o.action] ?? 0) + rng() * (level === "easy" ? 2.5 : 0.8) - (honest ? 0 : 0.4) }];
    });
  return go(scored.sort((a, b) => b.s - a.s)[0].o);
}

export function chooseReply(state: ConchavoState, id: string, level: BotLevel, rng: Rng): Reply {
  const me = playerOf(state, id)!;
  const { pending, step } = state;
  if (!pending) return { answer: "pass" };
  const style = STYLE[level];
  const blocks = blockersFor(state, id);
  const isTarget = pending.target === id && step.k === "react";
  const claim = step.k === "block" ? { by: pending.block!.by, char: pending.block!.char } : { by: pending.actor, char: ACTIONS[pending.action].char };

  // Defends itself with the truth.
  const honest = blocks.find((c) => holds(me, c));
  if (honest && (isTarget || rng() < 0.6) && rng() >= style.careless) return { answer: "block", char: honest };

  if (canDoubt(state, id) && claim.char) {
    const sight = copiesInSight(state, me, claim.char, claim.by);
    if (sight >= COPIES && rng() >= style.careless) return { answer: "doubt" };
    // It saw all the allies of whoever is talking: it knows.
    const known = state.peeks.filter((k) => k.by === id && k.of === claim.by);
    const talker = playerOf(state, claim.by)!;
    if (level !== "easy" && known.length === talker.hand.length) return { answer: known.some((k) => charOf(k.card) === claim.char) ? "pass" : "doubt" };
    if (level !== "easy" && known.some((k) => charOf(k.card) === claim.char)) return { answer: "pass" };

    let p = style.doubt + style.count * sight;
    const lastAlly = me.hand.length === 1;
    if (isTarget && pending.action === "boiada" && lastAlly && me.coins < RANSOM) p += 0.45; // nothing to lose
    else if (lastAlly) p *= 0.4;
    if (step.k === "block" && pending.actor !== id) p *= 0.35; // not its fight
    if (step.k === "react" && !isTarget) p *= 0.6;
    if (rng() < p) return { answer: "doubt" };
  }

  // Or with a lie, when it hurts.
  const lies = blocks.filter((c) => copiesInSight(state, me, c) < COPIES);
  if (lies.length > 0 && isTarget) {
    const dying = pending.action === "boiada" && me.coins < RANSOM;
    if (rng() < style.blockBluff * (dying ? 1.6 : 0.6)) return { answer: "block", char: pick(lies, rng) };
  }
  return { answer: "pass" };
}

/** How much the bot likes to keep each character. */
const KEEP: Record<Char, number> = { sanfoneiro: 5, boiadeiro: 4.5, trambiqueiro: 4, delegada: 3.5, benzedeira: 3, fofoqueira: 2 };

/** The card it cares least about: a repeated one first, then the weakest character. */
export function worstCard(cards: number[], level: BotLevel, rng: Rng): number {
  if (level === "easy") return pick(cards, rng);
  const value = (c: number, i: number) => KEEP[charOf(c)] - (cards.some((o, j) => j < i && charOf(o) === charOf(c)) ? 10 : 0);
  return cards.map((c, i) => ({ c, v: value(c, i) })).sort((a, b) => a.v - b.v)[0].c;
}

/** Paying for the stampede is always better than losing an ally, unless the bot is careless. */
export const choosesToPay = (level: BotLevel, rng: Rng): boolean => rng() >= STYLE[level].careless;
