"use client";

import { motion } from "framer-motion";
import { PieceArt } from "./PieceArt";

/** The art of the menu card: a corner of the board, a jump over a piece and a king watching. */
export function DamasArt() {
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.div
        className="relative h-28 w-28 overflow-hidden rounded-xl border-[5px] shadow-xl"
        style={{ borderColor: "#5b3218", background: "repeating-conic-gradient(#8f5f38 0 25%, #eccf9b 0 50%) 0 0 / 50% 50%" }}
        animate={{ rotate: [-4, 3, -4] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
      >
        <motion.div className="absolute left-1/4 top-1/2 h-1/4 w-1/4" animate={{ opacity: [1, 1, 0.25, 0, 0, 1] }} transition={{ duration: 5, times: [0, 0.3, 0.45, 0.55, 0.9, 1], repeat: Infinity }}>
          <PieceArt piece={3} className="h-full w-full" />
        </motion.div>
        <motion.div
          className="absolute left-0 top-3/4 z-10 h-1/4 w-1/4"
          animate={{ x: ["0%", "0%", "100%", "200%", "200%", "0%"], y: ["0%", "0%", "-130%", "-200%", "-200%", "0%"], scale: [1, 1, 1.25, 1, 1, 1] }}
          transition={{ duration: 5, times: [0, 0.2, 0.33, 0.45, 0.9, 1], repeat: Infinity, ease: "easeInOut" }}
        >
          <PieceArt piece={1} className="h-full w-full" />
        </motion.div>
        <PieceArt piece={3} className="absolute left-3/4 top-0 h-1/4 w-1/4" />
        <PieceArt piece={3} className="absolute left-1/4 top-0 h-1/4 w-1/4" />
      </motion.div>
      <motion.div className="absolute -right-1 -top-1 h-14 w-14" animate={{ y: [0, -7, 0], rotate: [0, 8, -6, 0] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
        <PieceArt piece={2} className="h-full w-full" />
      </motion.div>
      <motion.div className="absolute -left-1 bottom-0 h-12 w-12" animate={{ y: [0, -5, 0], rotate: [0, -8, 4, 0] }} transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}>
        <PieceArt piece={4} className="h-full w-full" />
      </motion.div>
    </div>
  );
}
