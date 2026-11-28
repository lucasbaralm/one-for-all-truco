// The Mímica catalog: the 600 songs (300 from Brazil + 300 from the world), each with a fixed id.
// Ids are the position in the list (0 to 299 Brazil, 300 to 599 world): the game state stores only the id,
// and the card handed to the player is built from it.

import { BR_SONGS, WORLD_SONGS } from "./songs";
import { answerKeys, editDistance, titleKey, tolerance } from "./titles";

export type SongKind = "br" | "world";

export interface Song {
  id: number;
  /** What the song is called (what counts as a correct guess). Anything in parentheses is just extra. */
  title: string;
  artist: string;
  kind: SongKind;
}

export const SONGS: readonly Song[] = [
  ...BR_SONGS.map(([title, artist], i): Song => ({ id: i, title, artist, kind: "br" })),
  ...WORLD_SONGS.map(([title, artist], i): Song => ({ id: BR_SONGS.length + i, title, artist, kind: "world" })),
];

export const songOf = (id: number | null | undefined): Song | undefined => (id === null || id === undefined ? undefined : SONGS[id]);

/** The ids of each side: the card draws from them. */
export const IDS_BY_KIND: Record<SongKind, readonly number[]> = {
  br: SONGS.filter((s) => s.kind === "br").map((s) => s.id),
  world: SONGS.filter((s) => s.kind === "world").map((s) => s.id),
};

/** The accepted ways of writing each song's answer (computed once) and which side each belongs to. */
const KEYS_BY_ID: readonly string[][] = SONGS.map((s) => answerKeys(s.title));
const OWNER_OF_KEY = new Map<string, number>();
KEYS_BY_ID.forEach((keys, id) => {
  for (const k of keys) if (!OWNER_OF_KEY.has(k)) OWNER_OF_KEY.set(k, id);
});

/**
 * Does the guess match the song? Ignores accents, case and punctuation and forgives a small typo, but only if
 * the guess is not EXACTLY the title of another catalog song: "Love Yourself" is one letter away from
 * "Lose Yourself", and guessing one must not hit the other.
 */
export function isCorrectGuess(guess: string, song: Song): boolean {
  const g = titleKey(guess);
  if (!g) return false;
  const keys = KEYS_BY_ID[song.id];
  if (keys.includes(g)) return true;
  const owner = OWNER_OF_KEY.get(g);
  if (owner !== undefined && owner !== song.id) return false;
  return keys.some((k) => editDistance(g, k, tolerance(k.length)) <= tolerance(k.length));
}
