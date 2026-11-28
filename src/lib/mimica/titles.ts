// Mímica title text: comparing the guess with the answer (accent-free, punctuation-free, with
// typo tolerance) and building the "pattern" that guessers see (one box per letter).
//
// The answer for "Habits (Stay High)" counts as "Habits", as "Habits Stay High" and as "habits stay hight":
// what comes in parentheses is an extra, nobody is required to type it.

const COMBINING_MARKS = /[̀-ͯ]/g;

/** "Coração Partido!" → "coracaopartido": lowercase, no accents, only letters and digits, no spaces. */
export function titleKey(text: string): string {
  return text.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** The title without what comes in parentheses ("Habits (Stay High)" → "Habits"). This is what shows in the boxes. */
export function mainTitle(title: string): string {
  const main = title.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  return main || title.trim();
}

/** "&" can be said "e", "and" or not said at all. */
const AMPERSAND_WORDS = ["", "e", "and", "y"];

function keysOf(text: string): string[] {
  if (!text.includes("&")) return [titleKey(text)];
  return AMPERSAND_WORDS.map((w) => titleKey(text.replace(/&/g, ` ${w} `)));
}

/** All the ways of writing the answer (no duplicates, no empties). */
export function answerKeys(title: string): string[] {
  const keys = new Set([...keysOf(mainTitle(title)), ...keysOf(title)]);
  keys.delete("");
  return [...keys];
}

/** How many typos each answer length accepts (none for short ones: "Lover" ≠ "Lovers"). */
export function tolerance(length: number): number {
  return length >= 14 ? 2 : length >= 6 ? 1 : 0;
}

/** Edit distance (insert/remove/swap one letter), stopping as soon as it goes past `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

/** Does the guess match the title? Ignores accents, capitalization, punctuation and spaces, and forgives a small typo. */
export function matchesTitle(guess: string, title: string): boolean {
  const g = titleKey(guess);
  if (!g) return false;
  return answerKeys(title).some((k) => g === k || editDistance(g, k, tolerance(k.length)) <= tolerance(k.length));
}

const isGlyph = (ch: string) => /[\p{L}\p{N}]/u.test(ch);

/**
 * The title as the GUESSER sees it: null where the letter (or digit) is hidden, and the character itself
 * in spaces and punctuation (apostrophe, hyphen, "?"...). `hint` = 1 shows the first letter of each
 * word; `revealAll` shows everything (end of the turn).
 */
export function titlePattern(title: string, hint: 0 | 1 = 0, revealAll = false): (string | null)[] {
  let atWordStart = true;
  return [...mainTitle(title)].map((ch) => {
    if (/\s/.test(ch)) {
      atWordStart = true;
      return " ";
    }
    if (!isGlyph(ch)) return ch;
    const show = revealAll || (hint >= 1 && atWordStart);
    atWordStart = false;
    return show ? ch : null;
  });
}

/** Title size to announce ("2 palavras, 9 letras"), it gives away nothing the boxes do not show. */
export function titleShape(title: string): { words: number; letters: number } {
  const main = mainTitle(title);
  const words = main.split(/\s+/).filter((w) => [...w].some(isGlyph)).length;
  const letters = [...main].filter(isGlyph).length;
  return { words, letters };
}
