"use client";

import { motion } from "framer-motion";
import { CardBack, Portrait } from "./Portraits";

const FRAME = "absolute inset-0 overflow-hidden rounded-md border-2 border-[#1c1410] shadow-xl [backface-visibility:hidden]";
const FULL = "h-full w-full";

/** Two neighbours whisper, and the card between them turns: "Duvido!". */
export function ConchavoArt() {
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.div className="absolute h-24 w-[4.9rem]" style={{ x: -66 }} animate={{ rotate: [-9, -5, -9] }} transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}>
        <span className={FRAME}>
          <Portrait char="fofoqueira" className={FULL} />
        </span>
      </motion.div>
      <motion.div className="absolute h-24 w-[4.9rem]" style={{ x: 66 }} animate={{ rotate: [9, 5, 9] }} transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}>
        <span className={FRAME}>
          <Portrait char="trambiqueiro" className={FULL} />
        </span>
      </motion.div>
      <motion.div
        className="absolute h-28 w-[5.6rem]"
        style={{ transformStyle: "preserve-3d", transformPerspective: 600 }}
        animate={{ rotateY: [0, 0, 180, 180, 0] }}
        transition={{ duration: 5.5, times: [0, 0.3, 0.4, 0.92, 1], repeat: Infinity, ease: "easeInOut" }}
      >
        <span className={FRAME}>
          <CardBack className={FULL} />
        </span>
        <span className={`${FRAME} [transform:rotateY(180deg)]`}>
          <Portrait char="delegada" className={FULL} />
        </span>
      </motion.div>
      <motion.span
        className="absolute bottom-1 rounded border-2 border-[#1c1410] bg-[#f5e8ca] px-2 py-0.5 text-sm font-black uppercase tracking-wide text-red-700 shadow-lg"
        animate={{ scale: [2.2, 2.2, 1, 1, 1], opacity: [0, 0, 1, 1, 0], rotate: -7 }}
        transition={{ duration: 5.5, times: [0, 0.2, 0.25, 0.9, 0.96], repeat: Infinity }}
      >
        Duvido!
      </motion.span>
    </div>
  );
}
