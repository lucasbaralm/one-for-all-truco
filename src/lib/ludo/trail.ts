// Path a piece walked (or will walk): the centers of the squares, one by
// one, in units of the "canonical" board (before rotating for display). The screen
// draws this as the trail of the last move and as a preview on mouse hover.

import { IN_BASE, LudoColor, pieceCenter } from "./board";

export interface TrailPoint {
  x: number;
  y: number;
}

export function trailPoints(color: LudoColor, piece: number, from: number, to: number): TrailPoint[] {
  // Leaving the base: from the piece's place in the base to the exit square.
  if (from === IN_BASE) return [pieceCenter(color, IN_BASE, piece), pieceCenter(color, to, piece)];
  const points: TrailPoint[] = [];
  for (let p = from; p <= to; p++) points.push(pieceCenter(color, p, piece));
  return points;
}

/** Points in the format of the SVG `points` attribute. */
export const toSvgPoints = (points: TrailPoint[], map: (p: TrailPoint) => TrailPoint = (p) => p) =>
  points
    .map(map)
    .map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)
    .join(" ");
