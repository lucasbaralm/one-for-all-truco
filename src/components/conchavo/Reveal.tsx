"use client";

import { motion } from "framer-motion";
import type { Char } from "@/lib/conchavo/cards";
import type { ConchavoView } from "@/lib/conchavo/engine";
import { CHAR_INFO } from "@/lib/conchavo/labels";
import { CharCard, HiddenCard } from "./Cards";
import { NameOf, nameOf } from "./table";

export type Shown = { id: number } & ({ k: "doubt"; by: string; of: string; char: Char; proven: boolean } | { k: "peek"; by: string; of: string; char: Char });

/** Somebody doubted: the card turns over in front of everybody. Only a picture, clicks go through it. */
export function Reveal({ shown, view, me }: { shown: Shown; view: ConchavoView; me: string }) {
  const doubt = shown.k === "doubt";
  const lie = doubt && !shown.proven;
  const the = CHAR_INFO[shown.char].the;
  let caption = shown.by === me ? `${NameOf(view, me, shown.of)} tem ${the}` : `${NameOf(view, me, shown.by)} viu ${the} na sua mão`;
  if (doubt) caption = lie ? `${NameOf(view, me, shown.of)} não tinha ${the}` : `${NameOf(view, me, shown.of)} tinha mesmo ${the}`;
  return (
    <motion.div className="cv-reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} data-reveal={doubt ? (lie ? "lie" : "truth") : "peek"}>
      {doubt && (
        <motion.p className="cv-shout" initial={{ scale: 3.4, opacity: 0, rotate: -14 }} animate={{ scale: 1, opacity: 1, rotate: -5 }} transition={{ type: "spring", stiffness: 420, damping: 20 }}>
          Duvido!
          <small>{shown.by === me ? "você" : nameOf(view, me, shown.by)}</small>
        </motion.p>
      )}
      <div className="cv-flip-box">
        <motion.div className="cv-flip" initial={{ rotateY: 0 }} animate={{ rotateY: 180, x: lie ? [0, -7, 7, -5, 5, 0] : 0 }} transition={{ rotateY: { delay: doubt ? 0.6 : 0.2, duration: 0.45 }, x: { delay: 1.05, duration: 0.35 } }}>
          <HiddenCard className="cv-side" />
          <CharCard char={shown.char} className={`cv-side cv-side-front ${lie ? "is-lie" : ""}`} />
        </motion.div>
        {doubt && (
          <motion.span className={`cv-stamp ${lie ? "is-lie" : "is-true"}`} initial={{ scale: 2.8, opacity: 0, rotate: 4 }} animate={{ scale: 1, opacity: 1, rotate: -13 }} transition={{ delay: 1.05, type: "spring", stiffness: 500, damping: 22 }}>
            {lie ? "Mentira!" : "Verdade!"}
          </motion.span>
        )}
      </div>
      <motion.p className="cv-caption" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: doubt ? 1.2 : 0.5 }}>
        {doubt ? "" : "👀 "}
        {caption}
      </motion.p>
    </motion.div>
  );
}
