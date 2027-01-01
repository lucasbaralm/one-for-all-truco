"use client";

import { motion } from "framer-motion";
import { Azulejo } from "./Azulejo";
import { CardBack } from "./Cards";

const CARDS = [
  { x: -75, face: <span className="text-3xl">🦋</span>, delay: 0 },
  { x: -25, face: <Azulejo face={2} className="w-9 rounded-sm" />, delay: 1.1 },
  { x: 25, face: <Azulejo face={4} className="w-9 rounded-sm" />, delay: 1.4 },
  { x: 75, face: <span className="text-3xl">🦋</span>, delay: 0.3 },
];

/** Four cards turning: a pair of butterflies and two tiles that only look the same. */
export function MemoriaArt() {
  return (
    <div className="relative flex h-32 items-center justify-center">
      {CARDS.map((c, i) => (
        <motion.div
          key={i}
          className="absolute h-[4.6rem] w-[2.9rem]"
          style={{ x: c.x, rotate: (i - 1.5) * 5, y: Math.abs(i - 1.5) * 4, transformStyle: "preserve-3d", transformPerspective: 500 }}
          animate={{ rotateY: [0, 180, 180, 0, 0] }}
          transition={{ duration: 5, times: [0, 0.12, 0.6, 0.72, 1], repeat: Infinity, delay: c.delay, ease: "easeInOut" }}
        >
          <span className="absolute inset-0 overflow-hidden rounded-lg border-2 border-teal-50 shadow-xl [backface-visibility:hidden]">
            <CardBack />
          </span>
          <span className="absolute inset-0 grid place-items-center rounded-lg bg-[#fbf6ea] shadow-xl [backface-visibility:hidden] [transform:rotateY(180deg)]">{c.face}</span>
        </motion.div>
      ))}
    </div>
  );
}
