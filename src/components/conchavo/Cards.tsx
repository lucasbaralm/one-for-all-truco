"use client";

import { type CSSProperties, useState } from "react";
import { motion } from "framer-motion";
import type { Char } from "@/lib/conchavo/cards";
import { CHAR_INFO } from "@/lib/conchavo/labels";
import { CardBack, Coin, Portrait } from "./Portraits";

export const charColor = (char: Char | null) => ({ "--c": char ? CHAR_INFO[char].color : "#1c1410" }) as CSSProperties;

/** A character face up, with the name on its color. */
export function CharCard({ char, className = "" }: { char: Char; className?: string }) {
  return (
    <span className={`cv-card ${className}`} style={charColor(char)}>
      <Portrait char={char} className="cv-card-art" />
      <span className="cv-card-name">{CHAR_INFO[char].name}</span>
    </span>
  );
}

export function HiddenCard({ className = "" }: { className?: string }) {
  return (
    <span className={`cv-card cv-back ${className}`}>
      <CardBack className="cv-card-art" />
    </span>
  );
}

/** Coins of somebody; each change floats away as "+2" or "-1". */
export function Coins({ n, className = "" }: { n: number; className?: string }) {
  const [last, setLast] = useState({ n, delta: 0, times: 0 });
  if (last.n !== n) setLast({ n, delta: n - last.n, times: last.times + 1 });
  return (
    <span className={`cv-coins ${className}`}>
      <Coin className="cv-coin" />
      <b>{n}</b>
      {last.times > 0 && (
        <motion.i key={last.times} className={last.delta > 0 ? "text-emerald-300" : "text-red-300"} initial={{ y: 4, opacity: 1 }} animate={{ y: -24, opacity: 0 }} transition={{ duration: 1.5, ease: "easeOut" }}>
          {last.delta > 0 ? `+${last.delta}` : `-${-last.delta}`}
        </motion.i>
      )}
    </span>
  );
}
