import { BANCO } from "./banco";
import { MONOPOLY } from "./monopoly";
import type { Edition, EditionId, OwnableSquare, Square } from "./types";

export * from "./types";
export { BANCO, MONOPOLY };

export const EDITIONS: Record<EditionId, Edition> = { monopoly: MONOPOLY, banco: BANCO };
export const EDITION_IDS = Object.keys(EDITIONS) as EditionId[];

export const isEditionId = (x: unknown): x is EditionId => x === "monopoly" || x === "banco";
export const getEdition = (id: EditionId): Edition => EDITIONS[id];

export const SQUARE_COUNT = 40;

/** Can the square be owned (street, railroad, utility)? */
export const isOwnable = (sq: Square): sq is OwnableSquare => "price" in sq;

/** Positions of all squares of the same color group (includes itself). */
export function groupSquares(edition: Edition, group: string): number[] {
  const out: number[] = [];
  edition.squares.forEach((sq, i) => {
    if (sq.kind === "street" && sq.group === group) out.push(i);
  });
  return out;
}

/** Mortgage value of a square (half the price). */
export const mortgageValue = (sq: OwnableSquare) => Math.floor(sq.price / 2);

/** Cost of lifting the mortgage: the value plus 10% interest (in integers: 50 × 1.1 in floating point gives 56). */
export const unmortgageCost = (sq: OwnableSquare) => {
  const value = mortgageValue(sq);
  return value + Math.ceil(value / 10);
};
