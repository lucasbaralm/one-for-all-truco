"use client";

import { motion } from "framer-motion";
import { BallArt, BallShade } from "./Ball";

const RACK = [1, 9, 2, 10, 8, 3];

/** The art of the menu card: the cue breaks a little triangle, over and over. */
export function SinucaArt() {
  const loop = { duration: 4.2, repeat: Infinity, ease: "easeOut" as const };
  return (
    <div className="flex h-32 items-center justify-center">
      <svg viewBox="0 0 250 128" className="h-32 w-full max-w-[250px]" aria-hidden>
        <defs>
          <BallShade />
          <clipPath id="sinuca-art-cloth">
            <rect x="14" y="16" width="222" height="96" rx="6" />
          </clipPath>
        </defs>
        <rect x="4" y="6" width="242" height="116" rx="16" fill="#7a4520" stroke="#3b1d0a" strokeWidth="2" />
        <rect x="14" y="16" width="222" height="96" rx="6" fill="#15805a" stroke="#0b5a3d" strokeWidth="4" />
        {[[17, 19], [125, 15], [233, 19], [17, 109], [125, 113], [233, 109]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="9" fill="#0b0907" />
        ))}
        <g clipPath="url(#sinuca-art-cloth)">
          {RACK.map((ball, i) => {
            const row = i === 0 ? 0 : i < 3 ? 1 : 2;
            const k = i === 0 ? 0 : i < 3 ? i - 1.5 : i - 4;
            const [x, y] = [158 + row * 17.5, 64 + k * 20];
            const away = [[10, 3], [34, -24], [28, 26], [44, -30], [22, 2], [40, 33]][i];
            return (
              <motion.g key={ball} animate={{ x: [x, x, x + away[0], x + away[0], x], y: [y, y, y + away[1], y + away[1], y] }} transition={{ ...loop, times: [0, 0.26, 0.55, 0.92, 1] }}>
                <g transform="scale(0.7)">
                  <BallArt ball={ball} />
                </g>
              </motion.g>
            );
          })}
          <motion.g initial={{ x: 62 }} animate={{ x: [62, 62, 140, 118, 118, 62] }} transition={{ ...loop, times: [0, 0.2, 0.26, 0.5, 0.92, 1] }}>
            <g transform="translate(0 64) scale(0.7)">
              <BallArt ball={0} />
            </g>
          </motion.g>
        </g>
        <motion.g animate={{ x: [-6, -24, 2, 2, -30, -6], opacity: [1, 1, 1, 0.9, 0, 1] }} transition={{ ...loop, times: [0, 0.16, 0.2, 0.3, 0.6, 1] }}>
          <polygon points="50,62 50,66 -60,69 -60,59" fill="#e3bd84" stroke="#7b4f22" strokeWidth="1" />
          <rect x="44" y="62" width="6" height="4" fill="#fdfaf0" />
        </motion.g>
      </svg>
    </div>
  );
}
