// History of a match's events ("Zeca rolou 6", "Bia capturou uma peça sua"):
// what happens too fast to read in a 2-second notice gets recorded
// here. Each game turns state changes into entries (see each one's feed.ts);
// this module only keeps the list, with a limit.

export type FeedTone = "info" | "good" | "bad" | "special";

export interface FeedEntry {
  id: number;
  text: string;
  tone: FeedTone;
  /** Highlight color (that of the player who took the action). */
  color?: string;
}

/** What each game produces; the id is given when storing. */
export type FeedInput = Omit<FeedEntry, "id">;

/** How many entries the list keeps (the oldest leave first). */
export const FEED_MAX = 40;

let seq = 0;

/** Appends entries (in the given order) to the end of the list and trims the excess from the start. */
export function appendEntries(list: FeedEntry[], add: FeedInput[], max = FEED_MAX): FeedEntry[] {
  if (add.length === 0) return list;
  const next = [...list, ...add.map((e) => ({ ...e, id: ++seq }))];
  return next.length > max ? next.slice(next.length - max) : next;
}
