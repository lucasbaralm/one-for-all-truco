// Forca text: the words are now typed by whoever chooses the round (no list or
// category; the hint is spoken on the call). Here live the text pieces: removing the accent, accepting
// only letters and spaces and building the round's word/phrase.
//
// The game compares letters WITHOUT accent: guessing "A" reveals the "Ã" in AVIÃO.

export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Most common letters in Portuguese, from most to least frequent (the automatic guess when time runs out). */
export const LETTER_ORDER = "AEOSRIDNMTCULPVGQBFHZJXKWY";

/** Minimum letters of the word/phrase and maximum characters (counting spaces). */
export const MIN_WORD_LETTERS = 2;
export const MAX_WORD_CHARS = 30;

/** The accents, after normalize("NFD"): combining marks U+0300 to U+036F. */
const COMBINING_MARKS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, "g");

/** "avião" → "AVIAO": uppercase, no accent, only A to Z (the rest is discarded). */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

export interface ParsedWord {
  /** How it shows on screen: uppercase, WITH accent, single spaces between the words. */
  word: string;
  /** One letter A to Z (no accent) per character of `word`, and " " at spaces, aligned with `word`. */
  norm: string;
}

/**
 * Reads what the chooser typed. Only letters and spaces count (accents stay); any other
 * character (number, hyphen, symbol) rejects the word, instead of changing what they meant.
 * Returns null if it is no good (too few letters, too long, strange character).
 */
export function parseWord(raw: string): ParsedWord | null {
  if (typeof raw !== "string") return null;
  const chars = [...raw.trim().toUpperCase().replace(/\s+/g, " ")];
  let word = "";
  let norm = "";
  for (const ch of chars) {
    if (ch === " ") {
      word += " ";
      norm += " ";
      continue;
    }
    const n = normalize(ch);
    if (n.length !== 1) return null;
    word += ch;
    norm += n;
  }
  if (word.length > MAX_WORD_CHARS) return null;
  if (norm.replace(/ /g, "").length < MIN_WORD_LETTERS) return null;
  return { word, norm };
}
