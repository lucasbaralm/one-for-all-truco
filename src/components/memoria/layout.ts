// How the cards fill the space: always complete rows, with the number of columns that makes the cards the largest. Pure,
// so the test can check every size of board on every screen.

export interface BoardLayout {
  cols: number;
  rows: number;
  cardW: number;
  cardH: number;
  gap: number;
}

/** A card is never wider than tall, nor taller than this times its width. */
export const MAX_RATIO = 1.25;

export function boardLayout(cards: number, width: number, height: number): BoardLayout {
  const gap = Math.max(4, Math.min(10, Math.round(Math.min(width, height) * 0.014)));
  let best: BoardLayout = { cols: cards, rows: 1, cardW: 0, cardH: 0, gap };
  for (let cols = 1; cols <= cards; cols++) {
    if (cards % cols !== 0) continue;
    const rows = cards / cols;
    const maxW = (width - gap * (cols - 1)) / cols;
    const maxH = (height - gap * (rows - 1)) / rows;
    const cardW = Math.floor(Math.max(0, Math.min(maxW, maxH)));
    const cardH = Math.floor(Math.max(0, Math.min(maxH, cardW * MAX_RATIO)));
    if (cardW * cardH > best.cardW * best.cardH) best = { cols, rows, cardW, cardH, gap };
  }
  return best;
}

/** Where the arrow keys take the focus from card `at` (the same card at an edge). */
export function neighbor(at: number, key: string, cols: number, cards: number): number {
  const col = at % cols;
  if (key === "ArrowLeft") return col > 0 ? at - 1 : at;
  if (key === "ArrowRight") return col < cols - 1 ? at + 1 : at;
  if (key === "ArrowUp") return at >= cols ? at - cols : at;
  if (key === "ArrowDown") return at + cols < cards ? at + cols : at;
  return at;
}
