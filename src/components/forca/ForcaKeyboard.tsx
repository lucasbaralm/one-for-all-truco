"use client";

import type { Guess } from "@/lib/forca/engine";

// A to Z keyboard (QWERTY layout, the one the real keyboard has). Each key shows what
// happened with the letter: hit (green), miss (red), and who guessed it, in their color.

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

interface ForcaKeyboardProps {
  guesses: Guess[];
  /** Color of each player (id → color), to mark who guessed the letter. */
  colorOf: (playerId: string) => string;
  enabled: boolean;
  onPick: (letter: string) => void;
}

export function ForcaKeyboard({ guesses, colorOf, enabled, onPick }: ForcaKeyboardProps) {
  const byLetter = new Map(guesses.map((g) => [g.letter, g]));
  return (
    <div className="forca-keys" data-forca-keys="">
      {ROWS.map((row) => (
        <div key={row} className="forca-keyrow">
          {[...row].map((l) => {
            const g = byLetter.get(l);
            const state = g ? (g.hits > 0 ? "hit" : "miss") : "free";
            const usable = enabled && !g;
            return (
              <button
                key={l}
                type="button"
                onClick={() => usable && onPick(l)}
                disabled={!usable}
                data-forca-key={l}
                data-state={state}
                aria-label={g ? `${l}: ${g.hits > 0 ? "tem" : "não tem"}` : `Chutar ${l}`}
                className="forca-key"
                style={g ? { borderBottomColor: colorOf(g.by) } : undefined}
              >
                {l}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
