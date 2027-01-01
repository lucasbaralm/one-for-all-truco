// What the screen needs to play a move by hand: which pieces can move, where the next step can land, and pieces that keep
// their identity from one board to the next (so they slide instead of blinking). Pure; the rules are in board.ts.

import { Board, Move, Piece, landing, sideOf } from "./board";

/** The pieces that can move now. */
export const origins = (moves: readonly Move[]): number[] => [...new Set(moves.map((m) => m.from))];

/** The legal moves that begin like this. */
const matching = (moves: readonly Move[], from: number, path: readonly number[]) => moves.filter((m) => m.from === from && path.every((sq, i) => m.path[i] === sq));

/** Where the piece can land next, after the squares of `path`. */
export const nextSteps = (moves: readonly Move[], from: number, path: readonly number[]): number[] =>
  [...new Set(matching(moves, from, path).flatMap((m) => (m.path.length > path.length ? [m.path[path.length]] : [])))];

/** The pieces jumped so far (each jump takes one). */
export const takenBy = (moves: readonly Move[], from: number, path: readonly number[]): number[] => matching(moves, from, path)[0]?.captured.slice(0, path.length) ?? [];

export const isWhole = (moves: readonly Move[], from: number, path: readonly number[]): boolean => matching(moves, from, path).some((m) => m.path.length === path.length);

/**
 * The path after touching (or dropping the piece on) `to`: the next step, or straight to the end when only one way leads
 * there. null = the piece can't go there.
 */
export function pathTo(moves: readonly Move[], from: number, path: readonly number[], to: number): number[] | null {
  if (nextSteps(moves, from, path).includes(to)) return [...path, to];
  const ways = matching(moves, from, path).filter((m) => landing(m) === to);
  return ways.length === 1 ? [...ways[0].path] : null;
}

// ── The pieces on the screen ───────────────────────────────────────────────

export interface Shown {
  id: number;
  sq: number;
  piece: Piece;
  /** Already jumped, leaves at the end of the move. */
  taken: boolean;
}

/** The pieces of `board`: whoever was already on the same square stays the same piece. */
export function settlePieces(before: readonly Shown[], board: Board): Shown[] {
  let next = before.reduce((n, p) => Math.max(n, p.id), 0);
  return board
    .flatMap((piece, sq): Shown[] => {
      if (piece === 0) return [];
      const same = before.find((p) => p.sq === sq && !p.taken && sideOf(p.piece) === sideOf(piece));
      return [{ id: same?.id ?? ++next, sq, piece, taken: false }];
    })
    .sort((a, b) => a.id - b.id);
}

/** Jump number `i` of the move. */
export function hopPieces(pieces: readonly Shown[], move: Move, i: number): Shown[] {
  const from = i === 0 ? move.from : move.path[i - 1];
  return pieces.map((p) => (p.taken ? p : p.sq === from ? { ...p, sq: move.path[i] } : p.sq === move.captured[i] ? { ...p, taken: true } : p));
}
