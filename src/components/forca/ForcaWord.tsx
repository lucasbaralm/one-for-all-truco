"use client";

import { motion } from "framer-motion";
import { normalize } from "@/lib/forca/words";

// The round's word (or phrase): one box per letter, the words of a phrase grouped (a
// word is never split in half: if the phrase does not fit on one line, it breaks between words). A revealed
// letter pops in; when the round ends, the ones nobody had guessed show highlighted
// (red if the figure closed, green if someone guessed the whole word). Whoever CHOSE the word
// gets `secret`: sees the missing letters, faded, in the right place.

interface ForcaWordProps {
  /** Letter (with accent) where it was already revealed, " " at spaces, null where hidden. */
  pattern: (string | null)[];
  /** Letters already guessed (no accent). */
  tried: Set<string>;
  status: "playing" | "won" | "lost" | null;
  /** The whole word, only for whoever chose it (the hidden letters show faded). */
  secret?: string | null;
}

interface Cell {
  /** Position in the whole word (to match with `secret`). */
  index: number;
  ch: string | null;
}

/** Breaks the pattern into words (spaces become just the separation between the groups). */
function wordsOf(pattern: (string | null)[]): Cell[][] {
  const groups: Cell[][] = [[]];
  pattern.forEach((ch, index) => {
    if (ch === " ") groups.push([]);
    else groups[groups.length - 1].push({ index, ch });
  });
  return groups.filter((g) => g.length > 0);
}

export function ForcaWord({ pattern, tried, status, secret = null }: ForcaWordProps) {
  const groups = wordsOf(pattern);
  const letters = groups.reduce((n, g) => n + g.length, 0);
  // The box is sized by the LARGEST word (each word fits on a line; the words arrange themselves in lines).
  const longest = Math.max(1, ...groups.map((g) => g.length));
  const secretChars = secret ? [...secret] : null;
  return (
    <div className="forca-wordwrap">
      <div className="forca-word" style={{ ["--maxw" as string]: String(longest) }} data-forca-word="" data-words={groups.length} aria-label={`Palavra com ${letters} letras`}>
        {groups.map((group) => (
          <div key={group[0].index} className="forca-wordgroup">
            {group.map(({ index, ch }) => {
              const shown = ch !== null;
              const guessed = shown && tried.has(normalize(ch));
              // Shown without having been guessed = revealed at the end of the round.
              const revealedAtEnd = shown && !guessed;
              const tone = revealedAtEnd ? (status === "lost" ? "text-red-400" : "text-emerald-300") : "text-white";
              const hiddenLetter = !shown && secretChars ? secretChars[index] : null;
              return (
                <div key={index} className="forca-slot" data-slot={shown ? ch : ""} data-revealed={shown ? "true" : "false"} data-end={revealedAtEnd ? "true" : "false"} data-secret={hiddenLetter ? "true" : undefined}>
                  {shown && (
                    <motion.span
                      className={`forca-glyph ${tone}`}
                      initial={{ scale: 0.3, y: -14, opacity: 0 }}
                      animate={{ scale: 1, y: 0, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 420, damping: 18 }}
                    >
                      {ch}
                    </motion.span>
                  )}
                  {hiddenLetter && <span className="forca-glyph text-white/35">{hiddenLetter}</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
