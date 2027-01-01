"use client";

import { motion } from "framer-motion";

/** The art of the menu card: a ball that goes around the pinwheel and into the cup, on a cut paper green. */
export function MinigolfeArt() {
  return (
    <div className="relative flex h-32 items-center justify-center">
      <svg viewBox="0 0 220 120" className="h-32 w-full max-w-[15rem] drop-shadow-xl" aria-hidden>
        <path d="M22 26 Q22 12 36 12 H184 Q198 12 198 26 V94 Q198 108 184 108 H36 Q22 108 22 94 Z" fill="#a8652c" />
        <path d="M28 28 Q28 18 38 18 H182 Q192 18 192 28 V92 Q192 102 182 102 H38 Q28 102 28 92 Z" fill="#93d958" />
        {[50, 90, 130, 170].map((x) => (
          <rect key={x} x={x - 10} y={18} width={20} height={84} fill="#a2e368" />
        ))}
        <ellipse cx={74} cy={34} rx={26} ry={10} fill="#f6dfa0" stroke="#c99b4d" strokeWidth={3} />
        <ellipse cx={150} cy={88} rx={27} ry={9} fill="#4db5ee" stroke="#e9f7c4" strokeWidth={3} />

        <circle cx={172} cy={44} r={7} fill="#143018" />
        <g transform="translate(172 44)">
          <line y2={-34} stroke="#5b4636" strokeWidth={3} strokeLinecap="round" />
          <motion.path d="M1 -34 L24 -27 L1 -19 Z" fill="#ef4444" animate={{ scaleX: [1, 0.8, 1] }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }} style={{ originX: 0 }} />
        </g>

        <g transform="translate(110 60)">
          {/* framer turns an SVG group around the middle of its box, which here is the axle */}
          <motion.g animate={{ rotate: 360 }} transition={{ duration: 7, repeat: Infinity, ease: "linear" }}>
            {["#ff6b6b", "#ffd93d", "#4d96ff", "#ff9f45"].map((c, i) => (
              <g key={c} transform={`rotate(${i * 90})`}>
                <path d="M0 0 L25 0 L13 10 Z" fill={c} opacity={0.6} />
                <line x2={26} stroke={c} strokeWidth={6} strokeLinecap="round" />
              </g>
            ))}
          </motion.g>
          <circle r={5} fill="#fff4e0" />
        </g>

        <motion.g
          initial={{ x: 46, y: 80 }}
          animate={{ x: [46, 46, 110, 172, 172, 46], y: [80, 80, 26, 44, 44, 80], scale: [1, 1, 1, 1, 0, 0], opacity: [1, 1, 1, 1, 1, 0] }}
          transition={{ duration: 4.6, times: [0, 0.2, 0.42, 0.66, 0.72, 1], repeat: Infinity, ease: "easeOut" }}
        >
          <circle cx={1.5} cy={2.5} r={5.5} fill="#1c3a10" opacity={0.4} />
          <circle r={5.5} fill="#fff" stroke="#f472b6" strokeWidth={2} />
        </motion.g>
      </svg>
    </div>
  );
}
