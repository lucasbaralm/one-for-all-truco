// Building dominoes matches for the tests: hands, line, boneyard and turn exactly as asked
// (instead of relying on the shuffle). Not a test file: imported by the *.test.ts files.

import { DominoState, PlacedTile, createLobby, joinLobby, sideCount, startGame } from "./engine";
import { TILES, tileId } from "./tiles";

/** Tile id from its two numbers. */
export const T = (a: number, b: number) => tileId(a, b);

export function must<R extends { ok: boolean }>(r: R): Extract<R, { ok: true }> {
  if (!r.ok) throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r as Extract<R, { ok: true }>;
}

export const ids = (n: number) => ["a", "b", "c", "d"].slice(0, n);

export function lobby(players: string[]): DominoState {
  let s = createLobby();
  for (const id of players) s = must(joinLobby(s, { id, name: id.toUpperCase() })).state;
  return s;
}

/** A line from its numbers in line order: [[6,6],[6,3]] is 6-6 then 6-3 with 3 open on the right. */
export function line(pairs: [number, number][]): PlacedTile[] {
  for (let i = 1; i < pairs.length; i++) if (pairs[i - 1][1] !== pairs[i][0]) throw new Error(`linha quebrada em ${i}`);
  return pairs.map(([left, right]) => ({ tile: tileId(left, right), left, right }));
}

export interface GameSpec {
  /** Hand of each player, in seat order. */
  hands: Record<string, number[]>;
  /** The line in line order (see `line`). */
  chain?: [number, number][];
  /** Index of the first tile in the line (default: 0). */
  start?: number;
  /** Boneyard (the next tile is the LAST one). Default: every tile left over with 2 or 3 players; empty with 4. */
  boneyard?: number[];
  turn?: number;
  scores?: number[];
  target?: number;
  opening?: number | null;
  handNumber?: number;
  lacks?: Record<string, number[]>;
}

/** A running hand with the given hands, line and turn. */
export function game(spec: GameSpec): DominoState {
  const players = Object.keys(spec.hands);
  const chain = line(spec.chain ?? []);
  const given = [...Object.values(spec.hands).flat(), ...chain.map((p) => p.tile)];
  if (new Set(given).size !== given.length) throw new Error("teste usou a MESMA pedra duas vezes");
  const started = must(startGame(lobby(players), () => 0)).state;
  const used = new Set(given);
  const rest = TILES.map((t) => t.id).filter((id) => !used.has(id));
  return {
    ...started,
    players: started.players.map((p) => ({ ...p, hand: spec.hands[p.id] })),
    chain,
    start: spec.start ?? 0,
    boneyard: spec.boneyard ?? (players.length === 4 ? [] : rest),
    turn: spec.turn ?? 0,
    scores: spec.scores ?? Array.from({ length: sideCount(players.length) }, () => 0),
    target: spec.target ?? 6,
    opening: spec.opening ?? null,
    handNumber: spec.handNumber ?? 2,
    lacks: spec.lacks ?? {},
    events: [],
    stats: {},
  };
}

/** Every tile of the game (hands + line + boneyard): always the 28, never repeated. */
export const allTiles = (s: DominoState) => [...s.players.flatMap((p) => p.hand), ...s.chain.map((p) => p.tile), ...s.boneyard];
