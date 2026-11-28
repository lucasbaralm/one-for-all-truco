// The Uno deck (108 cards) and what says whether a card can be played on top
// of another. Each physical card has a fixed id (0 to 107): the server and the screens only
// exchange ids, and each player's hand is a server secret (engine.toView).
//
// Per color: one 0, two of each 1 to 9, two Skip, two Reverse, two +2 (25 cards × 4)
// + 4 Wilds + 4 Wild +4s.

export type UnoColor = "red" | "yellow" | "green" | "blue";
export const UNO_COLORS: readonly UnoColor[] = ["red", "yellow", "green", "blue"];

export type UnoKind = "number" | "skip" | "reverse" | "draw2" | "wild" | "wild4";

export interface UnoCard {
  id: number;
  kind: UnoKind;
  /** null on wilds (the color is whatever the player chooses when playing). */
  color: UnoColor | null;
  /** Only on number cards. */
  value: number | null;
}

export const DECK_SIZE = 108;

function buildDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  const add = (kind: UnoKind, color: UnoColor | null, value: number | null) => deck.push({ id: deck.length, kind, color, value });
  for (const color of UNO_COLORS) {
    add("number", color, 0);
    for (let v = 1; v <= 9; v++) {
      add("number", color, v);
      add("number", color, v);
    }
    for (const kind of ["skip", "reverse", "draw2"] as const) {
      add(kind, color, null);
      add(kind, color, null);
    }
  }
  for (let i = 0; i < 4; i++) add("wild", null, null);
  for (let i = 0; i < 4; i++) add("wild4", null, null);
  return deck;
}

export const DECK: readonly UnoCard[] = buildDeck();

export const cardOf = (id: number): UnoCard => DECK[id];
export const isWild = (card: UnoCard) => card.kind === "wild" || card.kind === "wild4";

/**
 * Does the card match the top? A Wild always matches (the +4 has one more rule,
 * which depends on the hand: see engine.legalCards); the others match by current color,
 * same number or same symbol (Skip on Skip...).
 */
export function matches(card: UnoCard, top: UnoCard, currentColor: UnoColor): boolean {
  if (isWild(card)) return true;
  if (card.color === currentColor) return true;
  if (card.kind === "number") return top.kind === "number" && top.value === card.value;
  return card.kind === top.kind;
}

/** Points of the card left in hand (end-of-game scoreboard). */
export function cardPoints(card: UnoCard): number {
  if (card.kind === "number") return card.value ?? 0;
  return isWild(card) ? 50 : 20;
}

const KIND_RANK: Record<UnoKind, number> = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };

/** Hand order on screen: by color (wilds last), numbers before symbols, and by number. */
export function compareCards(a: number, b: number): number {
  const ca = cardOf(a);
  const cb = cardOf(b);
  const colorA = ca.color ? UNO_COLORS.indexOf(ca.color) : UNO_COLORS.length;
  const colorB = cb.color ? UNO_COLORS.indexOf(cb.color) : UNO_COLORS.length;
  return colorA - colorB || KIND_RANK[ca.kind] - KIND_RANK[cb.kind] || (ca.value ?? 0) - (cb.value ?? 0) || a - b;
}

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
