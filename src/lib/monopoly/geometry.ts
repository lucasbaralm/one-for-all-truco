// Geometry of the 40-square board: an 11×11 grid in which the corners are bigger (1.5 times the regular
// square). The squares go clockwise starting from the bottom right corner (start):
// bottom from right to left (1 to 9), left column from bottom to top (11 to 19), top from
// left to right (21 to 29) and right column from top to bottom (31 to 39).

import { SQUARE_COUNT } from "./editions";

/** Size of each grid track, in "units": corner, 9 squares, corner. */
export const TRACKS = [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5] as const;
export const BOARD_UNITS = TRACKS.reduce((a, b) => a + b, 0); // 12

/** Fractions (0 to 100) of the board where each track starts; the last entry is the end (100). */
const START = TRACKS.reduce<number[]>((acc, t, i) => (i === 0 ? [0] : [...acc, acc[i - 1] + (TRACKS[i - 1] / BOARD_UNITS) * 100]), []);

export type Side = "bottom" | "left" | "top" | "right" | "corner";

export interface Cell {
  /** Grid column and row (1 to 11). */
  col: number;
  row: number;
}

export function isCorner(idx: number): boolean {
  return idx % 10 === 0;
}

/** On which side of the board the square sits. */
export function sideOf(idx: number): Side {
  if (isCorner(idx)) return "corner";
  if (idx < 10) return "bottom";
  if (idx < 20) return "left";
  if (idx < 30) return "top";
  return "right";
}

/** Grid cell of square `idx` (0 = bottom right corner). */
export function cellOf(idx: number): Cell {
  if (idx < 0 || idx >= SQUARE_COUNT || !Number.isInteger(idx)) throw new Error(`casa inválida: ${idx}`);
  if (idx <= 10) return { col: 11 - idx, row: 11 };
  if (idx <= 20) return { col: 1, row: 11 - (idx - 10) };
  if (idx <= 30) return { col: 1 + (idx - 20), row: 1 };
  return { col: 11, row: 1 + (idx - 30) };
}

/** Rectangle of the square, in % of the board (left, top, width, height). */
export function rectOf(idx: number): { x: number; y: number; w: number; h: number } {
  const { col, row } = cellOf(idx);
  const w = (TRACKS[col - 1] / BOARD_UNITS) * 100;
  const h = (TRACKS[row - 1] / BOARD_UNITS) * 100;
  return { x: START[col - 1], y: START[row - 1], w, h };
}

/** Center of the square, in % of the board. */
export function centerOf(idx: number): { x: number; y: number } {
  const r = rectOf(idx);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** How many squares it takes to go from `from` to `to` following the direction of play. */
export function forwardDistance(from: number, to: number): number {
  return (to - from + SQUARE_COUNT) % SQUARE_COUNT;
}

/** Squares to cross until `to`; the piece only "walks" square by square on short moves (dice). */
export const MAX_WALK = 12;

/**
 * The path of a piece: the squares it passes going from `from` to `to`. A short forward move
 * (the dice, or an "advance" card) walks square by square; the rest (jail, "go back 3 squares") is a direct jump.
 */
export function walkPath(from: number, to: number): number[] {
  if (from === to) return [to];
  const d = forwardDistance(from, to);
  if (d > MAX_WALK) return [to];
  return Array.from({ length: d }, (_, i) => (from + i + 1) % SQUARE_COUNT);
}

/** Offset (in % of the board) of each piece when several share the same square. */
export function slotOffset(slot: number, total: number): { dx: number; dy: number } {
  if (total <= 1) return { dx: 0, dy: 0 };
  // up to 6 pieces on a 3×2 grid centered on the square
  const cols = total <= 2 ? total : 3;
  const col = slot % cols;
  const row = Math.floor(slot / cols);
  const rows = Math.ceil(total / cols);
  const step = 2.1;
  return { dx: (col - (cols - 1) / 2) * step, dy: (row - (rows - 1) / 2) * step * 1.15 };
}

/** The side of the square that faces the center of the board (where the color strip is). */
export function innerEdge(idx: number): "top" | "bottom" | "left" | "right" | null {
  switch (sideOf(idx)) {
    case "bottom":
      return "top";
    case "top":
      return "bottom";
    case "left":
      return "right";
    case "right":
      return "left";
    default:
      return null;
  }
}
