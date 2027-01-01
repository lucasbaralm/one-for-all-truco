// The word catalog with fixed ids (the state stores only the id) and the rule for "is this guess right?".

import { answerKeys, editDistance, titleKey, tolerance } from "@/lib/mimica/titles";
import { WORDS_BY_LEVEL, WORD_LEVELS, WordLevel } from "./words";

export type { WordLevel };

export interface Word {
  id: number;
  /** What the person draws. */
  text: string;
  /** Every accepted name (the first one is `text`). */
  names: readonly string[];
  level: WordLevel;
}

export const WORDS: readonly Word[] = WORD_LEVELS.flatMap((level) => WORDS_BY_LEVEL[level].map((entry) => ({ entry, level }))).map(({ entry, level }, id) => {
  const names = entry.split("|");
  return { id, text: names[0], names, level };
});

export const wordOf = (id: number | null | undefined): Word | undefined => (id === null || id === undefined ? undefined : WORDS[id]);

export const IDS_BY_LEVEL: Record<WordLevel, readonly number[]> = {
  easy: WORDS.filter((w) => w.level === "easy").map((w) => w.id),
  medium: WORDS.filter((w) => w.level === "medium").map((w) => w.id),
  hard: WORDS.filter((w) => w.level === "hard").map((w) => w.id),
};

const KEYS_BY_ID: readonly string[][] = WORDS.map((w) => [...new Set(w.names.flatMap(answerKeys))]);
const OWNER_OF_KEY = new Map<string, number>();
KEYS_BY_ID.forEach((keys, id) => {
  for (const k of keys) if (!OWNER_OF_KEY.has(k)) OWNER_OF_KEY.set(k, id);
});

export type GuessResult = "right" | "close" | "wrong";

/** How far a guess may be to earn the "quase!" (only the guesser sees it). */
const closeDistance = (length: number) => (length >= 8 ? 3 : length >= 5 ? 2 : 1);

/**
 * Accents, case, spaces and punctuation don't matter and a longer word forgives one small typo, except when the guess is
 * exactly another word of the catalog: "caneca" is one letter away from "caneta", and it is not a typo.
 */
export function judgeGuess(guess: string, word: Word): GuessResult {
  const g = titleKey(guess);
  if (!g) return "wrong";
  const keys = KEYS_BY_ID[word.id];
  if (keys.includes(g)) return "right";
  const owner = OWNER_OF_KEY.get(g);
  const another = owner !== undefined && owner !== word.id;
  if (!another && keys.some((k) => editDistance(g, k, tolerance(k.length)) <= tolerance(k.length))) return "right";
  return keys.some((k) => editDistance(g, k, closeDistance(k.length)) <= closeDistance(k.length)) ? "close" : "wrong";
}

const isGlyph = (ch: string) => /[\p{L}\p{N}]/u.test(ch);

/** Positions of the letters in the word (what a hint may open). */
export const letterSlots = (text: string): number[] => [...text].flatMap((ch, i) => (isGlyph(ch) ? [i] : []));

/** The word as the guessers see it: null = hidden letter; spaces and hyphens show; `open` = positions already revealed. */
export function wordPattern(text: string, open: readonly number[], all = false): (string | null)[] {
  return [...text].map((ch, i) => (!isGlyph(ch) || all || open.includes(i) ? ch : null));
}

export function wordShape(text: string): { words: number; letters: number } {
  return { words: text.split(/[\s-]+/).filter((w) => [...w].some(isGlyph)).length, letters: letterSlots(text).length };
}
