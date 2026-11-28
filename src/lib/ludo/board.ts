// Ludo board geometry: everything that is "where each square is" lives here,
// separate from the rules (engine.ts) so it can be tested and reused by the UI.
//
// The board is a 15x15 grid in the shape of a cross. Coordinates are (col, row),
// with row 0 at the top. A ring of 52 squares goes all the way around; each color enters the ring
// at its exit square, walks 51 squares and turns into its final stretch
// (5 colored squares + the "home" square in the center).

export type LudoColor = "red" | "green" | "blue" | "yellow";

// Turn order = clockwise on the board.
export const COLORS: LudoColor[] = ["red", "green", "blue", "yellow"];

export const PIECES_PER_PLAYER = 4;

// A piece's progress (relative to its color):
//  -1        → in the base (has not left yet)
//   0..50    → on the main ring (0 = the color's exit square)
//   51..55   → colored final stretch
//   56       → home (arrived)
export const IN_BASE = -1;
export const RING_LAST = 50;
export const HOME_COLUMN_START = 51;
export const FINISHED = 56;

export const RING_SIZE = 52;

export interface Cell {
  col: number;
  row: number;
}

// 52-square ring, clockwise, starting at red's exit.
export const RING: readonly Cell[] = buildRing();

function buildRing(): Cell[] {
  const cells: Cell[] = [];
  const push = (col: number, row: number) => cells.push({ col, row });

  for (let c = 1; c <= 5; c++) push(c, 6); // left arm, top row → right
  for (let r = 5; r >= 0; r--) push(6, r); // top arm, left column → up
  push(7, 0);
  push(8, 0); // top
  for (let r = 1; r <= 5; r++) push(8, r); // top arm, right column → down
  for (let c = 9; c <= 14; c++) push(c, 6); // right arm, top row → right
  push(14, 7);
  push(14, 8); // right tip
  for (let c = 13; c >= 9; c--) push(c, 8); // right arm, bottom row ← left
  for (let r = 9; r <= 14; r++) push(8, r); // bottom arm, right column → down
  push(7, 14);
  push(6, 14); // bottom
  for (let r = 13; r >= 9; r--) push(6, r); // bottom arm, left column → up
  for (let c = 5; c >= 0; c--) push(c, 8); // left arm, bottom row ← left
  push(0, 7);
  push(0, 6); // left tip
  return cells;
}

// Ring index of each color's exit square (every 13 squares).
export const START_INDEX: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  blue: 26,
  yellow: 39,
};

// Each color's final stretch: 5 squares, from the entrance to the center.
export const HOME_COLUMN: Record<LudoColor, readonly Cell[]> = {
  red: [1, 2, 3, 4, 5].map((c) => ({ col: c, row: 7 })),
  green: [1, 2, 3, 4, 5].map((r) => ({ col: 7, row: r })),
  blue: [13, 12, 11, 10, 9].map((c) => ({ col: c, row: 7 })),
  yellow: [13, 12, 11, 10, 9].map((r) => ({ col: 7, row: r })),
};

// The "home" square (center): pieces that arrived line up on the color's side.
export const CENTER: Cell = { col: 7, row: 7 };
const FINISH_DIRECTION: Record<LudoColor, { dx: number; dy: number }> = {
  red: { dx: -1, dy: 0 },
  green: { dx: 0, dy: -1 },
  blue: { dx: 1, dy: 0 },
  yellow: { dx: 0, dy: 1 },
};

// Corner (origin of the 6x6 square) of each color's base.
export const BASE_ORIGIN: Record<LudoColor, Cell> = {
  red: { col: 0, row: 0 },
  green: { col: 9, row: 0 },
  blue: { col: 9, row: 9 },
  yellow: { col: 0, row: 9 },
};

// The 4 base slots, in square units (center of the slot).
const BASE_SLOT_OFFSETS = [
  { x: 2, y: 2 },
  { x: 4, y: 2 },
  { x: 2, y: 4 },
  { x: 4, y: 4 },
];

// Safe squares: the 4 exits + the 4 stars (8 squares after each exit).
export const SAFE_RING_INDEXES: ReadonlySet<number> = new Set(
  COLORS.flatMap((c) => [START_INDEX[c], (START_INDEX[c] + 8) % RING_SIZE])
);

export function isSafeRingIndex(index: number): boolean {
  return SAFE_RING_INDEXES.has(index);
}

export function isStarRingIndex(index: number): boolean {
  return SAFE_RING_INDEXES.has(index) && !COLORS.some((c) => START_INDEX[c] === index);
}

/** Absolute ring index for a piece on the ring (progress 0..50) of the color. */
export function ringIndexOf(color: LudoColor, progress: number): number {
  return (START_INDEX[color] + progress) % RING_SIZE;
}

export function isOnRing(progress: number): boolean {
  return progress >= 0 && progress <= RING_LAST;
}

/**\n * Position (in square units, with the square's center at +0.5) of a piece.\n * `slot` is only used for the base and for arrival (several pieces share the same place).\n */
export function pieceCenter(color: LudoColor, progress: number, slot = 0): { x: number; y: number } {
  if (progress === IN_BASE) {
    const o = BASE_ORIGIN[color];
    const s = BASE_SLOT_OFFSETS[slot % BASE_SLOT_OFFSETS.length];
    return { x: o.col + s.x, y: o.row + s.y };
  }
  if (progress === FINISHED) {
    const d = FINISH_DIRECTION[color];
    // Line up perpendicular to the direction of the color's triangle, very close to the center.
    const spread = (slot - (PIECES_PER_PLAYER - 1) / 2) * 0.32;
    return {
      x: CENTER.col + 0.5 + d.dx * 0.62 + (d.dy !== 0 ? spread : 0),
      y: CENTER.row + 0.5 + d.dy * 0.62 + (d.dx !== 0 ? spread : 0),
    };
  }
  const cell = progress >= HOME_COLUMN_START
    ? HOME_COLUMN[color][progress - HOME_COLUMN_START]
    : RING[ringIndexOf(color, progress)];
  return { x: cell.col + 0.5, y: cell.row + 0.5 };
}

/** The (whole) square where the piece is, or null if it is in the base/home. */
export function cellOf(color: LudoColor, progress: number): Cell | null {
  if (progress === IN_BASE || progress === FINISHED) return null;
  return progress >= HOME_COLUMN_START
    ? HOME_COLUMN[color][progress - HOME_COLUMN_START]
    : RING[ringIndexOf(color, progress)];
}

export const BOARD_SIZE = 15;

/**\n * Rotates a point of the 15x15 grid by `quarterTurns` 90° clockwise turns,\n * used to always put the player's color in the bottom-left corner, without\n * changing any rule (display only).\n */
export function rotatePoint(x: number, y: number, quarterTurns: number): { x: number; y: number } {
  let px = x;
  let py = y;
  const turns = ((quarterTurns % 4) + 4) % 4;
  for (let i = 0; i < turns; i++) {
    const nx = BOARD_SIZE - py;
    const ny = px;
    px = nx;
    py = ny;
  }
  return { x: px, y: py };
}

export const COLOR_LABEL: Record<LudoColor, string> = {
  red: "Vermelho",
  green: "Verde",
  blue: "Azul",
  yellow: "Amarelo",
};
