"use client";

import { motion } from "framer-motion";

/** The art of the menu card: an ace and a king making 21, with toy chips piling up. */
export function VinteumArt() {
  const cards = [
    { rank: "A", ink: "#1c1917", rot: -11, x: -26, path: "M12 1.2C16 7 22.2 10 22.2 14.8 22.2 17.8 20 19.4 17.6 19.4 15.4 19.4 13.4 18 12 15.6 10.6 18 8.6 19.4 6.4 19.4 4 19.4 1.8 17.8 1.8 14.8 1.8 10 8 7 12 1.2ZM10.9 13h2.2c.1 5 1.2 8 2.9 9.5H8c1.7-1.5 2.8-4.5 2.9-9.5Z" },
    { rank: "K", ink: "#c92a2a", rot: 9, x: 22, path: "M12 21.5C4 15 1.5 11.4 1.5 7.4 1.5 4.2 4 2.2 6.6 2.2 9 2.2 11 3.6 12 5.6 13 3.6 15 2.2 17.4 2.2 20 2.2 22.5 4.2 22.5 7.4 22.5 11.4 20 15 12 21.5Z" },
  ];
  const chips = [
    { color: "#6741d9", y: 0 },
    { color: "#2b8a3e", y: -9 },
    { color: "#d9480f", y: -18 },
  ];
  return (
    <div className="relative flex h-32 items-center justify-center">
      {cards.map((c, i) => (
        <motion.div
          key={c.rank}
          className="absolute flex h-24 w-[4.2rem] flex-col items-center justify-between rounded-lg border border-[#d6c7a8] bg-[#fffaf0] px-1.5 py-1 shadow-xl"
          style={{ x: c.x, rotate: c.rot, zIndex: i + 1 }}
          animate={{ rotate: [c.rot, c.rot + (i ? 4 : -4), c.rot], y: [0, -4, 0] }}
          transition={{ duration: 4 + i, repeat: Infinity, ease: "easeInOut" }}
        >
          <span className="self-start text-base font-black leading-none" style={{ color: c.ink }}>{c.rank}</span>
          <svg viewBox="0 0 24 24" className="h-9 w-9" fill={c.ink}>
            <path d={c.path} />
          </svg>
          <span className="rotate-180 self-end text-base font-black leading-none" style={{ color: c.ink }}>{c.rank}</span>
        </motion.div>
      ))}
      <motion.span
        className="absolute right-1 top-1 z-10 grid h-11 w-11 place-items-center rounded-full border-2 border-[#f2c14e] bg-[#0b4640] text-lg font-black text-[#f2c14e] shadow-xl"
        animate={{ scale: [1, 1.12, 1] }}
        transition={{ duration: 1.8, repeat: Infinity }}
      >
        21
      </motion.span>
      <div className="absolute bottom-1 left-2 z-10 h-5 w-12">
        {chips.map((c, i) => (
          <motion.span
            key={c.color}
            className="absolute bottom-0 left-0 h-5 w-12 rounded-[50%] border-2 border-dashed border-[#fdf6e3] shadow-md"
            style={{ background: c.color }}
            animate={{ y: [c.y - 14, c.y, c.y, c.y - 14], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 4.5, times: [0, 0.12, 0.88, 1], repeat: Infinity, delay: i * 0.35 }}
          />
        ))}
      </div>
    </div>
  );
}
