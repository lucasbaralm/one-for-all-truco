// Damas bots: a plain alpha-beta search over the real rules. The level is how far it looks (and how often easy plays
// anything); a cap on positions keeps a turn short on the room server.

import { Board, Move, SIZE, Side, applyMove, isKing, legalMoves, other, sideOf } from "./board";
import type { BotLevel } from "./engine";

type Rng = () => number;

export const LEVEL: Record<BotLevel, { depth: number; nodes: number; random: number }> = {
  easy: { depth: 1, nodes: 500, random: 0.35 },
  medium: { depth: 3, nodes: 4000, random: 0.05 },
  hard: { depth: 7, nodes: 30_000, random: 0 },
};

const WIN = 100_000;

/** How good the board is for `side`: material, men advanced, the back row guarded and the center. */
export function evaluate(board: Board, side: Side): number {
  let score = 0;
  for (let sq = 0; sq < board.length; sq++) {
    const p = board[sq];
    const owner = sideOf(p);
    if (!owner) continue;
    const row = Math.floor(sq / SIZE);
    const col = sq % SIZE;
    const advance = owner === "white" ? SIZE - 1 - row : row;
    let v = isKing(p) ? 310 : 100 + advance * 4 + (advance === 0 ? 9 : 0);
    if (col >= 2 && col <= 5 && row >= 2 && row <= 5) v += 5;
    score += owner === side ? v : -v;
  }
  return score;
}

function search(board: Board, side: Side, depth: number, alpha: number, beta: number, budget: { nodes: number }): number {
  budget.nodes--;
  const moves = legalMoves(board, side);
  if (moves.length === 0) return -WIN - depth;
  // Never stops in the middle of an exchange: with a capture on the board it looks one more step.
  if (budget.nodes <= 0 || (depth <= 0 && moves[0].captured.length === 0)) return evaluate(board, side);
  let best = -Infinity;
  for (const m of moves) {
    best = Math.max(best, -search(applyMove(board, m), other(side), depth - 1, -beta, -Math.max(alpha, best), budget));
    if (best >= beta) break;
  }
  return best;
}

/** `seen` = positions already on the board in this match (see engine.ts): whoever is ahead doesn't walk in circles. */
export function chooseMove(board: Board, side: Side, level: BotLevel, rng: Rng, seen: (after: Board) => number = () => 0): Move {
  const moves = legalMoves(board, side);
  const { depth, nodes, random } = LEVEL[level];
  if (moves.length === 1) return moves[0];
  if (rng() < random) return moves[Math.floor(rng() * moves.length)];
  // Deeper and deeper while there is budget: the last complete depth decides.
  const budget = { nodes };
  let scored = moves.map((m) => ({ m, s: 0 }));
  for (let d = 1; d <= depth && budget.nodes > 0; d++) {
    const round = scored.map(({ m }) => ({ m, s: -search(applyMove(board, m), other(side), d - 1, -Infinity, Infinity, budget) }));
    if (budget.nodes <= 0 && d > 1) break;
    scored = round.sort((a, b) => b.s - a.s);
  }
  if (evaluate(board, side) > 60) scored = scored.map(({ m, s }) => ({ m, s: s - seen(applyMove(board, m)) * 40 })).sort((a, b) => b.s - a.s);
  const top = scored.filter((x) => x.s >= scored[0].s - 3);
  return top[Math.floor(rng() * top.length)].m;
}
