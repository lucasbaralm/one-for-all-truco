// Uno bots' AI. Three levels:
//  • easy: plays any possible card, at random (and sometimes forgets UNO).
//  • medium: prefers a plain card of the color it holds the most of and keeps the
//            Wild for the end; picks the most frequent color in hand.
//  • hard: the same, plus: if the next player is low on cards, it attacks (+2, +4,
//            Skip, Reverse), aims at the color the rest of the hand wants and never forgets UNO.
//
// The bot only looks at what a real player sees + its own hand.

import { UNO_COLORS, UnoColor, cardOf, isWild } from "./cards";
import { BotLevel, UnoState, currentPlayer, legalCards } from "./engine";
import { BOT_FORGET_UNO } from "./timing";

type Rng = () => number;

export type BotAction = { type: "play"; card: number; color?: UnoColor; uno: boolean } | { type: "draw" } | { type: "pass" };

/** The color the hand (without the played card) has the most cards of; with no colored card, draws at random. */
export function bestColor(hand: number[], rng: Rng): UnoColor {
  const count = new Map<UnoColor, number>(UNO_COLORS.map((c) => [c, 0]));
  for (const id of hand) {
    const c = cardOf(id).color;
    if (c) count.set(c, (count.get(c) ?? 0) + 1);
  }
  const best = Math.max(...count.values());
  if (best === 0) return UNO_COLORS[Math.floor(rng() * UNO_COLORS.length)];
  const top = UNO_COLORS.filter((c) => count.get(c) === best);
  return top[Math.floor(rng() * top.length)];
}

function nextHandSize(state: UnoState): number {
  const n = state.players.length;
  return state.players[(((state.turn + state.direction) % n) + n) % n].hand.length;
}

/** Score of a playable card for this bot (higher = better). */
function score(state: UnoState, hand: number[], id: number, level: BotLevel): number {
  const card = cardOf(id);
  const rest = hand.filter((h) => h !== id);
  const sameColor = card.color ? rest.filter((h) => cardOf(h).color === card.color).length : 0;
  let s = 0;
  if (isWild(card)) s -= 6; // keeps the Wild
  else s += sameColor; // empties the color it has the most of
  if (card.kind !== "number" && !isWild(card)) s += 0.5;
  if (level === "hard") {
    const attack = nextHandSize(state) <= 2;
    if (attack && (card.kind === "draw2" || card.kind === "wild4")) s += 12;
    else if (attack && (card.kind === "skip" || card.kind === "reverse")) s += 7;
    // At the end of the game the Wild is for using: with 2 cards, it guarantees the exit.
    if (isWild(card) && hand.length <= 2) s += 9;
  }
  return s;
}

export function chooseBotAction(state: UnoState, botId: string, level: BotLevel, rng: Rng = Math.random): BotAction {
  const me = currentPlayer(state);
  if (!me || me.id !== botId) return { type: "pass" };

  const legal = legalCards(state, botId);
  // Drew a playable card: plays it (easy sometimes passes).
  if (state.pendingDrawn !== null) {
    if (legal.length === 0 || (level === "easy" && rng() < 0.3)) return { type: "pass" };
  } else if (legal.length === 0) {
    return { type: "draw" };
  }

  let pick: number;
  if (level === "easy") {
    pick = legal[Math.floor(rng() * legal.length)];
  } else {
    // best score; a tie draws at random
    const scored = legal.map((id) => ({ id, s: score(state, me.hand, id, level) }));
    const best = Math.max(...scored.map((x) => x.s));
    const top = scored.filter((x) => x.s === best);
    pick = top[Math.floor(rng() * top.length)].id;
  }

  const remaining = me.hand.filter((h) => h !== pick);
  const card = cardOf(pick);
  const color = isWild(card) ? bestColor(remaining, rng) : undefined;
  // Will be left with 1 card: shouts UNO along with the play (unless it "forgets").
  const uno = remaining.length === 1 && rng() >= BOT_FORGET_UNO[level];
  return { type: "play", card: pick, color, uno };
}
