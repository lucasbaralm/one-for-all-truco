"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

// The round's letter in a big square. While the server draws it (the letter isn't sent yet) the
// square spins through the letters still available; when the letter arrives it pops in.

interface LetterTileProps {
  letter: string | null;
  drawing: boolean;
  /** Letters the roulette shows while drawing (a string, so it is stable between renders). */
  pool: string;
}

export function LetterTile({ letter, drawing, pool }: LetterTileProps) {
  const [spin, setSpin] = useState(0);

  useEffect(() => {
    if (!drawing) return;
    const id = setInterval(() => setSpin((n) => n + 1), 90);
    return () => clearInterval(id);
  }, [drawing]);

  const letters = pool || "ABCDEFGHIJLMNOPQRSTUVZ";
  const shown = drawing ? letters[(spin * 7) % letters.length] : (letter ?? "?");
  return (
    <div
      className="ade-letter"
      data-adedonha-letter={drawing ? "" : (letter ?? "")}
      data-drawing={drawing ? "true" : "false"}
      role="img"
      aria-label={drawing ? "Sorteando a letra" : `Letra ${letter ?? ""}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={drawing ? `spin-${spin}` : `letter-${shown}`}
          initial={drawing ? { y: -18, opacity: 0 } : { scale: 0.3, opacity: 0, rotate: -20 }}
          animate={{ y: 0, scale: 1, opacity: 1, rotate: 0 }}
          exit={{ y: 18, opacity: 0, transition: { duration: 0.08 } }}
          transition={drawing ? { duration: 0.08 } : { type: "spring", stiffness: 420, damping: 14 }}
        >
          {shown}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
