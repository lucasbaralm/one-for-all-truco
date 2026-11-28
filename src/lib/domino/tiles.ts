// The 28 tiles of a double-six set. Each tile has a fixed id (0..27) and its two pip
// values with a <= b. Everything else in the game (hands, boneyard, the line) stores
// only ids; the pips come from here.

export interface Tile {
  id: number;
  a: number;
  b: number;
}

export const MAX_PIP = 6;

export const TILES: readonly Tile[] = (() => {
  const out: Tile[] = [];
  for (let a = 0; a <= MAX_PIP; a++) for (let b = a; b <= MAX_PIP; b++) out.push({ id: out.length, a, b });
  return out;
})();

export const TILE_COUNT = TILES.length; // 28

export const tileOf = (id: number): Tile => TILES[id];

/** Id of the tile with these two numbers (in any order). */
export function tileId(x: number, y: number): number {
  const a = Math.min(x, y);
  const b = Math.max(x, y);
  return TILES.findIndex((t) => t.a === a && t.b === b);
}

export const isDouble = (id: number) => TILES[id].a === TILES[id].b;

/** Sum of the two halves. */
export const pipsOf = (id: number) => TILES[id].a + TILES[id].b;

/** "a-b" with the smaller number first: the E2E hook of each tile (data-domino-tile). */
export const tileKey = (id: number) => `${TILES[id].a}-${TILES[id].b}`;

export const hasNumber = (id: number, n: number) => TILES[id].a === n || TILES[id].b === n;

/** The other half of the tile, given one of its numbers. */
export const otherHalf = (id: number, n: number) => (TILES[id].a === n ? TILES[id].b : TILES[id].a);

export const DOUBLE_SIX = tileId(6, 6);

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Order used to show a hand: by the smaller half, then the larger one. */
export const compareTiles = (x: number, y: number) => TILES[x].a - TILES[y].a || TILES[x].b - TILES[y].b;
