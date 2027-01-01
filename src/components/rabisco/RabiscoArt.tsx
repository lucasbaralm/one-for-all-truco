"use client";

import { motion } from "framer-motion";

// Menu card: a sketchbook where a little house draws itself, with the pencil following.

const STROKES = [
  { d: "M18 66 L18 40 L36 24 L54 40 L54 66 Z", color: "#ea580c" },
  { d: "M31 66 L31 52 L41 52 L41 66", color: "#7c2d12" },
  { d: "M78 66 C77 56 78 50 78 44 M78 46 C64 46 66 28 78 28 C91 28 92 46 78 46", color: "#166534" },
  { d: "M96 22 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0", color: "#f59e0b" },
  { d: "M8 67 C30 64 60 70 112 66", color: "#4ade80" },
];
const CYCLE = 7;
/** Each stroke has its share of the first 70% of the cycle; the rest shows the finished drawing. */
const share = (i: number) => [(i * 0.7) / STROKES.length, ((i + 0.9) * 0.7) / STROKES.length];

export function RabiscoArt() {
  return (
    <div className="relative flex h-32 items-center justify-center">
      <div className="relative -rotate-3">
        <span className="absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-lg bg-[#d9c89f]" />
        <svg viewBox="0 0 120 84" className="relative h-28 w-40 rounded-lg bg-[#fbf3df] shadow-xl" fill="none" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
          {STROKES.map((s, i) => {
            const [from, to] = share(i);
            return (
              <motion.path
                key={i}
                d={s.d}
                stroke={s.color}
                initial={{ pathLength: 0, opacity: 0 }}
                // The round tip of a stroke shows even with no length: it only appears when its turn comes.
                animate={{ pathLength: [0, 0, 1, 1], opacity: [0, 0, 1, 1] }}
                transition={{
                  pathLength: { duration: CYCLE, times: [0, from, to, 1], repeat: Infinity, ease: "linear" },
                  opacity: { duration: CYCLE, times: [0, from, from + 0.001, 1], repeat: Infinity, ease: "linear" },
                }}
              />
            );
          })}
          <motion.g
            animate={{ x: [18, 54, 36, 78, 96, 10, 112, 150, 150], y: [66, 30, 60, 40, 22, 67, 66, 120, 120] }}
            transition={{ duration: CYCLE, times: [0, 0.1, 0.24, 0.36, 0.5, 0.58, 0.7, 0.78, 1], repeat: Infinity, ease: "easeInOut" }}
          >
            <g transform="rotate(-50)">
              <path d="M0 0 L8 -4 L8 4 Z" fill="#fde1b8" />
              <path d="M0 0 L3 -1.5 L3 1.5 Z" fill="#1c1917" />
              <rect x="8" y="-4" width="26" height="8" fill="#38bdf8" />
              <rect x="34" y="-4" width="6" height="8" rx="2" fill="#fb7185" />
            </g>
          </motion.g>
        </svg>
        <span className="absolute -top-1.5 left-3 right-3 flex justify-between">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="h-3.5 w-1.5 rounded-full border-2 border-zinc-400 bg-transparent" />
          ))}
        </span>
      </div>
    </div>
  );
}
