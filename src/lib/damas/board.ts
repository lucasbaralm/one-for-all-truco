// The draughts board and its moves, by the traditional Brazilian rules (8x8). Pure and with no idea of players or rooms.
//
//  • Pieces walk on the dark squares; a man moves one square forward, a king ("dama") any distance.
//  • Capturing is mandatory, men also capture backwards, and among several captures one must take the MOST pieces.
//  • Captured pieces leave the board only at the end of the move, and none can be jumped twice.
//  • A man becomes a king only if the move ENDS on the last row.
//
// Squares are 0 to 63 (row * 8 + column), row 0 on top. White starts at the bottom (rows 5 to 7) and moves up.

export type Side = "white" | "black";
export const other = (side: Side): Side => (side === "white" ? "black" : "white");

/** 0 empty, 1 white man, 2 white king, 3 black man, 4 black king. */
export type Piece = 0 | 1 | 2 | 3 | 4;
export type Board = Piece[];

export const SIZE = 8;
export const isDark = (sq: number) => (Math.floor(sq / SIZE) + (sq % SIZE)) % 2 === 1;
export const sideOf = (p: Piece): Side | null => (p === 0 ? null : p <= 2 ? "white" : "black");
export const isKing = (p: Piece) => p === 2 || p === 4;

export interface Move {
  from: number;
  /** Squares it lands on, in order (one, unless it captures several). */
  path: number[];
  captured: number[];
}

export function startBoard(): Board {
  return Array.from({ length: SIZE * SIZE }, (_, sq): Piece => {
    const row = Math.floor(sq / SIZE);
    return !isDark(sq) ? 0 : row < 3 ? 3 : row > 4 ? 1 : 0;
  });
}

const DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

/** Every square's four diagonals, worked out once: RAYS[sq][dir] = squares going away from it. */
const RAYS: readonly (readonly (readonly number[])[])[] = Array.from({ length: SIZE * SIZE }, (_, sq) =>
  DIRS.map(([dr, dc]) => {
    const out: number[] = [];
    for (let r = Math.floor(sq / SIZE) + dr, c = (sq % SIZE) + dc; r >= 0 && r < SIZE && c >= 0 && c < SIZE; r += dr, c += dc) out.push(r * SIZE + c);
    return out;
  })
);
const forward = (side: Side, dir: number) => (side === "white" ? DIRS[dir][0] < 0 : DIRS[dir][0] > 0);

/** Walks every capture sequence of the piece standing on `at` (already lifted from the board). */
function captures(board: Board, piece: Piece, side: Side, at: number, taken: number[], path: number[], from: number, out: Move[]) {
  let went = false;
  for (const ray of RAYS[at]) {
    // A king slides until the first piece; a man needs it right next to him.
    let i = 0;
    if (isKing(piece)) while (i < ray.length && board[ray[i]] === 0) i++;
    const victim = ray[i];
    if (victim === undefined || board[victim] === 0 || sideOf(board[victim]) === side || taken.includes(victim)) continue;
    for (let j = i + 1; j < ray.length && board[ray[j]] === 0; j++) {
      went = true;
      captures(board, piece, side, ray[j], [...taken, victim], [...path, ray[j]], from, out);
      if (!isKing(piece)) break;
    }
  }
  if (!went && taken.length > 0) out.push({ from, path, captured: taken });
}

/** Every legal move of `side` (captures only, and only the biggest ones, when there is any). */
export function legalMoves(board: Board, side: Side): Move[] {
  const jumps: Move[] = [];
  const walks: Move[] = [];
  for (let sq = 0; sq < board.length; sq++) {
    const piece = board[sq];
    if (sideOf(piece) !== side) continue;
    // The moving piece leaves its square: it can pass over it again in the same sequence.
    const lifted = [...board];
    lifted[sq] = 0;
    captures(lifted, piece, side, sq, [], [], sq, jumps);
    if (jumps.length > 0) continue;
    RAYS[sq].forEach((ray, dir) => {
      if (!isKing(piece) && !forward(side, dir)) return;
      for (const to of isKing(piece) ? ray : ray.slice(0, 1)) {
        if (board[to] !== 0) break;
        walks.push({ from: sq, path: [to], captured: [] });
      }
    });
  }
  if (jumps.length === 0) return walks;
  const most = Math.max(...jumps.map((m) => m.captured.length));
  return jumps.filter((m) => m.captured.length === most);
}

export const lastRow = (side: Side) => (side === "white" ? 0 : SIZE - 1);
export const landing = (move: Move) => move.path[move.path.length - 1];

export function applyMove(board: Board, move: Move): Board {
  const next = [...board];
  const piece = board[move.from];
  const side = sideOf(piece)!;
  const to = landing(move);
  next[move.from] = 0;
  for (const sq of move.captured) next[sq] = 0;
  next[to] = !isKing(piece) && Math.floor(to / SIZE) === lastRow(side) ? (side === "white" ? 2 : 4) : piece;
  return next;
}

export const crowns = (board: Board, move: Move) => !isKing(board[move.from]) && Math.floor(landing(move) / SIZE) === lastRow(sideOf(board[move.from])!);
export const countOf = (board: Board, side: Side) => board.filter((p) => sideOf(p) === side).length;

/** Name of a square as players write it: a1 is the bottom left dark corner of white. */
export const squareName = (sq: number) => `${"abcdefgh"[sq % SIZE]}${SIZE - Math.floor(sq / SIZE)}`;
