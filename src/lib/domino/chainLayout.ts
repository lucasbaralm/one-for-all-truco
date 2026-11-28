// Where each tile of the line goes on the table: a PURE function (chain + the table's
// aspect ratio in, tile rectangles out), so the snake can be tested without a browser.
//
// The model, in "units" (1 unit = the short side of a tile; a tile is 2 x 1):
//  • The first tile of the hand sits at the origin, in row 0. The right arm grows to the
//    right and its rows go DOWN; the left arm grows to the left and its rows go UP. So the
//    two arms never meet: row k of the right arm lives in the band [2k-1, 2k+1], row -k of
//    the left arm in [-2k-1, -2k+1], and both arms share only row 0, each on its own side.
//  • In a row, a regular tile takes 2 x 1 and a double goes crosswise, 1 x 2.
//  • A tile that would get too close to the row's edge (always leaving 1 unit free for a
//    turn) turns instead: it stands up (1 x 2) in the corner, reaching into the next row,
//    and the next tile goes right under it, running the other way. At a corner a double
//    stays in line with the snake (there is no room to put it across).
//  • The row length W is searched: every candidate is laid out and the one that makes the
//    tiles biggest inside the box wins (ties: the longer row, fewer turns). Then the whole
//    drawing is scaled uniformly and centered in a normalized box.
//
// Output coordinates are fractions of the box: x and w of its width, y and h of its height.

export interface ChainTileInput {
  /** Number on the left of the tile, in line order. */
  left: number;
  /** Number on the right of the tile, in line order. */
  right: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Dir = "R" | "L" | "D" | "U";

export interface UnitTile extends Rect {
  /** Index in the chain. */
  index: number;
  /** Standing up (numbers on top and bottom) instead of lying down (left and right). */
  vertical: boolean;
  /** Number drawn on the left (lying) or on top (standing). */
  first: number;
  /** Number drawn on the right (lying) or at the bottom (standing). */
  second: number;
  double: boolean;
  /** A double placed across the line. */
  cross: boolean;
  /** Direction the line keeps going after this tile (toward the open end of its arm). */
  out: Dir;
}

export type LaidTile = UnitTile;

export interface ChainLayout {
  tiles: LaidTile[];
  /** Half of each end tile on the open side (where the next tile attaches), for the end buttons. */
  ends: { left: Rect; right: Rect } | null;
  /** Short side of a tile as a fraction of the box height. */
  unit: number;
  /** Row length (in units) that won the search. */
  width: number;
}

export interface LayoutOptions {
  /** Empty margin around the drawing, as a fraction of the box height. */
  pad?: number;
  /** Largest tile allowed: unit as a fraction of the box height. */
  maxUnit?: number;
  /** Largest tile allowed: unit as a fraction of the box width. */
  maxUnitOfWidth?: number;
}

export const MIN_ROW = 6;
export const MAX_ROW = 60;

/** The snake in units for a given row length `W` (row spans [-W/2, W/2]). Exported for tests. */
export function layoutUnits(chain: ChainTileInput[], start: number, W: number): UnitTile[] {
  if (chain.length === 0) return [];
  const xMin = -W / 2;
  const xMax = W / 2;
  const out: UnitTile[] = [];

  const first = chain[start];
  const firstDouble = first.left === first.right;
  out.push(
    firstDouble
      ? { index: start, x: -0.5, y: -1, w: 1, h: 2, vertical: true, first: first.left, second: first.right, double: true, cross: true, out: "R" }
      : { index: start, x: -1, y: -0.5, w: 2, h: 1, vertical: false, first: first.left, second: first.right, double: false, cross: false, out: "R" }
  );

  // One arm: `step` is +1 (right arm, rows go down) or -1 (left arm, rows go up).
  const arm = (indices: number[], step: 1 | -1) => {
    let dir: 1 | -1 = step; // horizontal direction of the current row
    const v = step; // vertical direction of every turn
    let x = step === 1 ? (firstDouble ? 0.5 : 1) : firstDouble ? -0.5 : -1;
    let rowY = 0;
    let justTurned = false;
    for (const index of indices) {
      const p = chain[index];
      // Number touching the previous tile (incoming) and the one left open (outgoing).
      const incoming = step === 1 ? p.left : p.right;
      const outgoing = step === 1 ? p.right : p.left;
      const dbl = p.left === p.right;
      const lying = (w: number, cross: boolean): UnitTile => {
        const left = dir === 1 ? x : x - w;
        const h = cross ? 2 : 1;
        return {
          index,
          x: left,
          y: rowY - h / 2,
          w,
          h,
          vertical: cross,
          first: cross ? incoming : dir === 1 ? incoming : outgoing,
          second: cross ? outgoing : dir === 1 ? outgoing : incoming,
          double: dbl,
          cross,
          out: dir === 1 ? "R" : "L",
        };
      };
      if (justTurned) {
        // Right under (or over) the corner tile, running the other way, always lying in line.
        out.push(lying(2, false));
        x += 2 * dir;
        justTurned = false;
        continue;
      }
      const w = dbl ? 1 : 2;
      const fits = dir === 1 ? x + w + 1 <= xMax + 1e-9 : x - w - 1 >= xMin - 1e-9;
      if (fits) {
        out.push(lying(w, dbl));
        x += w * dir;
        continue;
      }
      // Corner: the tile stands up and reaches into the next row.
      const colX = dir === 1 ? x : x - 1;
      out.push({
        index,
        x: colX,
        y: v === 1 ? rowY - 0.5 : rowY - 1.5,
        w: 1,
        h: 2,
        vertical: true,
        first: v === 1 ? incoming : outgoing,
        second: v === 1 ? outgoing : incoming,
        double: dbl,
        cross: false,
        out: v === 1 ? "D" : "U",
      });
      rowY += 2 * v;
      x = dir === 1 ? x + 1 : x - 1;
      dir = (dir === 1 ? -1 : 1) as 1 | -1;
      justTurned = true;
    }
  };

  arm(
    Array.from({ length: chain.length - 1 - start }, (_, i) => start + 1 + i),
    1
  );
  arm(
    Array.from({ length: start }, (_, i) => start - 1 - i),
    -1
  );
  return out.sort((a, b) => a.index - b.index);
}

/** Half of a tile on the side the line leaves it (where the next tile attaches). */
function openHalf(t: Rect, dir: Dir): Rect {
  switch (dir) {
    case "R":
      return { x: t.x + t.w / 2, y: t.y, w: t.w / 2, h: t.h };
    case "L":
      return { x: t.x, y: t.y, w: t.w / 2, h: t.h };
    case "D":
      return { x: t.x, y: t.y + t.h / 2, w: t.w, h: t.h / 2 };
    case "U":
      return { x: t.x, y: t.y, w: t.w, h: t.h / 2 };
  }
}

function bbox(tiles: Rect[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of tiles) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
    maxX = Math.max(maxX, t.x + t.w);
    maxY = Math.max(maxY, t.y + t.h);
  }
  return { minX, minY, w: maxX - minX, h: maxY - minY };
}

/** Lays the line out inside a box with this aspect ratio (width / height). */
export function layoutChain(chain: ChainTileInput[], start: number, aspect: number, opts: LayoutOptions = {}): ChainLayout {
  const A = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.6;
  const pad = opts.pad ?? 0.04;
  const maxUnit = Math.min(opts.maxUnit ?? 0.15, (opts.maxUnitOfWidth ?? 0.1) * A);
  if (chain.length === 0) return { tiles: [], ends: null, unit: maxUnit, width: MAX_ROW };
  const s0 = Math.max(0, Math.min(chain.length - 1, start));

  let best: { tiles: UnitTile[]; s: number; W: number } | null = null;
  for (let W = MIN_ROW; W <= MAX_ROW; W++) {
    const tiles = layoutUnits(chain, s0, W);
    const b = bbox(tiles);
    const s = Math.min((A - 2 * pad) / b.w, (1 - 2 * pad) / b.h, maxUnit);
    // Ties keep the longer row (fewer turns, steadier as the line grows).
    if (!best || s >= best.s - 1e-9) best = { tiles, s, W };
  }
  const { tiles, s, W } = best!;
  const b = bbox(tiles);
  const offX = (A - b.w * s) / 2;
  const offY = (1 - b.h * s) / 2;
  const norm = (r: Rect): Rect => ({ x: ((r.x - b.minX) * s + offX) / A, y: (r.y - b.minY) * s + offY, w: (r.w * s) / A, h: r.h * s });

  const laid = tiles.map((t) => ({ ...t, ...norm(t) }));
  const firstTile = tiles.find((t) => t.index === s0)!;
  const leftTile = tiles.find((t) => t.index === 0)!;
  const rightTile = tiles.find((t) => t.index === chain.length - 1)!;
  const ends = {
    left: norm(openHalf(leftTile, leftTile === firstTile ? "L" : leftTile.out)),
    right: norm(openHalf(rightTile, rightTile === firstTile ? "R" : rightTile.out)),
  };
  return { tiles: laid, ends, unit: s, width: W };
}
