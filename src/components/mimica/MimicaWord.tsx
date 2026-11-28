"use client";

import { motion } from "framer-motion";
import type { CSSProperties } from "react";
import { fitRows } from "@/lib/mimica/wordFit";

// The song title as boxes, one per letter: words stay grouped (a word is never split in
// half: if the title does not fit on one row, it breaks between words) and punctuation (apostrophe, hyphen, "?") shows
// in place, without a box. A revealed letter pops in. When the turn ends, the letters nobody had seen
// show highlighted (green if someone guessed, red if not). The person doing the mime gets `secret` and sees the
// whole title, faded, in the right place.

interface MimicaWordProps {
  /** Letter where already revealed, " " between words, punctuation as is, null where hidden. */
  pattern: (string | null)[];
  /** The turn ended: what was not in view shows highlighted. */
  ended?: "solved" | "failed" | null;
  /** The whole (main) title, only for whoever does the mime. */
  secret?: string | null;
  /** Which positions were already revealed before the end (to highlight only what was missing). */
  revealedBefore?: Set<number>;
}

interface Cell {
  index: number;
  ch: string | null;
}

const isGlyph = (ch: string) => /[\p{L}\p{N}]/u.test(ch);

/** Splits the pattern into words (spaces just become the separation between groups). */
function wordsOf(pattern: (string | null)[]): Cell[][] {
  const groups: Cell[][] = [[]];
  pattern.forEach((ch, index) => {
    if (ch === " ") groups.push([]);
    else groups[groups.length - 1].push({ index, ch });
  });
  return groups.filter((g) => g.length > 0);
}

export function MimicaWord({ pattern, ended = null, secret = null, revealedBefore }: MimicaWordProps) {
  const groups = wordsOf(pattern);
  // The box is sized by the LONGEST word (each word fits on a row; words arrange themselves into rows).
  const lengths = groups.map((g) => g.length);
  const longest = Math.max(1, ...lengths);
  // On a short screen the CSS swaps "one word per row" for "at most 2, 3 or 4 rows": --pu/--pl are the width of the
  // widest row (in boxes) and how many letters it has; --r is how many rows the title actually uses.
  const two = fitRows(lengths, 2);
  const three = fitRows(lengths, 3);
  const four = fitRows(lengths, 4);
  const letters = pattern.filter((c) => c === null || (c !== " " && isGlyph(c))).length;
  const secretChars = secret ? [...secret] : null;
  const vars = {
    "--maxw": String(longest),
    "--pu2": String(two.units),
    "--pl2": String(two.letters),
    "--r2": String(Math.max(1, two.rows)),
    "--pu3": String(three.units),
    "--pl3": String(three.letters),
    "--r3": String(Math.max(1, three.rows)),
    "--pu4": String(four.units),
    "--pl4": String(four.letters),
    "--r4": String(Math.max(1, four.rows)),
  } as CSSProperties;
  return (
    <div className="mimica-wordwrap">
      <div className="mimica-word" style={vars} data-mimica-word="" data-words={groups.length} aria-label={`Título com ${letters} letras`}>
        {groups.map((group) => (
          <div key={group[0].index} className="mimica-wordgroup">
            {group.map(({ index, ch }) => {
              if (ch !== null && !isGlyph(ch)) {
                return (
                  <span key={index} className="mimica-mark" data-mark={ch}>
                    {ch}
                  </span>
                );
              }
              const shown = ch !== null;
              const lateReveal = shown && ended !== null && revealedBefore !== undefined && !revealedBefore.has(index);
              const tone = lateReveal ? (ended === "solved" ? "text-emerald-300" : "text-red-400") : "text-white";
              const hiddenLetter = !shown && secretChars ? secretChars[index] : null;
              return (
                <div key={index} className="mimica-slot" data-slot={shown ? ch : ""} data-revealed={shown ? "true" : "false"} data-secret={hiddenLetter ? "true" : undefined}>
                  {shown && (
                    <motion.span
                      className={`mimica-glyph ${tone}`}
                      initial={{ scale: 0.3, y: -14, opacity: 0 }}
                      animate={{ scale: 1, y: 0, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 420, damping: 18 }}
                    >
                      {ch}
                    </motion.span>
                  )}
                  {hiddenLetter && <span className="mimica-glyph text-white/35">{hiddenLetter}</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
