// How many rows the title boxes take up: the CSS sizes the box by the LONGEST word (one word per row
// in the worst case), which on a phone held upright leaves a 4-word title with 4 rows and no room for the video. Here
// we compute the row width (in "boxes") at which the words fit in at most N rows; the CSS uses that number
// when the stage is short.

/** Space between two words, in boxes (the same `calc(var(--sw) * 0.6)` as the CSS). */
export const WORD_GAP = 0.6;

export interface RowFit {
  /** Width of the widest row, in boxes (letters + spaces between words). */
  units: number;
  /** Letters in the widest row (to discount the gap between them). */
  letters: number;
  /** Rows the title really uses at that width. */
  rows: number;
}

/** Arranges the words into rows, without splitting any, each row with at most `width` boxes. */
function pack(lengths: number[], width: number): { rows: number; widest: { units: number; letters: number } } {
  let rows = 0;
  let units = 0;
  let letters = 0;
  const widest = { units: 0, letters: 0 };
  for (const len of lengths) {
    const next = units === 0 ? len : units + WORD_GAP + len;
    if (units > 0 && next > width + 1e-9) {
      rows++;
      units = len;
      letters = len;
    } else {
      units = next;
      letters += len;
    }
    if (units > widest.units) {
      widest.units = units;
      widest.letters = letters;
    }
  }
  if (units > 0) rows++;
  return { rows, widest };
}

/** The smallest row width at which the words (sizes in letters) fit in `maxRows` rows or fewer. */
export function fitRows(lengths: number[], maxRows: number): RowFit {
  const words = lengths.filter((n) => n > 0);
  if (words.length === 0) return { units: 1, letters: 1, rows: 0 };
  const rowsAllowed = Math.max(1, Math.floor(maxRows));
  const longest = Math.max(...words);
  // the possible widths of a row are those of runs of consecutive words
  const candidates = new Set<number>();
  for (let i = 0; i < words.length; i++) {
    let sum = 0;
    for (let j = i; j < words.length; j++) {
      sum += words[j] + (j > i ? WORD_GAP : 0);
      if (sum >= longest) candidates.add(sum);
    }
  }
  for (const width of [...candidates].sort((a, b) => a - b)) {
    const { rows, widest } = pack(words, width);
    if (rows <= rowsAllowed) return { ...widest, rows };
  }
  const all = pack(words, longest);
  return { ...all.widest, rows: all.rows };
}
