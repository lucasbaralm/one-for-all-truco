"use client";

import { motion } from "framer-motion";

/** The art of the menu card: a button flicks the ball into the goal, over and over. */
export function BotaoArt() {
  const beat = { duration: 3.4, repeat: Infinity, ease: "easeInOut" as const };
  const button = (color: string, dark: string, n: number) => (
    <>
      <circle cx="1" cy="2" r="10" fill="#000" fillOpacity="0.35" />
      <circle r="10" fill={color} stroke={dark} strokeWidth="1" />
      <circle r="6.4" fill="#fff8ec" stroke={dark} strokeWidth="0.8" />
      <text textAnchor="middle" y="2.9" fontSize="8" fontWeight="900" fill={dark}>{n}</text>
    </>
  );
  return (
    <div className="relative flex h-32 items-center justify-center">
      <motion.svg viewBox="0 0 170 104" className="h-28 drop-shadow-xl" animate={{ rotate: [-3, 2, -3] }} transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}>
        <rect width="170" height="104" rx="9" fill="#7d4a22" />
        <rect x="1.5" y="1.5" width="167" height="101" rx="8" fill="none" stroke="#d9a066" strokeOpacity="0.6" />
        <rect x="150" y="34" width="13" height="36" fill="#20130a" stroke="#f5efe2" strokeWidth="1.6" />
        <rect x="10" y="9" width="140" height="86" fill="#1f7a45" />
        {[0, 2, 4].map((i) => (
          <rect key={i} x={10 + i * 28} y="9" width="28" height="86" fill="#fff" fillOpacity="0.06" />
        ))}
        <g fill="none" stroke="#e9f7ea" strokeOpacity="0.8" strokeWidth="1.2">
          <rect x="10" y="9" width="140" height="86" />
          <path d="M80 9v86M150 28h-20v48h20" />
          <circle cx="80" cy="52" r="14" />
        </g>
        <g transform="translate(112 26)">{button("#1c7ed6", "#0b4a86", 4)}</g>
        <g transform="translate(118 80)">{button("#1c7ed6", "#0b4a86", 6)}</g>
        <g transform="translate(32 28)">{button("#e8590c", "#8a3206", 2)}</g>
        <motion.g animate={{ x: [38, 30, 70, 70, 38], y: [58, 60, 50, 50, 58] }} transition={{ ...beat, times: [0, 0.22, 0.32, 0.85, 1] }}>
          {button("#e8590c", "#8a3206", 9)}
        </motion.g>
        <motion.g animate={{ x: [84, 84, 157, 157, 84], y: [47, 47, 42, 42, 47], opacity: [1, 1, 1, 0, 0] }} transition={{ ...beat, times: [0, 0.32, 0.5, 0.86, 1], ease: "easeOut" }}>
          <circle r="4.6" fill="#fff" stroke="#4b463d" strokeWidth="0.8" />
          <circle r="1.4" fill="#3f3a33" />
        </motion.g>
      </motion.svg>
      <motion.span
        className="absolute -right-1 -top-1 rotate-12 rounded-lg border-2 border-white bg-orange-600 px-2 py-0.5 text-sm font-black italic text-white shadow-xl"
        animate={{ scale: [0, 0, 1.15, 1, 0] }}
        transition={{ ...beat, times: [0, 0.48, 0.56, 0.84, 0.92] }}
      >
        GOL!
      </motion.span>
    </div>
  );
}
