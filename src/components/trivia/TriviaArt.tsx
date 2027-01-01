"use client";

import { motion } from "framer-motion";
import { OPTION_COLOR, OptionBadge } from "./badges";

const BULBS = Array.from({ length: 9 }, (_, i) => i);

/** The art of the menu card: the question panel with its bulbs, and the four options lighting up in turn. */
export function TriviaArt() {
  return (
    <div className="relative flex h-32 flex-col items-center justify-center gap-2">
      {[-1, 1].map((side) => (
        <motion.span
          key={side}
          aria-hidden
          className="absolute -top-2 h-32 w-16 bg-gradient-to-b from-amber-200/35 to-transparent"
          style={{ left: side < 0 ? "10%" : undefined, right: side > 0 ? "10%" : undefined, clipPath: "polygon(42% 0, 58% 0, 100% 100%, 0 100%)", transformOrigin: "50% 0" }}
          animate={{ rotate: [side * -10, side * 12, side * -10] }}
          transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
      <div className="relative rounded-xl border-[3px] border-violet-950 bg-violet-950 px-1 py-1 shadow-xl">
        <div className="flex justify-between px-1">
          {BULBS.map((i) => (
            <motion.i key={i} className="h-1.5 w-1.5 rounded-full bg-amber-300" animate={{ opacity: i % 2 ? [1, 0.25, 1] : [0.25, 1, 0.25] }} transition={{ duration: 1.1, repeat: Infinity }} />
          ))}
        </div>
        <motion.div className="my-1 grid h-12 w-40 place-items-center rounded-lg bg-gradient-to-b from-amber-50 to-violet-100" animate={{ scale: [1, 1.03, 1] }} transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}>
          <span className="text-3xl font-black text-violet-950">?</span>
        </motion.div>
        <div className="flex justify-between px-1">
          {BULBS.map((i) => (
            <motion.i key={i} className="h-1.5 w-1.5 rounded-full bg-amber-300" animate={{ opacity: i % 2 ? [0.25, 1, 0.25] : [1, 0.25, 1] }} transition={{ duration: 1.1, repeat: Infinity }} />
          ))}
        </div>
      </div>
      <div className="relative flex gap-1.5">
        {OPTION_COLOR.map((color, i) => (
          <motion.span
            key={color}
            className="grid h-9 w-9 place-items-center rounded-lg border border-white/60 shadow-lg text-white [&_b]:relative [&_b]:col-start-1 [&_b]:row-start-1 [&_b]:text-xs [&_b]:font-black [&_b]:leading-none [&_b]:text-violet-950 [&_svg]:col-start-1 [&_svg]:row-start-1 [&_svg]:h-7 [&_svg]:w-7 [&>span]:grid [&>span]:place-items-center"
            style={{ background: color }}
            animate={{ y: [0, -7, 0, 0], boxShadow: ["0 0 0 0 #f6c94500", "0 0 0 3px #f6c945", "0 0 0 0 #f6c94500", "0 0 0 0 #f6c94500"] }}
            transition={{ duration: 3.2, times: [0, 0.1, 0.25, 1], delay: i * 0.8, repeat: Infinity }}
          >
            <OptionBadge option={i} />
          </motion.span>
        ))}
      </div>
    </div>
  );
}
