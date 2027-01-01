"use client";

import { motion } from "framer-motion";
import { FlagIcon, MineIcon } from "./icons";

const FIELD = ["1", "", "", "g", "g", "2", "1", "", "g", "f", "g", "2", "1", "2", "g", "g", "g", "2", "g", "g"];
const NUMBER_COLOR: Record<string, string> = { "1": "#1d4ed8", "2": "#166534" };

/** The art of the menu card: a corner of the field, a flag going up and a mine about to go off. */
export function MinasArt() {
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.div
        className="grid grid-cols-5 overflow-hidden rounded-lg border-[5px] border-[#8a5a2b] shadow-xl"
        animate={{ rotate: [-3, 2, -3] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
      >
        {FIELD.map((s, i) => {
          const grass = s === "g" || s === "f";
          const alt = (Math.floor(i / 5) + (i % 5)) % 2 === 1;
          return (
            <span
              key={i}
              className="grid h-6 w-6 place-items-center text-sm font-black leading-none"
              style={{ background: grass ? (alt ? "#6aa935" : "#7dbd42") : alt ? "#dfc896" : "#ead7ae", color: NUMBER_COLOR[s], boxShadow: grass ? "inset 1px 1px 0 rgb(255 255 255 / .35), inset -1px -2px 0 rgb(30 70 20 / .35)" : undefined }}
            >
              {s === "f" ? (
                <motion.span className="h-5 w-5" animate={{ y: [-5, 0, 0, -5], opacity: [0, 1, 1, 0] }} transition={{ duration: 4, times: [0, 0.12, 0.88, 1], repeat: Infinity }}>
                  <FlagIcon className="h-5 w-5" />
                </motion.span>
              ) : (
                !grass && s
              )}
            </span>
          );
        })}
      </motion.div>
      <motion.div className="absolute -right-1 -top-1 h-14 w-14 drop-shadow-xl" animate={{ scale: [1, 1.14, 1], rotate: [0, -8, 8, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}>
        <MineIcon lit className="h-14 w-14" />
      </motion.div>
      <motion.span className="absolute bottom-1 left-1 text-3xl" animate={{ rotate: [0, -28, 0] }} transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }} style={{ transformOrigin: "80% 90%" }}>
        ⛏️
      </motion.span>
    </div>
  );
}
